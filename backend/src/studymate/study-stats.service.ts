import { Injectable, Logger, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CACHE_KEYS, CACHE_TTL, CacheService } from '../cache/cache.service';
import { computeLevelFromXp, getPeriodKeys } from './studymate.types';

export interface PerformanceDelta {
  userId: string;
  xpGained: number;
  questionsSolved: number;
  correctAnswers: number;
  studyTimeSec: number;
  quizCompleted?: boolean;
  battleOutcome?: 'WIN' | 'LOSS' | 'DRAW';
  perfectScore?: boolean;
  isFirstSoloQuiz?: boolean;
}

@Injectable()
export class StudyStatsService {
  private readonly logger = new Logger(StudyStatsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly cache?: CacheService,
  ) {}

  /**
   * Atomically updates user XP, level, study streak, statistics, and evaluates achievements.
   * Shared by both Solo Study Mode and Real-Time Multiplayer Battles.
   */
  async recordOutcome(delta: PerformanceDelta): Promise<{
    newXp: number;
    newLevel: number;
    unlockedAchievements: Array<{ code: string; title: string; icon: string; xpReward: number }>;
  }> {
    const now = new Date();
    const { weeklyKey, monthlyKey } = getPeriodKeys(now);
    const todayDate = now.toISOString().slice(0, 10);

    if (this.prisma.isFallbackMode) {
      const users = this.prisma.getMockUsers();
      const userIdx = users.findIndex((u) => u.id === delta.userId);
      if (userIdx === -1) {
        return { newXp: 0, newLevel: 1, unlockedAchievements: [] };
      }

      const statsList = this.prisma.getMockTable<any>('userStatistics');
      let statIdx = statsList.findIndex((s) => s.userId === delta.userId);
      if (statIdx === -1) {
        statsList.push({
          id: crypto.randomUUID(),
          userId: delta.userId,
          totalQuizzesCompleted: 0,
          totalQuestionsSolved: 0,
          totalCorrectAnswers: 0,
          totalBattlesPlayed: 0,
          totalWins: 0,
          totalLosses: 0,
          totalDraws: 0,
          winStreak: 0,
          bestWinStreak: 0,
          totalStudyTimeSec: 0,
          averageAccuracy: 0,
          weeklyXp: 0,
          monthlyXp: 0,
          weeklyPeriodKey: weeklyKey,
          monthlyPeriodKey: monthlyKey,
          lastStudiedAt: null,
          updatedAt: now.toISOString(),
        });
        statIdx = statsList.length - 1;
      }

      const stats = statsList[statIdx];
      const user = users[userIdx];

      const prevStudyDay = stats.lastStudiedAt
        ? new Date(stats.lastStudiedAt).toISOString().slice(0, 10)
        : null;
      const yesterday = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);

      let currentStreak = user.currentStreak ?? 0;
      if (prevStudyDay !== todayDate) {
        currentStreak = prevStudyDay === yesterday ? currentStreak + 1 : 1;
      }
      const longestStreak = Math.max(user.longestStreak ?? 0, currentStreak);

      const totalQuestionsSolved = (stats.totalQuestionsSolved ?? 0) + delta.questionsSolved;
      const totalCorrectAnswers = (stats.totalCorrectAnswers ?? 0) + delta.correctAnswers;
      const averageAccuracy =
        totalQuestionsSolved > 0
          ? Number(((totalCorrectAnswers / totalQuestionsSolved) * 100).toFixed(1))
          : 0;

      const weeklyXpBase = stats.weeklyPeriodKey === weeklyKey ? stats.weeklyXp ?? 0 : 0;
      const monthlyXpBase = stats.monthlyPeriodKey === monthlyKey ? stats.monthlyXp ?? 0 : 0;

      let winStreak = stats.winStreak ?? 0;
      if (delta.battleOutcome === 'WIN') {
        winStreak += 1;
      } else if (delta.battleOutcome === 'LOSS') {
        winStreak = 0;
      }

      statsList[statIdx] = {
        ...stats,
        totalQuizzesCompleted:
          (stats.totalQuizzesCompleted ?? 0) + (delta.quizCompleted ? 1 : 0),
        totalQuestionsSolved,
        totalCorrectAnswers,
        totalBattlesPlayed:
          (stats.totalBattlesPlayed ?? 0) + (delta.battleOutcome ? 1 : 0),
        totalWins: (stats.totalWins ?? 0) + (delta.battleOutcome === 'WIN' ? 1 : 0),
        totalLosses: (stats.totalLosses ?? 0) + (delta.battleOutcome === 'LOSS' ? 1 : 0),
        totalDraws: (stats.totalDraws ?? 0) + (delta.battleOutcome === 'DRAW' ? 1 : 0),
        winStreak,
        bestWinStreak: Math.max(stats.bestWinStreak ?? 0, winStreak),
        totalStudyTimeSec: (stats.totalStudyTimeSec ?? 0) + Math.max(0, delta.studyTimeSec),
        averageAccuracy,
        weeklyXp: weeklyXpBase + delta.xpGained,
        monthlyXp: monthlyXpBase + delta.xpGained,
        weeklyPeriodKey: weeklyKey,
        monthlyPeriodKey: monthlyKey,
        lastStudiedAt: now.toISOString(),
        updatedAt: now.toISOString(),
      };

      let totalXp = (user.xp ?? 0) + delta.xpGained;
      const unlocked = await this.evaluateAndAwardAchievementsFallback(
        delta.userId,
        statsList[statIdx],
        currentStreak,
        delta,
      );
      const achievementBonusXp = unlocked.reduce((sum, a) => sum + a.xpReward, 0);
      totalXp += achievementBonusXp;
      if (achievementBonusXp > 0) {
        statsList[statIdx].weeklyXp += achievementBonusXp;
        statsList[statIdx].monthlyXp += achievementBonusXp;
      }

      const newLevel = computeLevelFromXp(totalXp);
      users[userIdx] = {
        ...user,
        xp: totalXp,
        level: newLevel,
        currentStreak,
        longestStreak,
        updatedAt: now.toISOString(),
      };

      this.prisma.saveMockTable('userStatistics', statsList);
      this.prisma.saveMockUsers(users);
      return { newXp: totalXp, newLevel, unlockedAchievements: unlocked };
    }

