import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { StudyCatalogService } from './study-catalog.service';
import { StudyAiService } from './study-ai.service';
import { StudyStatsService } from './study-stats.service';
import {
  computeSpeedBonus,
  DifficultyLevel,
  evaluateQuestionAnswer,
  QuestionType,
} from './studymate.types';
import { CreateChallengeDto } from './dto/studymate.dto';

@Injectable()
export class BattlesService {
  private readonly logger = new Logger(BattlesService.name);
  private readonly battleLocks = new Map<string, Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: StudyCatalogService,
    private readonly studyAi: StudyAiService,
    private readonly statsService: StudyStatsService,
  ) {}

  /**
   * Serializes state-mutating operations on a single battle to avoid races
   * between simultaneous player submissions and server question timers.
   */
  async withBattleLock<T>(battleId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.battleLocks.get(battleId) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((res) => {
      release = res;
    });
    const chained = prev.then(() => next);
    this.battleLocks.set(battleId, chained);

    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.battleLocks.get(battleId) === chained) {
        this.battleLocks.delete(battleId);
      }
    }
  }

  private async verifyFriendship(userA: string, userB: string): Promise<void> {
    if (userA === userB) {
      throw new BadRequestException('You cannot challenge yourself');
    }

    if (this.prisma.isFallbackMode) {
      const link = this.prisma.getMockFriendships().find(
        (f) =>
          f.status === 'ACCEPTED' &&
          ((f.senderId === userA && f.receiverId === userB) ||
            (f.senderId === userB && f.receiverId === userA)),
      );
      if (!link) {
        throw new ForbiddenException('You can only challenge accepted friends');
      }
      return;
    }

    const link = await this.prisma.friendship.findFirst({
      where: {
        status: 'ACCEPTED',
        OR: [
          { senderId: userA, receiverId: userB },
          { senderId: userB, receiverId: userA },
        ],
      },
    });
    if (!link) {
      throw new ForbiddenException('You can only challenge accepted friends');
    }
  }

  async createChallenge(senderId: string, dto: CreateChallengeDto) {
    await this.verifyFriendship(senderId, dto.friendUserId);
    const context = await this.catalog.resolveQuizContext(
      dto.examId,
      dto.subjectId,
      dto.topicIds,
      senderId,
    );

    const questionTypes: QuestionType[] =
      dto.questionTypes && dto.questionTypes.length > 0 ? dto.questionTypes : ['MCQ'];
    const topicIds = context.topics.map((t: any) => t.id);
    const topicNames = context.topics.map((t: any) => t.name);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
    const language = dto.language || (await this.resolveUserLanguage(senderId));

    if (this.prisma.isFallbackMode) {
      const now = new Date().toISOString();
      const challenge = {
        id: crypto.randomUUID(),
        senderId,
        receiverId: dto.friendUserId,
        examId: context.exam.id,
        subjectId: context.subject.id,
        topicIds,
        topicNames,
        difficulty: dto.difficulty,
        questionTypes,
        questionCount: dto.questionCount,
        timePerQuestionSec: dto.timePerQuestionSec,
        negativeMarking: Boolean(dto.negativeMarking),
        language,
        status: 'PENDING',
        battleId: null,
        expiresAt: expiresAt.toISOString(),
        createdAt: now,
        updatedAt: now,
      };
      const table = this.prisma.getMockTable<any>('challenges');
      table.push(challenge);
      this.prisma.saveMockTable('challenges', table);
      return this.hydrateChallenge(challenge);
    }

    const challenge = await this.prisma.challenge.create({
      data: {
        senderId,
        receiverId: dto.friendUserId,
        examId: context.exam.id,
        subjectId: context.subject.id,
        topicIds,
        topicNames,
        difficulty: dto.difficulty,
        questionTypes,
        questionCount: dto.questionCount,
        timePerQuestionSec: dto.timePerQuestionSec,
        negativeMarking: Boolean(dto.negativeMarking),
        language,
        status: 'PENDING',
        expiresAt,
      },
    });
    return this.hydrateChallenge(challenge);
  }

  async listChallenges(userId: string) {
    if (this.prisma.isFallbackMode) {
      const now = Date.now();
      const table = this.prisma.getMockTable<any>('challenges');
      let expiredChanged = false;
      for (const ch of table) {
        if (ch.status === 'PENDING' && new Date(ch.expiresAt).getTime() < now) {
          ch.status = 'EXPIRED';
          ch.updatedAt = new Date().toISOString();
          expiredChanged = true;
        }
      }
      if (expiredChanged) {
        this.prisma.saveMockTable('challenges', table);
      }

      const relevant = table
        .filter((c) => c.senderId === userId || c.receiverId === userId)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, 30);

      const hydrated = await Promise.all(relevant.map((c) => this.hydrateChallenge(c)));
      return {
        incoming: hydrated.filter((c) => c.receiverId === userId),
        outgoing: hydrated.filter((c) => c.senderId === userId),
      };
    }

    await this.prisma.challenge.updateMany({
      where: {
        status: 'PENDING',
        expiresAt: { lt: new Date() },
        OR: [{ senderId: userId }, { receiverId: userId }],
      },
      data: { status: 'EXPIRED' },
    });

    const rows = await this.prisma.challenge.findMany({
      where: { OR: [{ senderId: userId }, { receiverId: userId }] },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    const hydrated = await Promise.all(rows.map((c) => this.hydrateChallenge(c)));
    return {
      incoming: hydrated.filter((c) => c.receiverId === userId),
      outgoing: hydrated.filter((c) => c.senderId === userId),
    };
  }

  async rejectChallenge(userId: string, challengeId: string) {
    if (this.prisma.isFallbackMode) {
      const table = this.prisma.getMockTable<any>('challenges');
      const idx = table.findIndex((c) => c.id === challengeId);
      if (idx === -1) throw new NotFoundException('Challenge not found');
      const challenge = table[idx];
      if (challenge.receiverId !== userId && challenge.senderId !== userId) {
        throw new ForbiddenException('Not authorized for this challenge');
      }
      if (challenge.status !== 'PENDING') {
        throw new BadRequestException(`Challenge is already ${challenge.status}`);
      }
      table[idx] = {
        ...challenge,
        status: challenge.senderId === userId ? 'CANCELLED' : 'REJECTED',
        updatedAt: new Date().toISOString(),
      };
      this.prisma.saveMockTable('challenges', table);
      return this.hydrateChallenge(table[idx]);
    }

    const challenge = await this.prisma.challenge.findUnique({ where: { id: challengeId } });
    if (!challenge) throw new NotFoundException('Challenge not found');
    if (challenge.receiverId !== userId && challenge.senderId !== userId) {
      throw new ForbiddenException('Not authorized for this challenge');
    }
    if (challenge.status !== 'PENDING') {
      throw new BadRequestException(`Challenge is already ${challenge.status}`);
    }

    const updated = await this.prisma.challenge.update({
      where: { id: challengeId },
      data: {
        status: challenge.senderId === userId ? 'CANCELLED' : 'REJECTED',
      },
    });
    return this.hydrateChallenge(updated);
  }

  /**
   * Accepts a challenge invitation and calls Gemini ONCE to generate ONE shared Quiz
   * + identical ordered Question IDs & options for both Player A and Player B.
   */
  async acceptChallenge(userId: string, challengeId: string) {
    const challenge = await this.getChallengeOrThrow(challengeId);
    if (challenge.receiverId !== userId) {
      throw new ForbiddenException('Only the challenged friend can accept this invitation');
    }
    if (challenge.status !== 'PENDING') {
      if (challenge.status === 'ACCEPTED' && challenge.battleId) {
        return {
          challenge: await this.hydrateChallenge(challenge),
          battleId: challenge.battleId,
        };
      }
      throw new ConflictException(`Challenge is already ${challenge.status}`);
    }
    if (new Date(challenge.expiresAt).getTime() < Date.now()) {
      throw new BadRequestException('Challenge invitation has expired');
    }

    const context = await this.catalog.resolveQuizContext(
      challenge.examId,
      challenge.subjectId,
      Array.isArray(challenge.topicIds) ? challenge.topicIds : [],
      challenge.senderId,
    );

    const topicNames: string[] = Array.isArray(challenge.topicNames)
      ? challenge.topicNames
      : context.topics.map((t: any) => t.name);
    const questionTypes: QuestionType[] =
      Array.isArray(challenge.questionTypes) && challenge.questionTypes.length > 0
        ? challenge.questionTypes
        : ['MCQ'];

    const universityContext = [
      context.subject.university || context.exam.university,
      context.subject.course || context.exam.course,
      context.subject.semester || context.exam.semester,
    ]
      .filter(Boolean)
      .join(' · ');

    // Generate shared question set ONCE via Gemini
    const generated = await this.studyAi.generateQuestions({
      examName: context.exam.name,
      subjectName: context.subject.name,
      topicNames,
      difficulty: challenge.difficulty as DifficultyLevel,
      count: challenge.questionCount,
      questionTypes,
      language: challenge.language || 'en',
      universityContext: universityContext || undefined,
    });

    const quizTitle = `Battle: ${context.exam.name} · ${context.subject.name}`;

    if (this.prisma.isFallbackMode) {
      const now = new Date().toISOString();
      const quizId = crypto.randomUUID();
      const quizzes = this.prisma.getMockTable<any>('quizzes');
      quizzes.push({
        id: quizId,
        creatorId: challenge.senderId,
        examId: context.exam.id,
        subjectId: context.subject.id,
        topicIds: challenge.topicIds,
        topicNames,
        title: quizTitle,
        mode: 'BATTLE',
        difficulty: challenge.difficulty,
        progressiveMode: false,
        negativeMarking: Boolean(challenge.negativeMarking),
        language: challenge.language || 'en',
        totalQuestions: generated.length,
        questionTypes,
        timePerQuestionSec: challenge.timePerQuestionSec,
        createdAt: now,
      });
      this.prisma.saveMockTable('quizzes', quizzes);

      const questionsTable = this.prisma.getMockTable<any>('questions');
      const createdQuestions = generated.map((g, idx) => ({
        id: crypto.randomUUID(),
        quizId,
        orderIndex: idx,
        questionType: g.questionType,
        statement: g.statement,
        options: g.options,
        correctAnswer: g.correctAnswer,
        explanation: g.explanation,
        difficulty: g.difficulty,
        subjectName: g.subjectName,
        topicName: g.topicName,
        createdAt: now,
      }));
      questionsTable.push(...createdQuestions);
      this.prisma.saveMockTable('questions', questionsTable);

      const battleId = crypto.randomUUID();
      const battles = this.prisma.getMockTable<any>('battles');
      battles.push({
        id: battleId,
        quizId,
        status: 'WAITING',
        winnerId: null,
        isDraw: false,
        currentQuestionIndex: 0,
        questionStartedAt: null,
        timePerQuestionSec: challenge.timePerQuestionSec,
        negativeMarking: Boolean(challenge.negativeMarking),
        language: challenge.language || 'en',
        startedAt: null,
        completedAt: null,
        createdAt: now,
      });
      this.prisma.saveMockTable('battles', battles);

      const participants = this.prisma.getMockTable<any>('battleParticipants');
      participants.push(
        {
          id: crypto.randomUUID(),
          battleId,
          userId: challenge.senderId,
          role: 'CHALLENGER',
          isReady: false,
          score: 0,
          correctCount: 0,
          incorrectCount: 0,
          accuracy: 0,
          xpEarned: 0,
          totalResponseMs: 0,
          joinedAt: now,
        },
        {
          id: crypto.randomUUID(),
          battleId,
          userId: challenge.receiverId,
          role: 'OPPONENT',
          isReady: false,
          score: 0,
          correctCount: 0,
          incorrectCount: 0,
          accuracy: 0,
          xpEarned: 0,
          totalResponseMs: 0,
          joinedAt: now,
        },
      );
      this.prisma.saveMockTable('battleParticipants', participants);

      const challenges = this.prisma.getMockTable<any>('challenges');
      const idx = challenges.findIndex((c) => c.id === challengeId);
      challenges[idx] = {
        ...challenges[idx],
        status: 'ACCEPTED',
        battleId,
        updatedAt: now,
      };
      this.prisma.saveMockTable('challenges', challenges);

      return {
        challenge: await this.hydrateChallenge(challenges[idx]),
        battleId,
      };
    }

    const battleId = await this.prisma.$transaction(async (tx) => {
      const quiz = await tx.quiz.create({
        data: {
          creatorId: challenge.senderId,
          examId: context.exam.id,
          subjectId: context.subject.id,
          topicIds: challenge.topicIds as any,
          topicNames: topicNames as any,
          title: quizTitle,
          mode: 'BATTLE',
          difficulty: challenge.difficulty as any,
          progressiveMode: false,
          negativeMarking: Boolean(challenge.negativeMarking),
          language: challenge.language || 'en',
          totalQuestions: generated.length,
          timePerQuestionSec: challenge.timePerQuestionSec,
          questions: {
            create: generated.map((g, idx) => ({
              orderIndex: idx,
              questionType: g.questionType,
              statement: g.statement,
              options: g.options,
              correctAnswer: g.correctAnswer as any,
              explanation: g.explanation,
              difficulty: g.difficulty,
              subjectName: g.subjectName,
              topicName: g.topicName,
            })),
          },
        },
      });

      const battle = await tx.battle.create({
        data: {
          quizId: quiz.id,
          status: 'WAITING',
          timePerQuestionSec: challenge.timePerQuestionSec,
          negativeMarking: Boolean(challenge.negativeMarking),
          language: challenge.language || 'en',
          participants: {
            create: [
              { userId: challenge.senderId, role: 'CHALLENGER' },
              { userId: challenge.receiverId, role: 'OPPONENT' },
            ],
          },
        },
      });

      await tx.challenge.update({
        where: { id: challengeId },
        data: {
          status: 'ACCEPTED',
          battleId: battle.id,
        },
      });

      return battle.id;
    });

    const updated = await this.getChallengeOrThrow(challengeId);
    return {
      challenge: await this.hydrateChallenge(updated),
      battleId,
    };
  }

  /**
   * Marks a battle participant ready. Starts the synchronized quiz timer as soon as both are ready.
   */
  async markParticipantReady(userId: string, battleId: string) {
    return this.withBattleLock(battleId, async () => {
      const state = await this.loadRawBattle(battleId);
      const participant = state.participants.find((p: any) => p.userId === userId);
      if (!participant) {
        throw new ForbiddenException('You are not a participant in this battle');
      }

      if (state.battle.status === 'COMPLETED') {
        return {
          alreadyCompleted: true,
          startedNow: false,
          state: await this.formatBattleForUser(userId, battleId),
        };
      }

      const now = new Date();
      let startedNow = false;

      if (this.prisma.isFallbackMode) {
        const parts = this.prisma.getMockTable<any>('battleParticipants');
        const pIdx = parts.findIndex((p) => p.id === participant.id);
        if (pIdx !== -1 && !parts[pIdx].isReady) {
          parts[pIdx] = { ...parts[pIdx], isReady: true };
          this.prisma.saveMockTable('battleParticipants', parts);
        }

        const battleParts = parts.filter((p) => p.battleId === battleId);
        const bothReady = battleParts.length === 2 && battleParts.every((p) => p.isReady);

        if (bothReady && state.battle.status === 'WAITING') {
          const battles = this.prisma.getMockTable<any>('battles');
          const bIdx = battles.findIndex((b) => b.id === battleId);
          battles[bIdx] = {
            ...battles[bIdx],
            status: 'IN_PROGRESS',
            currentQuestionIndex: 0,
            startedAt: now.toISOString(),
            questionStartedAt: now.toISOString(),
          };
          this.prisma.saveMockTable('battles', battles);
          startedNow = true;
        }
      } else {
        if (!participant.isReady) {
          await this.prisma.battleParticipant.update({
            where: { id: participant.id },
            data: { isReady: true },
          });
        }
        const refreshedParts = await this.prisma.battleParticipant.findMany({
          where: { battleId },
        });
        const bothReady = refreshedParts.length === 2 && refreshedParts.every((p) => p.isReady);
        if (bothReady && state.battle.status === 'WAITING') {
          await this.prisma.battle.update({
            where: { id: battleId },
            data: {
              status: 'IN_PROGRESS',
              currentQuestionIndex: 0,
              startedAt: now,
              questionStartedAt: now,
            },
          });
          startedNow = true;
        }
      }

      return {
        alreadyCompleted: false,
        startedNow,
        state: await this.formatBattleForUser(userId, battleId),
      };
    });
  }

  /**
   * Authoritative server-side answer submission with anti-cheat checks:
   * - Validates active question index & active battle
   * - Rejects double submission or changing submitted answers
   * - Computes base points + identical server-timestamp speed bonus
   */
  async submitBattleAnswer(
    userId: string,
    battleId: string,
    questionId: string,
    submittedAnswer: unknown,
  ) {
    return this.withBattleLock(battleId, async () => {
      const state = await this.loadRawBattle(battleId);
      if (state.battle.status !== 'IN_PROGRESS') {
        throw new BadRequestException('Battle is not currently active');
      }

      const participant = state.participants.find((p: any) => p.userId === userId);
      if (!participant) {
        throw new ForbiddenException('You are not a participant in this battle');
      }

      const currentIdx = state.battle.currentQuestionIndex;
      const activeQuestion = state.questions[currentIdx];
      if (!activeQuestion || activeQuestion.id !== questionId) {
        throw new BadRequestException(
          'Answer does not match the active synchronized question',
        );
      }

      const existing = state.answers.find(
        (a: any) => a.participantId === participant.id && a.questionId === questionId,
      );
      if (existing) {
        throw new ConflictException('Answer already submitted for this question');
      }

      const questionStartMs = state.battle.questionStartedAt
        ? new Date(state.battle.questionStartedAt).getTime()
        : Date.now();
      const elapsedMs = Math.max(0, Date.now() - questionStartMs);
      const maxAllowedMs = state.battle.timePerQuestionSec * 1000 + 4500; // generous network/serverless grace
      if (elapsedMs > maxAllowedMs) {
        throw new BadRequestException('Time expired for the current question');
      }

      const clampedResponseMs = Math.min(elapsedMs, state.battle.timePerQuestionSec * 1000);
      const evalRes = evaluateQuestionAnswer(
        activeQuestion,
        submittedAnswer,
        Boolean(state.battle.negativeMarking),
      );
      const speedBonus = computeSpeedBonus(
        evalRes.isCorrect,
        activeQuestion.difficulty as DifficultyLevel,
        clampedResponseMs,
        state.battle.timePerQuestionSec,
      );
      const totalPoints = Number((evalRes.basePoints + speedBonus).toFixed(2));

      const newScore = Number((participant.score + totalPoints).toFixed(2));
      const newCorrect = participant.correctCount + (evalRes.isCorrect ? 1 : 0);
      const newIncorrect = participant.incorrectCount + (evalRes.isCorrect ? 0 : 1);
      const answeredTotal = newCorrect + newIncorrect;
      const newAccuracy =
        answeredTotal > 0 ? Number(((newCorrect / answeredTotal) * 100).toFixed(1)) : 0;
      const newResponseMs = (participant.totalResponseMs || 0) + clampedResponseMs;

      if (this.prisma.isFallbackMode) {
        const ansTable = this.prisma.getMockTable<any>('battleAnswers');
        ansTable.push({
          id: crypto.randomUUID(),
          battleId,
          participantId: participant.id,
          userId,
          questionId,
          questionIndex: currentIdx,
          submittedAnswer,
          isCorrect: evalRes.isCorrect,
          basePoints: evalRes.basePoints,
          speedBonus,
          totalPoints,
          responseMs: clampedResponseMs,
          answeredAt: new Date().toISOString(),
        });
        this.prisma.saveMockTable('battleAnswers', ansTable);

        const parts = this.prisma.getMockTable<any>('battleParticipants');
        const pIdx = parts.findIndex((p) => p.id === participant.id);
        parts[pIdx] = {
          ...parts[pIdx],
          score: newScore,
          correctCount: newCorrect,
          incorrectCount: newIncorrect,
          accuracy: newAccuracy,
          totalResponseMs: newResponseMs,
        };
        this.prisma.saveMockTable('battleParticipants', parts);

        const answersForQ = ansTable.filter(
          (a) => a.battleId === battleId && a.questionId === questionId,
        );
        return {
          questionIndex: currentIdx,
          questionId,
          userId,
          bothAnswered: answersForQ.length >= state.participants.length,
        };
      }

      await this.prisma.$transaction(async (tx) => {
        await tx.battleAnswer.create({
          data: {
            battleId,
            participantId: participant.id,
            userId,
            questionId,
            questionIndex: currentIdx,
            submittedAnswer: (submittedAnswer ?? null) as any,
            isCorrect: evalRes.isCorrect,
            basePoints: evalRes.basePoints,
            speedBonus,
            totalPoints,
            responseMs: clampedResponseMs,
          },
        });

        await tx.battleParticipant.update({
          where: { id: participant.id },
          data: {
            score: newScore,
            correctCount: newCorrect,
            incorrectCount: newIncorrect,
            accuracy: newAccuracy,
            totalResponseMs: newResponseMs,
          },
        });
      });

      const countForQ = await this.prisma.battleAnswer.count({
        where: { battleId, questionId },
      });

      return {
        questionIndex: currentIdx,
        questionId,
        userId,
        bothAnswered: countForQ >= state.participants.length,
      };
    });
  }

  /**
   * Advances synchronously from expectedQuestionIndex to the next question or completes battle.
   * Guarded by expectedQuestionIndex so duplicate timer/submission calls never double-advance.
   */
  async advanceBattleQuestion(battleId: string, expectedQuestionIndex: number) {
    return this.withBattleLock(battleId, async () => {
      const state = await this.loadRawBattle(battleId);
      if (
        state.battle.status !== 'IN_PROGRESS' ||
        state.battle.currentQuestionIndex !== expectedQuestionIndex
      ) {
        return null;
      }

      const nextIndex = expectedQuestionIndex + 1;
      if (nextIndex < state.questions.length) {
        const now = new Date();
        if (this.prisma.isFallbackMode) {
          const battles = this.prisma.getMockTable<any>('battles');
          const bIdx = battles.findIndex((b) => b.id === battleId);
          battles[bIdx] = {
            ...battles[bIdx],
            currentQuestionIndex: nextIndex,
            questionStartedAt: now.toISOString(),
          };
          this.prisma.saveMockTable('battles', battles);
        } else {
          await this.prisma.battle.update({
            where: { id: battleId },
            data: {
              currentQuestionIndex: nextIndex,
              questionStartedAt: now,
            },
          });
        }

        return {
          completed: false,
          currentQuestionIndex: nextIndex,
          questionStartedAt: now.toISOString(),
        };
      }

      const finalized = await this.finalizeBattleLocked(state);
      return {
        completed: true,
        finalized,
      };
    });
  }

  private async finalizeBattleLocked(state: {
    battle: any;
    quiz: any;
    questions: any[];
    participants: any[];
    answers: any[];
  }) {
    const totalQuestions = state.questions.length;
    const sorted = [...state.participants].sort(
      (a, b) =>
        b.score - a.score ||
        b.correctCount - a.correctCount ||
        (a.totalResponseMs || 0) - (b.totalResponseMs || 0),
    );

    const p0 = sorted[0];
    const p1 = sorted[1];
    const isExactTie =
      p0 &&
      p1 &&
      p0.score === p1.score &&
      p0.correctCount === p1.correctCount &&
      p0.totalResponseMs === p1.totalResponseMs;

    const winnerId = isExactTie || !p0 ? null : p0.userId;
    const completedAt = new Date();

    const progressions = new Map<string, any>();

    for (const part of state.participants) {
      const outcome: 'WIN' | 'LOSS' | 'DRAW' = isExactTie
        ? 'DRAW'
        : part.userId === winnerId
          ? 'WIN'
          : 'LOSS';
      const accuracy =
        totalQuestions > 0
          ? Number(((part.correctCount / totalQuestions) * 100).toFixed(1))
          : 0;
      const xpEarned = Math.max(
        20,
        Math.round(Math.max(0, part.score)) +
          (outcome === 'WIN' ? 60 : outcome === 'DRAW' ? 35 : 15),
      );
      const studyTimeSec = Math.max(
        10,
        Math.round((part.totalResponseMs || totalQuestions * 15000) / 1000),
      );

      part.accuracy = accuracy;
      part.xpEarned = xpEarned;

      if (this.prisma.isFallbackMode) {
        const partsTable = this.prisma.getMockTable<any>('battleParticipants');
        const idx = partsTable.findIndex((p) => p.id === part.id);
        if (idx !== -1) {
          partsTable[idx] = { ...partsTable[idx], accuracy, xpEarned };
          this.prisma.saveMockTable('battleParticipants', partsTable);
        }
      } else {
        await this.prisma.battleParticipant.update({
          where: { id: part.id },
          data: { accuracy, xpEarned },
        });
      }

      const prog = await this.statsService.recordOutcome({
        userId: part.userId,
        xpGained: xpEarned,
        questionsSolved: totalQuestions,
        correctAnswers: part.correctCount,
        studyTimeSec,
        battleOutcome: outcome,
        perfectScore: totalQuestions >= 5 && part.correctCount === totalQuestions,
      });
      progressions.set(part.userId, prog);
    }

    if (this.prisma.isFallbackMode) {
      const battles = this.prisma.getMockTable<any>('battles');
      const bIdx = battles.findIndex((b) => b.id === state.battle.id);
      battles[bIdx] = {
        ...battles[bIdx],
        status: 'COMPLETED',
        winnerId,
        isDraw: Boolean(isExactTie),
        completedAt: completedAt.toISOString(),
      };
      this.prisma.saveMockTable('battles', battles);
    } else {
      await this.prisma.battle.update({
        where: { id: state.battle.id },
        data: {
          status: 'COMPLETED',
          winnerId,
          isDraw: Boolean(isExactTie),
          completedAt,
        },
      });
    }

    return {
      winnerId,
      isDraw: Boolean(isExactTie),
      progressions: Object.fromEntries(progressions),
    };
  }

  async getBattleState(userId: string, battleId: string) {
    return this.formatBattleForUser(userId, battleId);
  }

  async formatBattleForUser(userId: string, battleId: string) {
    const raw = await this.loadRawBattle(battleId);
    const isParticipant = raw.participants.some((p: any) => p.userId === userId);
    if (!isParticipant) {
      throw new ForbiddenException('You are not a participant in this battle');
    }

    const participantUsers = await this.loadUserSummaries(
      raw.participants.map((p: any) => p.userId),
    );

    const isCompleted = raw.battle.status === 'COMPLETED';
    const currentIdx = raw.battle.currentQuestionIndex;
    const activeQuestion = raw.questions[currentIdx] ?? null;

    const currentAnswers = activeQuestion
      ? raw.answers.filter((a: any) => a.questionId === activeQuestion.id)
      : [];
    const submittedUserIdsForCurrent = currentAnswers.map((a: any) => a.userId);

    const durationMs = (raw.battle.timePerQuestionSec || 30) * 1000;
    const elapsedMs = raw.battle.questionStartedAt
      ? Math.max(0, Date.now() - new Date(raw.battle.questionStartedAt).getTime())
      : 0;
    const remainingMs =
      raw.battle.status === 'IN_PROGRESS' ? Math.max(0, durationMs - elapsedMs) : durationMs;

    const participants = raw.participants.map((p: any) => {
      const u = participantUsers.get(p.userId);
      return {
        id: p.id,
        userId: p.userId,
        role: p.role,
        isReady: p.isReady,
        score: p.score,
        correctCount: p.correctCount,
        incorrectCount: p.incorrectCount,
        accuracy: p.accuracy,
        xpEarned: p.xpEarned,
        totalResponseMs: p.totalResponseMs,
        username: u?.username || 'player',
        displayName: u?.displayName || 'Player',
        avatarUrl: u?.avatarUrl || null,
        level: u?.level ?? 1,
        hasAnsweredCurrent: submittedUserIdsForCurrent.includes(p.userId),
      };
    });

    const sanitizedQuestions = raw.questions.map((q: any) => {
      const base = {
        id: q.id,
        orderIndex: q.orderIndex,
        questionType: q.questionType,
        statement: q.statement,
        options: Array.isArray(q.options) ? q.options : [],
        difficulty: q.difficulty,
        subjectName: q.subjectName,
        topicName: q.topicName,
      };
      if (!isCompleted) {
        return base;
      }
      const ansByUser: Record<string, any> = {};
      for (const a of raw.answers.filter((ans: any) => ans.questionId === q.id)) {
        ansByUser[a.userId] = {
          submittedAnswer: a.submittedAnswer,
          isCorrect: a.isCorrect,
          basePoints: a.basePoints,
          speedBonus: a.speedBonus,
          totalPoints: a.totalPoints,
          responseMs: a.responseMs,
        };
      }
      return {
        ...base,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
        participantAnswers: ansByUser,
      };
    });

    return {
      battle: {
        id: raw.battle.id,
        quizId: raw.battle.quizId,
        status: raw.battle.status,
        winnerId: raw.battle.winnerId,
        isDraw: raw.battle.isDraw,
        currentQuestionIndex: currentIdx,
        totalQuestions: raw.questions.length,
        questionStartedAt: raw.battle.questionStartedAt,
        timePerQuestionSec: raw.battle.timePerQuestionSec,
        remainingMs,
        negativeMarking: raw.battle.negativeMarking,
        language: raw.battle.language || raw.quiz.language || 'en',
        startedAt: raw.battle.startedAt,
        completedAt: raw.battle.completedAt,
      },
      quiz: {
        id: raw.quiz.id,
        title: raw.quiz.title,
        examName: raw.examName,
        subjectName: raw.subjectName,
        topicNames: raw.quiz.topicNames || [],
        difficulty: raw.quiz.difficulty,
      },
      participants,
      submittedUserIdsForCurrent,
      questions: sanitizedQuestions,
      currentQuestion: isCompleted
        ? null
        : sanitizedQuestions[currentIdx] ?? null,
    };
  }

  async listRecentBattles(userId: string, limit = 10) {
    if (this.prisma.isFallbackMode) {
      const myParts = this.prisma
        .getMockTable<any>('battleParticipants')
        .filter((p) => p.userId === userId);
      const battleIds = new Set(myParts.map((p) => p.battleId));
      const battles = this.prisma
        .getMockTable<any>('battles')
        .filter((b) => battleIds.has(b.id))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, limit);

      const allParts = this.prisma.getMockTable<any>('battleParticipants');
      const quizzes = this.prisma.getMockTable<any>('quizzes');
      const userMap = await this.loadUserSummaries(
        allParts.filter((p) => battleIds.has(p.battleId)).map((p) => p.userId),
      );

      return battles.map((b) => {
        const parts = allParts.filter((p) => p.battleId === b.id);
        const me = parts.find((p) => p.userId === userId);
        const opp = parts.find((p) => p.userId !== userId);
        const quiz = quizzes.find((q) => q.id === b.quizId);
        const oppUser = opp ? userMap.get(opp.userId) : null;
        return {
          id: b.id,
          status: b.status,
          winnerId: b.winnerId,
          isDraw: b.isDraw,
          quizTitle: quiz?.title || 'Quiz Battle',
          difficulty: quiz?.difficulty || 'MEDIUM',
          totalQuestions: quiz?.totalQuestions || 0,
          myScore: me?.score ?? 0,
          opponentScore: opp?.score ?? 0,
          opponentName: oppUser?.displayName || oppUser?.username || 'Opponent',
          opponentUsername: oppUser?.username || '',
          opponentAvatarUrl: oppUser?.avatarUrl || null,
          createdAt: b.createdAt,
          completedAt: b.completedAt,
        };
      });
    }

    const battles = await this.prisma.battle.findMany({
      where: {
        participants: { some: { userId } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        quiz: true,
        participants: {
          include: {
            user: { include: { profile: true } },
          },
        },
      },
    });

    return battles.map((b) => {
      const me = b.participants.find((p) => p.userId === userId);
      const opp = b.participants.find((p) => p.userId !== userId);
      return {
        id: b.id,
        status: b.status,
        winnerId: b.winnerId,
        isDraw: b.isDraw,
        quizTitle: b.quiz.title,
        difficulty: b.quiz.difficulty,
        totalQuestions: b.quiz.totalQuestions,
        myScore: me?.score ?? 0,
        opponentScore: opp?.score ?? 0,
        opponentName: opp?.user?.profile?.displayName || opp?.user?.username || 'Opponent',
        opponentUsername: opp?.user?.username || '',
        opponentAvatarUrl: opp?.user?.profile?.avatarUrl || null,
        createdAt: b.createdAt,
        completedAt: b.completedAt,
      };
    });
  }

  async translateBattleQuestions(userId: string, battleId: string, targetLanguage: string) {
    const raw = await this.loadRawBattle(battleId);
    const isParticipant = raw.participants.some((p: any) => p.userId === userId);
    if (!isParticipant) {
      throw new ForbiddenException('You are not a participant in this battle');
    }
    const items = await this.studyAi.translateQuestionsBatch(
      raw.questions,
      targetLanguage,
      raw.battle.status === 'COMPLETED',
    );
    return { targetLanguage, items };
  }

  private async resolveUserLanguage(userId: string): Promise<string> {
    if (this.prisma.isFallbackMode) {
      const profile = this.prisma.getMockProfiles().find((p) => p.userId === userId);
      return profile?.preferredLanguage || 'en';
    }
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { preferredLanguage: true },
    });
    return profile?.preferredLanguage || 'en';
  }

  private async getChallengeOrThrow(challengeId: string) {
    if (this.prisma.isFallbackMode) {
      const ch = this.prisma.getMockTable<any>('challenges').find((c) => c.id === challengeId);
      if (!ch) throw new NotFoundException('Challenge not found');
      return ch;
    }
    const ch = await this.prisma.challenge.findUnique({ where: { id: challengeId } });
    if (!ch) throw new NotFoundException('Challenge not found');
    return ch;
  }

  private async hydrateChallenge(ch: any) {
    const users = await this.loadUserSummaries([ch.senderId, ch.receiverId]);
    let examName = 'Exam';
    let subjectName = 'Subject';
    let battleStatus: string | null = null;
    let winnerId: string | null = null;
    let isDraw = false;

    if (this.prisma.isFallbackMode) {
      examName = this.prisma.getMockTable<any>('exams').find((e) => e.id === ch.examId)?.name || examName;
      subjectName =
        this.prisma.getMockTable<any>('subjects').find((s) => s.id === ch.subjectId)?.name ||
        subjectName;
      if (ch.battleId) {
        const b = this.prisma.getMockTable<any>('battles').find((x) => x.id === ch.battleId);
        if (b) {
          battleStatus = b.status;
          winnerId = b.winnerId ?? null;
          isDraw = Boolean(b.isDraw);
        }
      }
    } else {
      const [exam, subject, battle] = await Promise.all([
        this.prisma.exam.findUnique({ where: { id: ch.examId }, select: { name: true } }),
        this.prisma.subject.findUnique({ where: { id: ch.subjectId }, select: { name: true } }),
        ch.battleId
          ? this.prisma.battle.findUnique({
              where: { id: ch.battleId },
              select: { status: true, winnerId: true, isDraw: true },
            })
          : Promise.resolve(null),
      ]);
      examName = exam?.name || examName;
      subjectName = subject?.name || subjectName;
      if (battle) {
        battleStatus = battle.status;
        winnerId = battle.winnerId ?? null;
        isDraw = Boolean(battle.isDraw);
      }
    }

    return {
      ...ch,
      examName,
      subjectName,
      battleStatus,
      winnerId,
      isDraw,
      sender: users.get(ch.senderId) || null,
      receiver: users.get(ch.receiverId) || null,
    };
  }

  private async loadRawBattle(battleId: string) {
    if (this.prisma.isFallbackMode) {
      const battle = this.prisma.getMockTable<any>('battles').find((b) => b.id === battleId);
      if (!battle) throw new NotFoundException('Battle not found');
      const quiz = this.prisma.getMockTable<any>('quizzes').find((q) => q.id === battle.quizId);
      if (!quiz) throw new NotFoundException('Battle quiz not found');
      const questions = this.prisma
        .getMockTable<any>('questions')
        .filter((q) => q.quizId === quiz.id)
        .sort((a, b) => a.orderIndex - b.orderIndex);
      const participants = this.prisma
        .getMockTable<any>('battleParticipants')
        .filter((p) => p.battleId === battleId);
      const answers = this.prisma
        .getMockTable<any>('battleAnswers')
        .filter((a) => a.battleId === battleId);
      const examName =
        this.prisma.getMockTable<any>('exams').find((e) => e.id === quiz.examId)?.name || 'Exam';
      const subjectName =
        this.prisma.getMockTable<any>('subjects').find((s) => s.id === quiz.subjectId)?.name ||
        'Subject';
      return { battle, quiz, questions, participants, answers, examName, subjectName };
    }

    const battle = await this.prisma.battle.findUnique({
      where: { id: battleId },
      include: {
        quiz: {
          include: {
            exam: { select: { name: true } },
            subject: { select: { name: true } },
            questions: { orderBy: { orderIndex: 'asc' } },
          },
        },
        participants: true,
        answers: true,
      },
    });
    if (!battle) throw new NotFoundException('Battle not found');
    return {
      battle,
      quiz: battle.quiz,
      questions: battle.quiz.questions,
      participants: battle.participants,
      answers: battle.answers,
      examName: battle.quiz.exam.name,
      subjectName: battle.quiz.subject.name,
    };
  }

  private async loadUserSummaries(userIds: string[]) {
    const unique = Array.from(new Set(userIds.filter(Boolean)));
    const map = new Map<
      string,
      { id: string; username: string; displayName: string; avatarUrl: string | null; level: number }
    >();
    if (unique.length === 0) return map;

    if (this.prisma.isFallbackMode) {
      const users = this.prisma.getMockUsers();
      const profiles = this.prisma.getMockProfiles();
      for (const id of unique) {
        const u = users.find((x) => x.id === id);
        const p = profiles.find((x) => x.userId === id);
        if (u) {
          map.set(id, {
            id,
            username: u.username,
            displayName: p?.displayName || u.username,
            avatarUrl: p?.avatarUrl || null,
            level: u.level ?? 1,
          });
        }
      }
      return map;
    }

    const users = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: {
        id: true,
        username: true,
        level: true,
        profile: { select: { displayName: true, avatarUrl: true } },
      },
    });
    for (const u of users) {
      map.set(u.id, {
        id: u.id,
        username: u.username,
        displayName: u.profile?.displayName || u.username,
        avatarUrl: u.profile?.avatarUrl || null,
        level: u.level,
      });
    }
    return map;
  }
}
