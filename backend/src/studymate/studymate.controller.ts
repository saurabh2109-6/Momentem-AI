import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Optional,
  UseGuards,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { FriendsService } from '../friends/friends.service';
import { ProfileService } from '../profile/profile.service';
import { PrismaService } from '../prisma/prisma.service';
import { CACHE_KEYS, CACHE_TTL, CacheService } from '../cache/cache.service';
import { StudyCatalogService } from './study-catalog.service';
import { StudyAiService } from './study-ai.service';
import { StudyStatsService } from './study-stats.service';
import { QuizService } from './quiz.service';
import { BattlesService } from './battles.service';
import { BattlesGateway } from './battles.gateway';
import {
  CreateChallengeDto,
  CreateCustomExamDto,
  CreateCustomSubjectDto,
  CreateCustomTopicDto,
  ResolveQuizInputDto,
  StartSoloQuizDto,
  StudyAssistantDto,
  SubmitSoloQuizDto,
  TranslateQuizDto,
} from './dto/studymate.dto';
import { SUPPORTED_LANGUAGES } from './studymate.types';

@Controller('studymate')
@UseGuards(FirebaseAuthGuard)
export class StudyMateController {
  constructor(
    private readonly catalog: StudyCatalogService,
    private readonly studyAi: StudyAiService,
    private readonly statsService: StudyStatsService,
    private readonly quizService: QuizService,
    private readonly battlesService: BattlesService,
    private readonly battlesGateway: BattlesGateway,
    private readonly friendsService: FriendsService,
    private readonly profileService: ProfileService,
    private readonly prisma: PrismaService,
    @Optional() private readonly cache?: CacheService,
  ) {}

  @Get('languages')
  listLanguages() {
    return SUPPORTED_LANGUAGES;
  }

  @Get('dashboard')
  async getDashboard(@GetUser('id') userId: string) {
    const loadDashboard = async () => this.buildDashboardPayload(userId);
    if (this.cache && !this.prisma.isFallbackMode) {
      return this.cache.getOrSetCache(
        CACHE_KEYS.dashboardStats(userId),
        CACHE_TTL.dashboardSec,
        loadDashboard,
      );
    }
    return loadDashboard();
  }

  private async buildDashboardPayload(userId: string) {
    const [
      profile,
      recentQuizzes,
      recentBattles,
      challenges,
      achievements,
      weakTopics,
      friendsOverview,
    ] = await Promise.all([
      this.profileService.getProfile(userId),
      this.quizService.listRecentAttempts(userId, 6),
      this.battlesService.listRecentBattles(userId, 6),
      this.battlesService.listChallenges(userId),
      this.statsService.getAchievementsForUser(userId),
      this.statsService.getWeakTopicsForUser(userId),
      this.getFriendsOverview(userId),
    ]);

    // Build 7-day study activity series for weekly performance chart
    const today = new Date();
    const weeklySeries: Array<{ date: string; quizzes: number; battles: number; accuracy: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86400000);
      const dayKey = d.toISOString().slice(0, 10);
      const dayQuizzes = recentQuizzes.filter((q: any) =>
        String(q.completedAt || q.startedAt).startsWith(dayKey),
      );
      const dayBattles = recentBattles.filter((b: any) =>
        String(b.completedAt || b.createdAt).startsWith(dayKey),
      );
      const avgAcc = dayQuizzes.length
        ? Math.round(dayQuizzes.reduce((sum: number, q: any) => sum + (q.accuracy || 0), 0) / dayQuizzes.length)
        : 0;
      weeklySeries.push({
        date: dayKey,
        quizzes: dayQuizzes.length,
        battles: dayBattles.length,
        accuracy: avgAcc,
      });
    }

    const upcomingChallenges = challenges.incoming.filter((c: any) => c.status === 'PENDING');
    const recommendedTopics =
      weakTopics.length > 0
        ? weakTopics
        : ['Constitutional Framework & Preamble', 'Dynamic Programming & Greedy', 'RBI Monetary Policy'];

