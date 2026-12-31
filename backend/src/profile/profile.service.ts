import { Injectable, NotFoundException, ConflictException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CACHE_KEYS, CACHE_TTL, CacheService } from '../cache/cache.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class ProfileService {
  constructor(
    private prisma: PrismaService,
    @Optional() private cache?: CacheService,
  ) {}

  private formatStats(user: any, stats: any) {
    return {
      xp: user?.xp ?? 0,
      level: user?.level ?? 1,
      currentStreak: user?.currentStreak ?? 0,
      longestStreak: user?.longestStreak ?? 0,
      totalQuizzesCompleted: stats?.totalQuizzesCompleted ?? 0,
      totalQuestionsSolved: stats?.totalQuestionsSolved ?? 0,
      totalCorrectAnswers: stats?.totalCorrectAnswers ?? 0,
      totalBattlesPlayed: stats?.totalBattlesPlayed ?? 0,
      totalWins: stats?.totalWins ?? 0,
      totalLosses: stats?.totalLosses ?? 0,
      totalDraws: stats?.totalDraws ?? 0,
      winStreak: stats?.winStreak ?? 0,
      bestWinStreak: stats?.bestWinStreak ?? 0,
      totalStudyTimeSec: stats?.totalStudyTimeSec ?? 0,
      averageAccuracy: stats?.averageAccuracy ?? 0,
      weeklyXp: stats?.weeklyXp ?? 0,
      monthlyXp: stats?.monthlyXp ?? 0,
    };
  }

  /**
   * Retrieves a user profile by their user ID.
   */
  async getProfile(userId: string) {
    const loader = async () => this.loadProfileUncached(userId);
    if (this.cache && !this.prisma.isFallbackMode) {
      return this.cache.getOrSetCache(CACHE_KEYS.userProfile(userId), CACHE_TTL.profileSec, loader);
    }
    return loader();
  }

  private async loadProfileUncached(userId: string) {
    if (this.prisma.isFallbackMode) {
      const profiles = this.prisma.getMockProfiles();
      const profile = profiles.find((p) => p.userId === userId);
      if (!profile) {
        throw new NotFoundException('Profile not found');
      }
      const user = this.prisma.getMockUsers().find((u) => u.id === userId);
      const stats = this.prisma
        .getMockTable('userStatistics')
        .find((s) => s.userId === userId);
      return {
        ...profile,
        selectedExams: Array.isArray(profile.selectedExams) ? profile.selectedExams : [],
        selectedSubjects: Array.isArray(profile.selectedSubjects) ? profile.selectedSubjects : [],
        preferredDifficulty: profile.preferredDifficulty || 'MEDIUM',
        progressiveMode: Boolean(profile.progressiveMode),
        negativeMarking: Boolean(profile.negativeMarking),
        soundEnabled: profile.soundEnabled !== false,
        preferredLanguage: profile.preferredLanguage || 'en',
        username: user?.username || '',
        email: user?.email || '',
        statistics: this.formatStats(user, stats),
      };
    }

    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      include: {
        user: {
          select: {
            username: true,
            email: true,
            xp: true,
            level: true,
            currentStreak: true,
            longestStreak: true,
            statistics: true,
          },
        },
      },
    });

    if (!profile) {
      throw new NotFoundException('Profile not found');
    }

    const { user, ...profileData } = profile;
    return {
      ...profileData,
      selectedExams: profileData.selectedExams ?? [],
      selectedSubjects: profileData.selectedSubjects ?? [],
      preferredLanguage: profileData.preferredLanguage || 'en',
      username: user?.username || '',
      email: user?.email || '',
      statistics: this.formatStats(user, user?.statistics),
    };
  }

  /**
   * Updates a user profile (and optionally username).
   */
  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const profilePatch: Record<string, any> = {};
    if (dto.displayName !== undefined) profilePatch.displayName = dto.displayName.trim();
    if (dto.avatarUrl !== undefined) profilePatch.avatarUrl = dto.avatarUrl || null;
    if (dto.bio !== undefined) profilePatch.bio = dto.bio;
    if (dto.timezone !== undefined) profilePatch.timezone = dto.timezone;
    if (dto.country !== undefined) profilePatch.country = dto.country;
    if (dto.selectedExams !== undefined) profilePatch.selectedExams = dto.selectedExams;
    if (dto.selectedSubjects !== undefined) profilePatch.selectedSubjects = dto.selectedSubjects;
    if (dto.preferredDifficulty !== undefined) profilePatch.preferredDifficulty = dto.preferredDifficulty;
    if (dto.progressiveMode !== undefined) profilePatch.progressiveMode = dto.progressiveMode;
    if (dto.negativeMarking !== undefined) profilePatch.negativeMarking = dto.negativeMarking;
    if (dto.soundEnabled !== undefined) profilePatch.soundEnabled = dto.soundEnabled;
    if (dto.preferredLanguage !== undefined) profilePatch.preferredLanguage = dto.preferredLanguage;

    const cleanUsername = dto.username?.trim().toLowerCase();

    if (this.prisma.isFallbackMode) {
      const profiles = this.prisma.getMockProfiles();
      const index = profiles.findIndex((p) => p.userId === userId);
      if (index === -1) {
        throw new NotFoundException('Profile not found');
      }

      const users = this.prisma.getMockUsers();
      const userIdx = users.findIndex((u) => u.id === userId);

      if (cleanUsername && userIdx !== -1 && users[userIdx].username?.toLowerCase() !== cleanUsername) {
        const conflict = users.some(
          (u) => u.id !== userId && u.username?.toLowerCase() === cleanUsername,
        );
        if (conflict) {
          throw new ConflictException('Username is already taken');
        }
        users[userIdx].username = cleanUsername;
        users[userIdx].updatedAt = new Date().toISOString();
        this.prisma.saveMockUsers(users);
      }

      profiles[index] = {
        ...profiles[index],
        ...profilePatch,
        updatedAt: new Date().toISOString(),
      };
      this.prisma.saveMockProfiles(profiles);
      return this.getProfile(userId);
    }

    if (cleanUsername) {
      const existingUser = await this.prisma.user.findFirst({
        where: {
          username: { equals: cleanUsername, mode: 'insensitive' },
          NOT: { id: userId },
        },
        select: { id: true },
      });
      if (existingUser) {
        throw new ConflictException('Username is already taken');
      }
      await this.prisma.user.update({
        where: { id: userId },
        data: { username: cleanUsername },
      });
    }

    await this.prisma.profile.update({
      where: { userId },
      data: profilePatch,
    });

    if (this.cache) {
      await this.cache.invalidateCache([
        CACHE_KEYS.userProfile(userId),
        CACHE_KEYS.dashboardStats(userId),
      ]);
      // Ensure updated avatar/displayName reflects promptly in friends lists & leaderboards
      await Promise.all([
        this.cache.invalidatePrefix('friends:list:'),
        this.cache.invalidatePrefix('leaderboard:'),
      ]);
    }

    return this.getProfile(userId);
  }

  /**
   * Searches users by username, display name, or friend code.
   */
  async searchProfiles(currentUserId: string, rawQuery: string) {
    const query = rawQuery.trim();
    if (!query) {
      return [];
    }

    if (this.prisma.isFallbackMode) {
      const lower = query.toLowerCase();
      const users = this.prisma.getMockUsers();
      const profiles = this.prisma.getMockProfiles();

      return profiles
        .filter((p) => {
          if (p.userId === currentUserId) return false;
          const user = users.find((u) => u.id === p.userId);
          if (!user || user.deletedAt) return false;
          return (
            user.username?.toLowerCase().includes(lower) ||
            user.email?.toLowerCase() === lower ||
            p.displayName?.toLowerCase().includes(lower) ||
            p.friendCode?.toLowerCase().includes(lower)
          );
        })
        .slice(0, 15)
        .map((p) => {
          const user = users.find((u) => u.id === p.userId);
          return {
            userId: p.userId,
            username: user?.username || '',
            displayName: p.displayName || user?.username || '',
            avatarUrl: p.avatarUrl || null,
            bio: p.bio || null,
            friendCode: p.friendCode,
            selectedExams: Array.isArray(p.selectedExams) ? p.selectedExams : [],
            selectedSubjects: Array.isArray(p.selectedSubjects) ? p.selectedSubjects : [],
            level: user?.level ?? 1,
            xp: user?.xp ?? 0,
          };
        });
    }

    const profiles = await this.prisma.profile.findMany({
      where: {
        userId: { not: currentUserId },
        user: { deletedAt: null },
        OR: [
          { displayName: { contains: query, mode: 'insensitive' } },
          { friendCode: { contains: query.toUpperCase(), mode: 'insensitive' } },
          { user: { username: { contains: query, mode: 'insensitive' } } },
          { user: { email: { equals: query.toLowerCase(), mode: 'insensitive' } } },
        ],
      },
      include: {
        user: { select: { username: true, level: true, xp: true } },
      },
      take: 15,
    });

    return profiles.map((p) => ({
      userId: p.userId,
      username: p.user?.username || '',
      displayName: p.displayName || p.user?.username || '',
      avatarUrl: p.avatarUrl || null,
      bio: p.bio || null,
      friendCode: p.friendCode,
      selectedExams: p.selectedExams ?? [],
      selectedSubjects: p.selectedSubjects ?? [],
      level: p.user?.level ?? 1,
      xp: p.user?.xp ?? 0,
    }));
  }

  /**
   * Finds a user profile by their friend code.
   */
  async getProfileByFriendCode(friendCode: string) {
    const codeUpper = friendCode.toUpperCase();

    if (this.prisma.isFallbackMode) {
      const profiles = this.prisma.getMockProfiles();
      const profile = profiles.find((p) => p.friendCode === codeUpper);
      if (!profile) {
        throw new NotFoundException('No profile found with that friend code');
      }

      const users = this.prisma.getMockUsers();
      const user = users.find((u) => u.id === profile.userId) || {};

      return {
        ...profile,
        username: user.username || '',
      };
    }

    const profile = await this.prisma.profile.findUnique({
      where: { friendCode: codeUpper },
      include: {
        user: {
          select: {
            username: true,
          },
        },
      },
    });

    if (!profile) {
      throw new NotFoundException('No profile found with that friend code');
    }

    return {
      ...profile,
      username: profile.user?.username || '',
    };
  }
}