    // PostgreSQL transactional update
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: delta.userId } });
      if (!user) {
        return { newXp: 0, newLevel: 1, unlockedAchievements: [] };
      }

      let stats = await tx.userStatistics.findUnique({ where: { userId: delta.userId } });
      if (!stats) {
        stats = await tx.userStatistics.create({
          data: {
            userId: delta.userId,
            weeklyPeriodKey: weeklyKey,
            monthlyPeriodKey: monthlyKey,
          },
        });
      }

      const prevStudyDay = stats.lastStudiedAt
        ? stats.lastStudiedAt.toISOString().slice(0, 10)
        : null;
      const yesterday = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);

      let currentStreak = user.currentStreak;
      if (prevStudyDay !== todayDate) {
        currentStreak = prevStudyDay === yesterday ? currentStreak + 1 : 1;
      }
      const longestStreak = Math.max(user.longestStreak, currentStreak);

      const totalQuestionsSolved = stats.totalQuestionsSolved + delta.questionsSolved;
      const totalCorrectAnswers = stats.totalCorrectAnswers + delta.correctAnswers;
      const averageAccuracy =
        totalQuestionsSolved > 0
          ? Number(((totalCorrectAnswers / totalQuestionsSolved) * 100).toFixed(1))
          : 0;

      const weeklyXpBase = stats.weeklyPeriodKey === weeklyKey ? stats.weeklyXp : 0;
      const monthlyXpBase = stats.monthlyPeriodKey === monthlyKey ? stats.monthlyXp : 0;

      let winStreak = stats.winStreak;
      if (delta.battleOutcome === 'WIN') {
        winStreak += 1;
      } else if (delta.battleOutcome === 'LOSS') {
        winStreak = 0;
      }

      const updatedStats = await tx.userStatistics.update({
        where: { userId: delta.userId },
        data: {
          totalQuizzesCompleted:
            stats.totalQuizzesCompleted + (delta.quizCompleted ? 1 : 0),
          totalQuestionsSolved,
          totalCorrectAnswers,
          totalBattlesPlayed: stats.totalBattlesPlayed + (delta.battleOutcome ? 1 : 0),
          totalWins: stats.totalWins + (delta.battleOutcome === 'WIN' ? 1 : 0),
          totalLosses: stats.totalLosses + (delta.battleOutcome === 'LOSS' ? 1 : 0),
          totalDraws: stats.totalDraws + (delta.battleOutcome === 'DRAW' ? 1 : 0),
          winStreak,
          bestWinStreak: Math.max(stats.bestWinStreak, winStreak),
          totalStudyTimeSec: stats.totalStudyTimeSec + Math.max(0, delta.studyTimeSec),
          averageAccuracy,
          weeklyXp: weeklyXpBase + delta.xpGained,
          monthlyXp: monthlyXpBase + delta.xpGained,
          weeklyPeriodKey: weeklyKey,
          monthlyPeriodKey: monthlyKey,
          lastStudiedAt: now,
        },
      });

      const unlocked = await this.evaluateAndAwardAchievementsDb(
        tx,
        delta.userId,
        updatedStats,
        currentStreak,
        delta,
      );
      const bonusXp = unlocked.reduce((sum, a) => sum + a.xpReward, 0);
      const newXp = user.xp + delta.xpGained + bonusXp;
      const newLevel = computeLevelFromXp(newXp);

      if (bonusXp > 0) {
        await tx.userStatistics.update({
          where: { userId: delta.userId },
          data: {
            weeklyXp: updatedStats.weeklyXp + bonusXp,
            monthlyXp: updatedStats.monthlyXp + bonusXp,
          },
        });
      }

      await tx.user.update({
        where: { id: delta.userId },
        data: {
          xp: newXp,
          level: newLevel,
          currentStreak,
          longestStreak,
        },
      });

      return { newXp, newLevel, unlockedAchievements: unlocked };
    }).then(async (result) => {
      if (this.cache) {
        await this.cache.invalidateCache([
          CACHE_KEYS.userProfile(delta.userId),
          CACHE_KEYS.dashboardStats(delta.userId),
          CACHE_KEYS.leaderboard('global'),
          CACHE_KEYS.leaderboard('weekly'),
          CACHE_KEYS.leaderboard('monthly'),
          CACHE_KEYS.leaderboard('friends', delta.userId),
        ]);
      }
      return result;
    });
  }

  private resolveEarnedCodes(
    stats: {
      totalWins: number;
      totalQuestionsSolved: number;
      totalQuizzesCompleted: number;
    },
    currentStreak: number,
    delta: PerformanceDelta,
  ): string[] {
    const codes: string[] = [];
    if (stats.totalWins >= 1) codes.push('FIRST_VICTORY');
    if (stats.totalWins >= 10) codes.push('TEN_BATTLES_WON');
    if (stats.totalQuestionsSolved >= 100) codes.push('HUNDRED_QUESTIONS');
    if (currentStreak >= 7) codes.push('SEVEN_DAY_STREAK');
    if (delta.perfectScore) codes.push('PERFECT_SCORE');
    if (stats.totalQuizzesCompleted >= 1 || delta.isFirstSoloQuiz) codes.push('QUIZ_INITIATE');
    return codes;
  }

  private async evaluateAndAwardAchievementsFallback(
    userId: string,
    stats: any,
    currentStreak: number,
    delta: PerformanceDelta,
  ) {
    const earnedCodes = this.resolveEarnedCodes(stats, currentStreak, delta);
    if (earnedCodes.length === 0) return [];

    const allAchievements = this.prisma.getMockTable<any>('achievements');
    const userAchievements = this.prisma.getMockTable<any>('userAchievements');
    const alreadyIds = new Set(
      userAchievements.filter((ua) => ua.userId === userId).map((ua) => ua.achievementId),
    );

    const unlocked: Array<{ code: string; title: string; icon: string; xpReward: number }> = [];
    const now = new Date().toISOString();

    for (const code of earnedCodes) {
      const ach = allAchievements.find((a) => a.code === code);
      if (ach && !alreadyIds.has(ach.id)) {
        alreadyIds.add(ach.id);
        userAchievements.push({
          id: crypto.randomUUID(),
          userId,
          achievementId: ach.id,
          unlockedAt: now,
        });
        unlocked.push({
          code: ach.code,
          title: ach.title,
          icon: ach.icon,
          xpReward: ach.xpReward,
        });
      }
    }

    if (unlocked.length > 0) {
      this.prisma.saveMockTable('userAchievements', userAchievements);
    }
    return unlocked;
  }

  private async evaluateAndAwardAchievementsDb(
    tx: any,
    userId: string,
    stats: any,
    currentStreak: number,
    delta: PerformanceDelta,
  ) {
    const earnedCodes = this.resolveEarnedCodes(stats, currentStreak, delta);
    if (earnedCodes.length === 0) return [];

    const candidateAchs = await tx.achievement.findMany({
      where: { code: { in: earnedCodes } },
    });
    const existing = await tx.userAchievement.findMany({
      where: { userId },
      select: { achievementId: true },
    });
    const alreadyIds = new Set(existing.map((e: any) => e.achievementId));

    const unlocked: Array<{ code: string; title: string; icon: string; xpReward: number }> = [];
    for (const ach of candidateAchs) {
      if (!alreadyIds.has(ach.id)) {
        await tx.userAchievement.create({
          data: {
            userId,
            achievementId: ach.id,
          },
        });
        unlocked.push({
          code: ach.code,
          title: ach.title,
          icon: ach.icon,
          xpReward: ach.xpReward,
        });
      }
    }
    return unlocked;
  }

  async getLeaderboard(
    userId: string,
    scope: 'global' | 'friends' | 'weekly' | 'monthly' = 'global',
  ) {
    const { weeklyKey, monthlyKey } = getPeriodKeys();

    if (this.prisma.isFallbackMode) {
      const users = this.prisma.getMockUsers().filter((u) => !u.deletedAt);
      const profiles = this.prisma.getMockProfiles();
      const statsList = this.prisma.getMockTable<any>('userStatistics');
      const friendships = this.prisma.getMockFriendships();

      let allowedUserIds: Set<string> | null = null;
      if (scope === 'friends') {
        allowedUserIds = new Set([userId]);
        for (const f of friendships) {
          if (f.status === 'ACCEPTED') {
            if (f.senderId === userId) allowedUserIds.add(f.receiverId);
            if (f.receiverId === userId) allowedUserIds.add(f.senderId);
          }
        }
      }

      const entries = users
        .filter((u) => !allowedUserIds || allowedUserIds.has(u.id))
        .map((u) => {
          const profile = profiles.find((p) => p.userId === u.id);
          const stats = statsList.find((s) => s.userId === u.id);
          const periodScore =
            scope === 'weekly'
              ? stats?.weeklyPeriodKey === weeklyKey
                ? stats.weeklyXp ?? 0
                : 0
              : scope === 'monthly'
                ? stats?.monthlyPeriodKey === monthlyKey
                  ? stats.monthlyXp ?? 0
                  : 0
                : u.xp ?? 0;

          return {
            userId: u.id,
            username: u.username,
            displayName: profile?.displayName || u.username,
            avatarUrl: profile?.avatarUrl || null,
            level: u.level ?? 1,
            xp: periodScore,
            totalXp: u.xp ?? 0,
            currentStreak: u.currentStreak ?? 0,
            totalWins: stats?.totalWins ?? 0,
            totalQuizzesCompleted: stats?.totalQuizzesCompleted ?? 0,
            averageAccuracy: stats?.averageAccuracy ?? 0,
            isCurrentUser: u.id === userId,
          };
        })
        .sort((a, b) => b.xp - a.xp || b.totalWins - a.totalWins || b.averageAccuracy - a.averageAccuracy)
        .slice(0, 50)
        .map((entry, idx) => ({ rank: idx + 1, ...entry }));

      return { scope, entries };
    }

    const cacheKey = CACHE_KEYS.leaderboard(scope, userId);
    const cacheTtl =
      scope === 'friends' ? CACHE_TTL.leaderboardFriendsSec : CACHE_TTL.leaderboardGlobalSec;

    const loadBoard = async () => {
      let filterIds: string[] | undefined;
      if (scope === 'friends') {
        const links = await this.prisma.friendship.findMany({
          where: {
            status: 'ACCEPTED',
            OR: [{ senderId: userId }, { receiverId: userId }],
          },
          select: { senderId: true, receiverId: true },
        });
        filterIds = Array.from(
          new Set([userId, ...links.map((l) => (l.senderId === userId ? l.receiverId : l.senderId))]),
        );
      }

      const users = await this.prisma.user.findMany({
        where: {
          deletedAt: null,
          ...(filterIds ? { id: { in: filterIds } } : {}),
        },
        orderBy: scope === 'global' ? { xp: 'desc' } : undefined,
        select: {
          id: true,
          username: true,
          xp: true,
          level: true,
          currentStreak: true,
          profile: { select: { displayName: true, avatarUrl: true } },
          statistics: {
            select: {
              weeklyPeriodKey: true,
              weeklyXp: true,
              monthlyPeriodKey: true,
              monthlyXp: true,
              totalWins: true,
              totalQuizzesCompleted: true,
              averageAccuracy: true,
            },
          },
        },
        take: scope === 'global' ? 50 : 100,
      });

      const entries = users
        .map((u) => {
          const periodScore =
            scope === 'weekly'
              ? u.statistics?.weeklyPeriodKey === weeklyKey
                ? u.statistics.weeklyXp
                : 0
              : scope === 'monthly'
                ? u.statistics?.monthlyPeriodKey === monthlyKey
                  ? u.statistics.monthlyXp
                  : 0
                : u.xp;
          return {
            userId: u.id,
            username: u.username,
            displayName: u.profile?.displayName || u.username,
            avatarUrl: u.profile?.avatarUrl || null,
            level: u.level,
            xp: periodScore,
            totalXp: u.xp,
            currentStreak: u.currentStreak,
            totalWins: u.statistics?.totalWins ?? 0,
            totalQuizzesCompleted: u.statistics?.totalQuizzesCompleted ?? 0,
            averageAccuracy: u.statistics?.averageAccuracy ?? 0,
          };
        })
        .sort((a, b) => b.xp - a.xp || b.totalWins - a.totalWins || b.averageAccuracy - a.averageAccuracy)
        .slice(0, 50)
        .map((entry, idx) => ({ rank: idx + 1, ...entry }));

      return { scope, entries };
    };

    // Never store user-specific isCurrentUser flag inside shared leaderboard cache
    const base = this.cache
      ? await this.cache.getOrSetCache(cacheKey, cacheTtl, loadBoard)
      : await loadBoard();

    return {
      scope: base.scope,
      entries: base.entries.map((entry) => ({
        ...entry,
        isCurrentUser: entry.userId === userId,
      })),
    };
  }

  async getAchievementsForUser(userId: string) {
    if (this.prisma.isFallbackMode) {
      const achievements = this.prisma.getMockTable<any>('achievements');
      const unlockedList = this.prisma
        .getMockTable<any>('userAchievements')
        .filter((ua) => ua.userId === userId);
      const unlockedMap = new Map(unlockedList.map((ua) => [ua.achievementId, ua.unlockedAt]));

      return achievements.map((a) => ({
        ...a,
        unlocked: unlockedMap.has(a.id),
        unlockedAt: unlockedMap.get(a.id) ?? null,
      }));
    }

    const [achievements, unlockedList] = await Promise.all([
      this.prisma.achievement.findMany({ orderBy: { xpReward: 'asc' } }),
      this.prisma.userAchievement.findMany({ where: { userId } }),
    ]);
    const unlockedMap = new Map(unlockedList.map((ua) => [ua.achievementId, ua.unlockedAt]));

    return achievements.map((a) => ({
      ...a,
      unlocked: unlockedMap.has(a.id),
      unlockedAt: unlockedMap.get(a.id) ?? null,
    }));
  }

  async getWeakTopicsForUser(userId: string): Promise<string[]> {
    if (this.prisma.isFallbackMode) {
      const attempts = this.prisma
        .getMockTable<any>('quizAttempts')
        .filter((a) => a.userId === userId && a.status === 'COMPLETED')
        .sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt)))
        .slice(0, 5);
      const counts = new Map<string, number>();
      for (const att of attempts) {
        if (Array.isArray(att.weakTopics)) {
          for (const wt of att.weakTopics) {
            const name = typeof wt === 'string' ? wt : wt?.topicName;
            if (name) counts.set(name, (counts.get(name) || 0) + 1);
          }
        }
      }
      return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([t]) => t);
    }

    const attempts = await this.prisma.quizAttempt.findMany({
      where: { userId, status: 'COMPLETED' },
      orderBy: { completedAt: 'desc' },
      take: 5,
      select: { weakTopics: true },
    });

    const counts = new Map<string, number>();
    for (const att of attempts) {
      if (Array.isArray(att.weakTopics)) {
        for (const wt of att.weakTopics as any[]) {
          const name = typeof wt === 'string' ? wt : wt?.topicName;
          if (name) counts.set(name, (counts.get(name) || 0) + 1);
        }
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([t]) => t);
  }
}