    return {
      profile,
      statistics: profile.statistics,
      recentQuizzes,
      recentBattles,
      upcomingChallenges,
      achievements,
      recommendedTopics,
      weeklySeries,
      friendsActivity: friendsOverview.slice(0, 6),
    };
  }

  // --- Exams, Subjects, Topics ---

  @Get('exams')
  listExams(@GetUser('id') userId: string, @Query('category') category?: string) {
    return this.catalog.listExams(userId, category);
  }

  @Get('exams/:examId')
  getExamHierarchy(@GetUser('id') userId: string, @Param('examId') examId: string) {
    return this.catalog.getExamHierarchy(examId, userId);
  }

  @Post('exams')
  createCustomExam(@GetUser('id') userId: string, @Body() dto: CreateCustomExamDto) {
    return this.catalog.createCustomExam(userId, dto);
  }

  @Post('subjects')
  createCustomSubject(@GetUser('id') userId: string, @Body() dto: CreateCustomSubjectDto) {
    return this.catalog.createCustomSubject(userId, dto);
  }

  @Post('topics')
  createCustomTopic(@GetUser('id') userId: string, @Body() dto: CreateCustomTopicDto) {
    return this.catalog.createCustomTopic(userId, dto);
  }

  @Post('catalog/resolve')
  resolveQuizInput(@GetUser('id') userId: string, @Body() dto: ResolveQuizInputDto) {
    return this.catalog.resolveOrCreateCustomContext(userId, dto);
  }

  // --- Solo Study Mode ---

  @Post('quizzes/solo')
  startSoloQuiz(@GetUser('id') userId: string, @Body() dto: StartSoloQuizDto) {
    return this.quizService.startSoloQuiz(userId, dto);
  }

  @Get('quizzes/attempts/recent')
  listRecentAttempts(@GetUser('id') userId: string) {
    return this.quizService.listRecentAttempts(userId, 15);
  }

  @Get('quizzes/attempts/:attemptId')
  getSoloAttempt(@GetUser('id') userId: string, @Param('attemptId') attemptId: string) {
    return this.quizService.getSoloAttempt(userId, attemptId);
  }

  @Post('quizzes/attempts/:attemptId/advance')
  @HttpCode(HttpStatus.OK)
  advanceProgressiveQuiz(
    @GetUser('id') userId: string,
    @Param('attemptId') attemptId: string,
    @Body() dto: SubmitSoloQuizDto,
  ) {
    return this.quizService.advanceProgressiveQuiz(userId, attemptId, dto);
  }

  @Post('quizzes/attempts/:attemptId/submit')
  @HttpCode(HttpStatus.OK)
  submitSoloQuiz(
    @GetUser('id') userId: string,
    @Param('attemptId') attemptId: string,
    @Body() dto: SubmitSoloQuizDto,
  ) {
    return this.quizService.submitSoloQuiz(userId, attemptId, dto);
  }

  @Post('quizzes/attempts/:attemptId/translate')
  @HttpCode(HttpStatus.OK)
  translateSoloQuiz(
    @GetUser('id') userId: string,
    @Param('attemptId') attemptId: string,
    @Body() dto: TranslateQuizDto,
  ) {
    return this.quizService.translateQuizAttempt(userId, attemptId, dto.targetLanguage);
  }

  // --- Challenges & Multiplayer Battles ---

  @Post('challenges')
  async createChallenge(@GetUser('id') userId: string, @Body() dto: CreateChallengeDto) {
    const challenge = await this.battlesService.createChallenge(userId, dto);
    this.battlesGateway.emitChallengeCreated(challenge);
    return challenge;
  }

  @Get('challenges')
  listChallenges(@GetUser('id') userId: string) {
    return this.battlesService.listChallenges(userId);
  }

  @Post('challenges/:id/accept')
  @HttpCode(HttpStatus.OK)
  async acceptChallenge(@GetUser('id') userId: string, @Param('id') id: string) {
    const result = await this.battlesService.acceptChallenge(userId, id);
    this.battlesGateway.emitChallengeAccepted(result);
    return result;
  }

  @Post('challenges/:id/reject')
  @HttpCode(HttpStatus.OK)
  async rejectChallenge(@GetUser('id') userId: string, @Param('id') id: string) {
    const challenge = await this.battlesService.rejectChallenge(userId, id);
    this.battlesGateway.emitChallengeRejected(challenge);
    return challenge;
  }

  @Get('battles/recent')
  listRecentBattles(@GetUser('id') userId: string) {
    return this.battlesService.listRecentBattles(userId, 15);
  }

  @Get('battles/:battleId')
  getBattleState(@GetUser('id') userId: string, @Param('battleId') battleId: string) {
    return this.battlesService.getBattleState(userId, battleId);
  }

  @Post('battles/:battleId/ready')
  @HttpCode(HttpStatus.OK)
  async markBattleReady(@GetUser('id') userId: string, @Param('battleId') battleId: string) {
    const res = await this.battlesService.markParticipantReady(userId, battleId);
    const memberIds = (res.state?.participants || []).map((p: any) => p.userId).filter(Boolean);
    if (res.startedNow) {
      this.battlesGateway.emitBattleStateSync(memberIds, 'battle:started', res.state);
    } else {
      this.battlesGateway.emitBattleStateSync(memberIds, 'battle:state_sync', res.state);
    }
    return res;
  }

  @Post('battles/:battleId/answer')
  @HttpCode(HttpStatus.OK)
  async submitBattleAnswerHttp(
    @GetUser('id') userId: string,
    @Param('battleId') battleId: string,
    @Body() body: { questionId: string; submittedAnswer: unknown },
  ) {
    const submission = await this.battlesService.submitBattleAnswer(
      userId,
      battleId,
      body.questionId,
      body.submittedAnswer,
    );

    const preAdvanceState = await this.battlesService.formatBattleForUser(userId, battleId);
    const memberIds = (preAdvanceState?.participants || []).map((p: any) => p.userId).filter(Boolean);

    this.battlesGateway.emitBattleStateSync(memberIds, 'battle:answer_status', {
      battleId,
      questionIndex: submission.questionIndex,
      userId,
      status: 'Answer submitted',
    });

    if (submission.bothAnswered) {
      try {
        const advanceRes = await this.battlesService.advanceBattleQuestion(
          battleId,
          submission.questionIndex,
        );
        if (advanceRes?.completed) {
          const finalState = await this.battlesService.formatBattleForUser(userId, battleId);
          this.battlesGateway.emitBattleStateSync(memberIds, 'battle:completed', finalState);
          return { ok: true, bothAnswered: true, completed: true, state: finalState };
        }
        if (advanceRes && !advanceRes.completed) {
          const nextState = await this.battlesService.formatBattleForUser(userId, battleId);
          this.battlesGateway.emitBattleStateSync(memberIds, 'battle:next_question', nextState);
          return { ok: true, bothAnswered: true, completed: false, state: nextState };
        }
      } catch {
        // Concurrent timeout advance may have already progressed this question
        const latest = await this.battlesService.formatBattleForUser(userId, battleId);
        return {
          ok: true,
          bothAnswered: true,
          completed: latest.battle.status === 'COMPLETED',
          state: latest,
        };
      }
    }

    return { ok: true, bothAnswered: submission.bothAnswered, completed: false, state: preAdvanceState };
  }

  @Post('battles/:battleId/advance')
  @HttpCode(HttpStatus.OK)
  async advanceBattleOnTimeout(
    @GetUser('id') userId: string,
    @Param('battleId') battleId: string,
  ) {
    const state = await this.battlesService.formatBattleForUser(userId, battleId);
    if (state.battle.status !== 'IN_PROGRESS') {
      return { advanced: false, state };
    }
    // Only allow timeout advance when the server clock actually reached expiry (with 500ms slack)
    if ((state.battle.remainingMs ?? 1) > 500) {
      return { advanced: false, state };
    }
    const advanceRes = await this.battlesService.advanceBattleQuestion(
      battleId,
      state.battle.currentQuestionIndex,
    );
    const updatedState = await this.battlesService.formatBattleForUser(userId, battleId);
    const memberIds = (updatedState?.participants || []).map((p: any) => p.userId).filter(Boolean);
    if (advanceRes?.completed) {
      this.battlesGateway.emitBattleStateSync(memberIds, 'battle:completed', updatedState);
    } else if (advanceRes) {
      this.battlesGateway.emitBattleStateSync(memberIds, 'battle:next_question', updatedState);
    }
    return { advanced: Boolean(advanceRes), state: updatedState };
  }

  @Post('battles/:battleId/translate')
  @HttpCode(HttpStatus.OK)
  translateBattle(
    @GetUser('id') userId: string,
    @Param('battleId') battleId: string,
    @Body() dto: TranslateQuizDto,
  ) {
    return this.battlesService.translateBattleQuestions(userId, battleId, dto.targetLanguage);
  }

  // --- Leaderboards & Achievements ---

  @Get('leaderboards')
  getLeaderboard(
    @GetUser('id') userId: string,
    @Query('scope') scope: 'global' | 'friends' | 'weekly' | 'monthly' = 'global',
  ) {
    return this.statsService.getLeaderboard(userId, scope);
  }

  @Get('achievements')
  getAchievements(@GetUser('id') userId: string) {
    return this.statsService.getAchievementsForUser(userId);
  }

  // --- Study with AI (Persistent History!) ---

  @Get('ai/history')
  async getAiHistory(@GetUser('id') userId: string) {
    if (this.prisma.isFallbackMode) {
      const rows = this.prisma
        .getMockTable<any>('aiTutorHistory')
        .filter((r) => r.userId === userId)
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      const last = rows[rows.length - 1];
      return {
        messages: rows.map((r) => ({
          id: r.id,
          role: r.role === 'user' ? 'user' : 'model',
          text: r.text,
          createdAt: r.createdAt,
        })),
        context: last
          ? {
              examName: last.examName || undefined,
              subjectName: last.subjectName || undefined,
              topicName: last.topicName || undefined,
              difficulty: last.difficulty || undefined,
              language: last.language || undefined,
            }
          : null,
      };
    }

    const rows = await this.prisma.$queryRawUnsafe<Array<any>>(
      'SELECT "id", "role", "text", "examName", "subjectName", "topicName", "difficulty", "language", "createdAt" FROM "AiTutorMessage" WHERE "userId" = $1 ORDER BY "createdAt" ASC LIMIT 120',
      userId,
    );
    const last = rows[rows.length - 1];
    return {
      messages: rows.map((r) => ({
        id: r.id,
        role: r.role === 'user' ? 'user' : 'model',
        text: r.text,
        createdAt: r.createdAt,
      })),
      context: last
        ? {
            examName: last.examName || undefined,
            subjectName: last.subjectName || undefined,
            topicName: last.topicName || undefined,
            difficulty: last.difficulty || undefined,
            language: last.language || undefined,
          }
        : null,
    };
  }

  @Delete('ai/history')
  async clearAiHistory(@GetUser('id') userId: string) {
    if (this.prisma.isFallbackMode) {
      const remaining = this.prisma
        .getMockTable<any>('aiTutorHistory')
        .filter((r) => r.userId !== userId);
      this.prisma.saveMockTable('aiTutorHistory', remaining);
      return { cleared: true };
    }

    await this.prisma.$executeRawUnsafe(
      'DELETE FROM "AiTutorMessage" WHERE "userId" = $1',
      userId,
    );
    return { cleared: true };
  }

  @Post('ai/assist')
  @HttpCode(HttpStatus.OK)
  async studyAssistant(@GetUser('id') userId: string, @Body() dto: StudyAssistantDto) {
    const [weakTopics, profile] = await Promise.all([
      this.statsService.getWeakTopicsForUser(userId),
      this.profileService.getProfile(userId),
    ]);
    const effectiveLang = dto.language || profile.preferredLanguage || 'en';
    const result = await this.studyAi.runStudyAssistant({
      mode: dto.mode || 'chat',
      examName: dto.examName,
      subjectName: dto.subjectName,
      topicName: dto.topicName,
      difficulty: dto.difficulty,
      language: effectiveLang,
      message: dto.message,
      questionStatement: dto.questionStatement,
      userAnswer: dto.userAnswer,
      correctAnswer: dto.correctAnswer,
      weakTopics,
      history: dto.history,
    });

    // Build readable user prompt label and persist BOTH turns
    const subjectLabel = dto.topicName || dto.subjectName || 'this topic';
    const promptByMode: Record<string, string> = {
      chat: dto.message || 'Help me study',
      explain_topic: `Explain Topic: ${subjectLabel}`,
      simplify_concept: `Simplify Concept: ${subjectLabel}`,
      practice_questions: `Generate Practice Questions for ${subjectLabel}`,
      short_notes: `Create Short Revision Notes for ${subjectLabel}`,
      explain_incorrect: `Explain Incorrect Answer for ${subjectLabel}`,
      examples: `Worked Examples for ${subjectLabel}`,
      revision_plan: `7-Day Revision Plan for ${dto.examName || 'Exam'} (${dto.subjectName || 'General'})`,
    };
    const userPrompt = promptByMode[dto.mode || 'chat'] || dto.message || 'Help me study';
    const userMsgId = crypto.randomUUID();
    const modelMsgId = crypto.randomUUID();
    const nowUser = new Date().toISOString();
    const nowModel = new Date(Date.now() + 1).toISOString();

    if (this.prisma.isFallbackMode) {
      const table = this.prisma.getMockTable<any>('aiTutorHistory');
      table.push(
        {
          id: userMsgId,
          userId,
          role: 'user',
          text: userPrompt,
          examName: dto.examName || null,
          subjectName: dto.subjectName || null,
          topicName: dto.topicName || null,
          difficulty: dto.difficulty || null,
          language: effectiveLang,
          createdAt: nowUser,
        },
        {
          id: modelMsgId,
          userId,
          role: 'model',
          text: result.reply || 'No response.',
          examName: dto.examName || null,
          subjectName: dto.subjectName || null,
          topicName: dto.topicName || null,
          difficulty: dto.difficulty || null,
          language: effectiveLang,
          createdAt: nowModel,
        },
      );
      this.prisma.saveMockTable('aiTutorHistory', table);
    } else {
      await this.prisma.$executeRawUnsafe(
        'INSERT INTO "AiTutorMessage" ("id","userId","role","text","examName","subjectName","topicName","difficulty","language","createdAt") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10), ($11,$12,$13,$14,$15,$16,$17,$18,$19,$20)',
        userMsgId,
        userId,
        'user',
        userPrompt,
        dto.examName || null,
        dto.subjectName || null,
        dto.topicName || null,
        dto.difficulty || null,
        effectiveLang,
        new Date(nowUser),
        modelMsgId,
        userId,
        'model',
        result.reply || 'No response.',
        dto.examName || null,
        dto.subjectName || null,
        dto.topicName || null,
        dto.difficulty || null,
        effectiveLang,
        new Date(nowModel),
      );
    }

    return {
      ...result,
      userMessageId: userMsgId,
      modelMessageId: modelMsgId,
    };
  }

  // --- Friends with Presence & Permitted Study Stats ---

  @Get('friends/overview')
  async getFriendsOverview(@GetUser('id') userId: string) {
    const friends = await this.friendsService.listFriends(userId);
    const friendIds = friends.map((f: any) => f.userId);
    if (friendIds.length === 0) return [];

    const statsMap = new Map<string, any>();
    const profilePrefsMap = new Map<string, any>();

    if (this.prisma.isFallbackMode) {
      for (const s of this.prisma.getMockTable<any>('userStatistics')) {
        if (friendIds.includes(s.userId)) statsMap.set(s.userId, s);
      }
      for (const p of this.prisma.getMockProfiles()) {
        if (friendIds.includes(p.userId)) profilePrefsMap.set(p.userId, p);
      }
      const usersMap = new Map(this.prisma.getMockUsers().map((u) => [u.id, u]));

      return friends.map((f: any) => {
        const s = statsMap.get(f.userId);
        const p = profilePrefsMap.get(f.userId);
        const u = usersMap.get(f.userId);
        return {
          ...f,
          isOnline: this.battlesGateway.isUserOnline(f.userId),
          selectedExams: Array.isArray(p?.selectedExams) ? p.selectedExams : [],
          selectedSubjects: Array.isArray(p?.selectedSubjects) ? p.selectedSubjects : [],
          publicStats: {
            level: u?.level ?? 1,
            xp: u?.xp ?? 0,
            currentStreak: u?.currentStreak ?? 0,
            totalQuizzesCompleted: s?.totalQuizzesCompleted ?? 0,
            totalWins: s?.totalWins ?? 0,
            totalLosses: s?.totalLosses ?? 0,
            averageAccuracy: s?.averageAccuracy ?? 0,
          },
        };
      });
    }

    const users = await this.prisma.user.findMany({
      where: { id: { in: friendIds } },
      select: {
        id: true,
        level: true,
        xp: true,
        currentStreak: true,
        profile: { select: { selectedExams: true, selectedSubjects: true } },
        statistics: {
          select: {
            totalQuizzesCompleted: true,
            totalWins: true,
            totalLosses: true,
            averageAccuracy: true,
          },
        },
      },
    });
    const byId = new Map(users.map((u) => [u.id, u]));

    return friends.map((f: any) => {
      const u = byId.get(f.userId);
      return {
        ...f,
        isOnline: Boolean(f.isOnline || this.battlesGateway.isUserOnline(f.userId)),
        lastSeenAt: f.lastSeenAt ?? null,
        selectedExams: u?.profile?.selectedExams ?? [],
        selectedSubjects: u?.profile?.selectedSubjects ?? [],
        publicStats: {
          level: u?.level ?? 1,
          xp: u?.xp ?? 0,
          currentStreak: u?.currentStreak ?? 0,
          totalQuizzesCompleted: u?.statistics?.totalQuizzesCompleted ?? 0,
          totalWins: u?.statistics?.totalWins ?? 0,
          totalLosses: u?.statistics?.totalLosses ?? 0,
          averageAccuracy: u?.statistics?.averageAccuracy ?? 0,
        },
      };
    });
  }
}
