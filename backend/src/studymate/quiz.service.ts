import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { StudyAiService } from './study-ai.service';
import { StudyCatalogService } from './study-catalog.service';
import { StudyStatsService } from './study-stats.service';
import {
  DifficultyLevel,
  evaluateQuestionAnswer,
  getBasePoints,
  QuestionType,
} from './studymate.types';
import { QuizAnswerItemDto, StartSoloQuizDto, SubmitSoloQuizDto } from './dto/studymate.dto';

@Injectable()
export class QuizService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: StudyCatalogService,
    private readonly studyAi: StudyAiService,
    private readonly statsService: StudyStatsService,
  ) {}

  private sanitizeQuestionForClient(q: any) {
    return {
      id: q.id,
      orderIndex: q.orderIndex,
      questionType: q.questionType,
      statement: q.statement,
      options: Array.isArray(q.options) ? q.options : [],
      difficulty: q.difficulty,
      subjectName: q.subjectName,
      topicName: q.topicName,
    };
  }

  /**
   * Generates a Gemini-powered quiz and starts an authenticated Solo QuizAttempt.
   * Answers and explanations are NEVER returned while the attempt is IN_PROGRESS.
   */
  async startSoloQuiz(userId: string, dto: StartSoloQuizDto) {
    const context = await this.catalog.resolveQuizContext(
      dto.examId,
      dto.subjectId,
      dto.topicIds,
      userId,
    );

    const questionTypes: QuestionType[] =
      dto.questionTypes && dto.questionTypes.length > 0 ? dto.questionTypes : ['MCQ'];
    const timePerQuestionSec = dto.timePerQuestionSec ?? 45;
    const progressiveMode = Boolean(dto.progressiveMode);
    const negativeMarking = Boolean(dto.negativeMarking);
    const language = dto.language || (await this.resolveUserLanguage(userId));

    const initialDifficulty: DifficultyLevel = progressiveMode ? 'EASY' : dto.difficulty;
    const initialBatchCount = progressiveMode
      ? Math.min(dto.questionCount, Math.max(2, Math.ceil(dto.questionCount / 3)))
      : dto.questionCount;

    const universityContext = [
      context.subject.university || context.exam.university,
      context.subject.course || context.exam.course,
      context.subject.semester || context.exam.semester,
    ]
      .filter(Boolean)
      .join(' · ');

    const topicNames = context.topics.map((t: any) => t.name);
    const generated = await this.studyAi.generateQuestions({
      examName: context.exam.name,
      subjectName: context.subject.name,
      topicNames,
      difficulty: initialDifficulty,
      count: initialBatchCount,
      questionTypes,
      language,
      universityContext: universityContext || undefined,
    });

    const quizTitle = `${context.exam.name} · ${context.subject.name}`;

    if (this.prisma.isFallbackMode) {
      const now = new Date().toISOString();
      const quizId = crypto.randomUUID();
      const quizRecord = {
        id: quizId,
        creatorId: userId,
        examId: context.exam.id,
        subjectId: context.subject.id,
        topicIds: context.topics.map((t: any) => t.id),
        topicNames,
        title: quizTitle,
        mode: 'SOLO',
        difficulty: initialDifficulty,
        progressiveMode,
        negativeMarking,
        language,
        totalQuestions: dto.questionCount,
        questionTypes,
        timePerQuestionSec,
        createdAt: now,
      };

      const quizzes = this.prisma.getMockTable<any>('quizzes');
      quizzes.push(quizRecord);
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

      const attemptId = crypto.randomUUID();
      const attempts = this.prisma.getMockTable<any>('quizAttempts');
      const attemptRecord = {
        id: attemptId,
        userId,
        quizId,
        status: 'IN_PROGRESS',
        score: 0,
        maxScore: 0,
        correctCount: 0,
        incorrectCount: 0,
        accuracy: 0,
        timeTakenSec: 0,
        xpEarned: 0,
        weakTopics: null,
        startedAt: now,
        completedAt: null,
      };
      attempts.push(attemptRecord);
      this.prisma.saveMockTable('quizAttempts', attempts);

      return {
        attemptId,
        quiz: quizRecord,
        examName: context.exam.name,
        subjectName: context.subject.name,
        topicNames,
        status: 'IN_PROGRESS',
        questions: createdQuestions.map((q) => this.sanitizeQuestionForClient(q)),
      };
    }

    const quiz = await this.prisma.quiz.create({
      data: {
        creatorId: userId,
        examId: context.exam.id,
        subjectId: context.subject.id,
        topicIds: context.topics.map((t: any) => t.id),
        topicNames,
        title: quizTitle,
        mode: 'SOLO',
        difficulty: initialDifficulty,
        progressiveMode,
        negativeMarking,
        language,
        totalQuestions: dto.questionCount,
        timePerQuestionSec,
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
      include: {
        questions: { orderBy: { orderIndex: 'asc' } },
      },
    });

    const attempt = await this.prisma.quizAttempt.create({
      data: {
        userId,
        quizId: quiz.id,
        status: 'IN_PROGRESS',
      },
    });

    return {
      attemptId: attempt.id,
      quiz: {
        ...quiz,
        questions: undefined,
      },
      examName: context.exam.name,
      subjectName: context.subject.name,
      topicNames,
      status: attempt.status,
      questions: quiz.questions.map((q) => this.sanitizeQuestionForClient(q)),
    };
  }

  /**
   * Adaptive difficulty progression for Progressive Mode quizzes: grades current batch,
   * selects EASY -> MEDIUM -> HARD based on rolling accuracy, and generates remaining questions.
   */
  async advanceProgressiveQuiz(userId: string, attemptId: string, dto: SubmitSoloQuizDto) {
    const { attempt, quiz, questions, examName, subjectName } =
      await this.loadAttemptOwnership(userId, attemptId);

    if (attempt.status === 'COMPLETED') {
      throw new BadRequestException('This quiz attempt has already been submitted.');
    }
    if (!quiz.progressiveMode) {
      throw new BadRequestException('Progressive mode is not enabled on this quiz.');
    }

    const answerMap = new Map(dto.answers.map((a) => [a.questionId, a.submittedAnswer]));
    let evaluatedCount = 0;
    let correctSoFar = 0;

    for (const q of questions) {
      if (answerMap.has(q.id)) {
        evaluatedCount += 1;
        const result = evaluateQuestionAnswer(q, answerMap.get(q.id), quiz.negativeMarking);
        if (result.isCorrect) correctSoFar += 1;
      }
    }

    const accuracyPct = evaluatedCount > 0 ? (correctSoFar / evaluatedCount) * 100 : 0;
    const currentDiff = questions[questions.length - 1]?.difficulty || 'EASY';
    let nextDifficulty: DifficultyLevel = currentDiff as DifficultyLevel;
    if (currentDiff === 'EASY' && accuracyPct >= 65) {
      nextDifficulty = 'MEDIUM';
    } else if (currentDiff === 'MEDIUM' && accuracyPct >= 75) {
      nextDifficulty = 'HARD';
    }

    const remainingTotal = Math.max(0, quiz.totalQuestions - questions.length);
    if (remainingTotal === 0) {
      return {
        hasMore: false,
        nextDifficulty,
        accuracySoFar: Number(accuracyPct.toFixed(1)),
        newQuestions: [],
      };
    }

    const nextBatchCount = Math.min(remainingTotal, Math.max(2, Math.ceil(quiz.totalQuestions / 3)));
    const topicNames: string[] = Array.isArray(quiz.topicNames) ? quiz.topicNames : [];
    const allowedTypes: QuestionType[] =
      Array.isArray(quiz.questionTypes) && quiz.questionTypes.length > 0
        ? quiz.questionTypes
        : ['MCQ'];

    const generated = await this.studyAi.generateQuestions({
      examName,
      subjectName,
      topicNames: topicNames.length ? topicNames : [subjectName],
      difficulty: nextDifficulty,
      count: nextBatchCount,
      questionTypes: allowedTypes,
      language: quiz.language || 'en',
      excludeStatements: questions.map((q: any) => q.statement),
    });

    const startIndex = questions.length;
    if (this.prisma.isFallbackMode) {
      const now = new Date().toISOString();
      const questionsTable = this.prisma.getMockTable<any>('questions');
      const created = generated.map((g, idx) => ({
        id: crypto.randomUUID(),
        quizId: quiz.id,
        orderIndex: startIndex + idx,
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
      questionsTable.push(...created);
      this.prisma.saveMockTable('questions', questionsTable);

      return {
        hasMore: startIndex + created.length < quiz.totalQuestions,
        nextDifficulty,
        accuracySoFar: Number(accuracyPct.toFixed(1)),
        newQuestions: created.map((q) => this.sanitizeQuestionForClient(q)),
      };
    }

    const created = await Promise.all(
      generated.map((g, idx) =>
        this.prisma.question.create({
          data: {
            quizId: quiz.id,
            orderIndex: startIndex + idx,
            questionType: g.questionType,
            statement: g.statement,
            options: g.options,
            correctAnswer: g.correctAnswer as any,
            explanation: g.explanation,
            difficulty: g.difficulty,
            subjectName: g.subjectName,
            topicName: g.topicName,
          },
        }),
      ),
    );

    return {
      hasMore: startIndex + created.length < quiz.totalQuestions,
      nextDifficulty,
      accuracySoFar: Number(accuracyPct.toFixed(1)),
      newQuestions: created.map((q) => this.sanitizeQuestionForClient(q)),
    };
  }

  /**
   * Grades and finalizes a Solo Quiz attempt, recording XP, accuracy, weak topics, and achievements.
   */
  async submitSoloQuiz(userId: string, attemptId: string, dto: SubmitSoloQuizDto) {
    const { attempt, quiz, questions, examName, subjectName } =
      await this.loadAttemptOwnership(userId, attemptId);

    if (attempt.status === 'COMPLETED') {
      return this.getSoloAttempt(userId, attemptId);
    }

    const answerByQuestion = new Map<string, QuizAnswerItemDto>();
    for (const item of dto.answers || []) {
      if (!answerByQuestion.has(item.questionId)) {
        answerByQuestion.set(item.questionId, item);
      }
    }

    let score = 0;
    let maxScore = 0;
    let correctCount = 0;
    let incorrectCount = 0;
    let derivedTimeSec = 0;
    const topicMissCounts = new Map<string, { total: number; missed: number }>();

    const gradedItems = questions.map((q: any) => {
      const submission = answerByQuestion.get(q.id);
      const submitted = submission?.submittedAnswer ?? null;
      const timeSpentSec = Math.max(0, Number(submission?.timeSpentSec ?? 0));
      derivedTimeSec += timeSpentSec;

      const fullPts = getBasePoints(q.difficulty);
      maxScore += fullPts;

      const evalRes = evaluateQuestionAnswer(q, submitted, quiz.negativeMarking);
      score += evalRes.basePoints;
      if (evalRes.isCorrect) {
        correctCount += 1;
      } else {
        incorrectCount += 1;
      }

      const topicEntry = topicMissCounts.get(q.topicName) || { total: 0, missed: 0 };
      topicEntry.total += 1;
      if (!evalRes.isCorrect) topicEntry.missed += 1;
      topicMissCounts.set(q.topicName, topicEntry);

      return {
        question: q,
        submittedAnswer: submitted,
        isCorrect: evalRes.isCorrect,
        pointsAwarded: evalRes.basePoints,
        timeSpentSec,
      };
    });

    const totalQuestions = questions.length;
    const accuracy =
      totalQuestions > 0 ? Number(((correctCount / totalQuestions) * 100).toFixed(1)) : 0;
    const timeTakenSec =
      dto.timeTakenSec !== undefined && dto.timeTakenSec > 0
        ? dto.timeTakenSec
        : Math.max(
            derivedTimeSec,
            Math.round((Date.now() - new Date(attempt.startedAt).getTime()) / 1000),
          );

    const weakTopics = Array.from(topicMissCounts.entries())
      .filter(([, counts]) => counts.missed > 0)
      .sort((a, b) => b[1].missed / b[1].total - a[1].missed / a[1].total)
      .map(([topicName, counts]) => ({
        topicName,
        missed: counts.missed,
        total: counts.total,
        accuracy: Number((((counts.total - counts.missed) / counts.total) * 100).toFixed(1)),
      }));

    const xpEarned = Math.max(15, Math.round(Math.max(0, score)) + correctCount * 5 + (accuracy >= 80 ? 25 : 0));
    const completedAt = new Date().toISOString();

    if (this.prisma.isFallbackMode) {
      const userAnswers = this.prisma.getMockTable<any>('userAnswers');
      for (const item of gradedItems) {
        userAnswers.push({
          id: crypto.randomUUID(),
          attemptId,
          questionId: item.question.id,
          submittedAnswer: item.submittedAnswer,
          isCorrect: item.isCorrect,
          pointsAwarded: item.pointsAwarded,
          timeSpentSec: item.timeSpentSec,
          answeredAt: completedAt,
        });
      }
      this.prisma.saveMockTable('userAnswers', userAnswers);

      const attempts = this.prisma.getMockTable<any>('quizAttempts');
      const idx = attempts.findIndex((a) => a.id === attemptId);
      attempts[idx] = {
        ...attempts[idx],
        status: 'COMPLETED',
        score: Number(score.toFixed(2)),
        maxScore,
        correctCount,
        incorrectCount,
        accuracy,
        timeTakenSec,
        xpEarned,
        weakTopics,
        completedAt,
      };
      this.prisma.saveMockTable('quizAttempts', attempts);
    } else {
      await this.prisma.$transaction(async (tx) => {
        for (const item of gradedItems) {
          await tx.userAnswer.upsert({
            where: {
              attemptId_questionId: {
                attemptId,
                questionId: item.question.id,
              },
            },
            update: {
              submittedAnswer: (item.submittedAnswer ?? null) as any,
              isCorrect: item.isCorrect,
              pointsAwarded: item.pointsAwarded,
              timeSpentSec: item.timeSpentSec,
            },
            create: {
              attemptId,
              questionId: item.question.id,
              submittedAnswer: (item.submittedAnswer ?? null) as any,
              isCorrect: item.isCorrect,
              pointsAwarded: item.pointsAwarded,
              timeSpentSec: item.timeSpentSec,
            },
          });
        }

        await tx.quizAttempt.update({
          where: { id: attemptId },
          data: {
            status: 'COMPLETED',
            score: Number(score.toFixed(2)),
            maxScore,
            correctCount,
            incorrectCount,
            accuracy,
            timeTakenSec,
            xpEarned,
            weakTopics: weakTopics as any,
            completedAt: new Date(completedAt),
          },
        });
      });
    }

    const progression = await this.statsService.recordOutcome({
      userId,
      xpGained: xpEarned,
      questionsSolved: totalQuestions,
      correctAnswers: correctCount,
      studyTimeSec: timeTakenSec,
      quizCompleted: true,
      perfectScore: totalQuestions >= 5 && correctCount === totalQuestions,
      isFirstSoloQuiz: true,
    });

    const full = await this.getSoloAttempt(userId, attemptId);
    return {
      ...full,
      examName,
      subjectName,
      progression,
    };
  }

  async getSoloAttempt(userId: string, attemptId: string) {
    const { attempt, quiz, questions, examName, subjectName } =
      await this.loadAttemptOwnership(userId, attemptId);

    if (attempt.status !== 'COMPLETED') {
      return {
        attemptId: attempt.id,
        quiz,
        examName,
        subjectName,
        status: attempt.status,
        startedAt: attempt.startedAt,
        questions: questions.map((q: any) => this.sanitizeQuestionForClient(q)),
      };
    }

    let answerRows: any[] = [];
    if (this.prisma.isFallbackMode) {
      answerRows = this.prisma
        .getMockTable<any>('userAnswers')
        .filter((a) => a.attemptId === attemptId);
    } else {
      answerRows = await this.prisma.userAnswer.findMany({ where: { attemptId } });
    }
    const ansMap = new Map(answerRows.map((a) => [a.questionId, a]));

    return {
      attemptId: attempt.id,
      quiz,
      examName,
      subjectName,
      status: attempt.status,
      score: attempt.score,
      maxScore: attempt.maxScore,
      correctCount: attempt.correctCount,
      incorrectCount: attempt.incorrectCount,
      accuracy: attempt.accuracy,
      timeTakenSec: attempt.timeTakenSec,
      xpEarned: attempt.xpEarned,
      weakTopics: attempt.weakTopics || [],
      startedAt: attempt.startedAt,
      completedAt: attempt.completedAt,
      questions: questions.map((q: any) => {
        const ans = ansMap.get(q.id);
        return {
          ...this.sanitizeQuestionForClient(q),
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
          submittedAnswer: ans?.submittedAnswer ?? null,
          isCorrect: Boolean(ans?.isCorrect),
          pointsAwarded: ans?.pointsAwarded ?? 0,
        };
      }),
    };
  }

  async listRecentAttempts(userId: string, limit = 10) {
    if (this.prisma.isFallbackMode) {
      const attempts = this.prisma
        .getMockTable<any>('quizAttempts')
        .filter((a) => a.userId === userId)
        .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))
        .slice(0, limit);
      const quizzes = this.prisma.getMockTable<any>('quizzes');
      const exams = this.prisma.getMockTable<any>('exams');
      const subjects = this.prisma.getMockTable<any>('subjects');

      return attempts.map((a) => {
        const quiz = quizzes.find((q) => q.id === a.quizId);
        const exam = exams.find((e) => e.id === quiz?.examId);
        const subject = subjects.find((s) => s.id === quiz?.subjectId);
        return {
          ...a,
          quizTitle: quiz?.title || 'Solo Quiz',
          examName: exam?.name || 'Exam',
          subjectName: subject?.name || 'Subject',
          difficulty: quiz?.difficulty || 'MEDIUM',
          totalQuestions: quiz?.totalQuestions || 0,
        };
      });
    }

    const attempts = await this.prisma.quizAttempt.findMany({
      where: { userId },
      orderBy: { startedAt: 'desc' },
      take: limit,
      include: {
        quiz: {
          include: {
            exam: { select: { name: true } },
            subject: { select: { name: true } },
          },
        },
      },
    });

    return attempts.map((a) => ({
      ...a,
      quizTitle: a.quiz.title,
      examName: a.quiz.exam.name,
      subjectName: a.quiz.subject.name,
      difficulty: a.quiz.difficulty,
      totalQuestions: a.quiz.totalQuestions,
    }));
  }

  async translateQuizAttempt(userId: string, attemptId: string, targetLanguage: string) {
    const { attempt, questions } = await this.loadAttemptOwnership(userId, attemptId);
    const includeExplanations = attempt.status === 'COMPLETED';
    const items = await this.studyAi.translateQuestionsBatch(
      questions,
      targetLanguage,
      includeExplanations,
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

  private async loadAttemptOwnership(userId: string, attemptId: string) {
    if (this.prisma.isFallbackMode) {
      const attempt = this.prisma
        .getMockTable<any>('quizAttempts')
        .find((a) => a.id === attemptId);
      if (!attempt) throw new NotFoundException('Quiz attempt not found');
      if (attempt.userId !== userId) {
        throw new ForbiddenException('You do not have access to this quiz attempt');
      }
      const quiz = this.prisma
        .getMockTable<any>('quizzes')
        .find((q) => q.id === attempt.quizId);
      if (!quiz) throw new NotFoundException('Quiz not found');
      const questions = this.prisma
        .getMockTable<any>('questions')
        .filter((q) => q.quizId === quiz.id)
        .sort((a, b) => a.orderIndex - b.orderIndex);
      const exam = this.prisma.getMockTable<any>('exams').find((e) => e.id === quiz.examId);
      const subject = this.prisma
        .getMockTable<any>('subjects')
        .find((s) => s.id === quiz.subjectId);
      return {
        attempt,
        quiz,
        questions,
        examName: exam?.name || 'Exam',
        subjectName: subject?.name || 'Subject',
      };
    }

    const attempt = await this.prisma.quizAttempt.findUnique({
      where: { id: attemptId },
      include: {
        quiz: {
          include: {
            exam: { select: { name: true } },
            subject: { select: { name: true } },
            questions: { orderBy: { orderIndex: 'asc' } },
          },
        },
      },
    });

    if (!attempt) throw new NotFoundException('Quiz attempt not found');
    if (attempt.userId !== userId) {
      throw new ForbiddenException('You do not have access to this quiz attempt');
    }

    const { questions, exam, subject, ...quizData } = attempt.quiz;
    return {
      attempt,
      quiz: quizData,
      questions,
      examName: exam.name,
      subjectName: subject.name,
    };
  }
}
