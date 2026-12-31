import { Injectable, NotFoundException, ForbiddenException, BadRequestException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CACHE_KEYS, CacheService } from '../cache/cache.service';
import { CreateGoalDto, UpdateGoalDto } from './dto/create-goal.dto';
import * as crypto from 'crypto';

@Injectable()
export class GoalsService {
  constructor(
    private prisma: PrismaService,
    @Optional() private cache?: CacheService,
  ) {}

  private invalidateAnalytics(userId: string) {
    if (this.cache) {
      void this.cache.deleteCache(CACHE_KEYS.dashboardAnalytics(userId));
    }
  }

  /**
   * Creates a new goal. Only present (today) and future dates are allowed.
   */
  async createGoal(userId: string, dto: CreateGoalDto) {
    const startMs = new Date(dto.startAt).getTime();
    if (Number.isNaN(startMs)) {
      throw new BadRequestException('Invalid start date');
    }

    // Reject dates earlier than today across timezones (UTC midnight minus 14h max offset)
    const now = new Date();
    const utcTodayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const minAllowedStartMs = utcTodayStart - 14 * 60 * 60 * 1000;
    if (startMs < minAllowedStartMs) {
      throw new BadRequestException('Tasks can only be scheduled for today or future dates');
    }
    if (this.prisma.isFallbackMode) {
      const goals = this.prisma.getMockGoals();
      const newGoal = {
        id: crypto.randomUUID(),
        userId,
        title: dto.title,
        description: dto.description || null,
        status: dto.status || 'TODO',
        priority: dto.priority || 'MEDIUM',
        category: dto.category || 'General',
        colorLabel: dto.colorLabel || null,
        estimatedTime: dto.estimatedTime || 30,
        actualTime: dto.actualTime || 0,
        startAt: new Date(dto.startAt).toISOString(),
        endAt: new Date(dto.endAt).toISOString(),
        isRecurring: dto.isRecurring || false,
        recurrenceRule: dto.recurrenceRule || null,
        parentId: dto.parentId || null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      goals.push(newGoal);
      this.prisma.saveMockGoals(goals);
      return newGoal;
    }

    const created = await this.prisma.goal.create({
      data: {
        userId,
        title: dto.title,
        description: dto.description || null,
        status: dto.status || 'TODO',
        priority: dto.priority || 'MEDIUM',
        category: dto.category || 'Work',
        estimatedTime: dto.estimatedTime || 30,
        actualTime: dto.actualTime || 0,
        startAt: new Date(dto.startAt),
        endAt: new Date(dto.endAt),
      },
    });
    this.invalidateAnalytics(userId);
    return created;
  }

  /**
   * Retrieves a single goal.
   */
  async getGoal(userId: string, goalId: string) {
    if (this.prisma.isFallbackMode) {
      const goals = this.prisma.getMockGoals();
      const goal = goals.find((g) => g.id === goalId);
      if (!goal) {
        throw new NotFoundException('Goal not found');
      }

      if (goal.userId !== userId) {
        const isFriend = await this.checkIsFriend(userId, goal.userId);
        if (!isFriend) {
          throw new ForbiddenException('You do not have access to view this goal');
        }
      }
      return goal;
    }

    const goal = await this.prisma.goal.findUnique({
      where: { id: goalId },
    });

    if (!goal) {
      throw new NotFoundException('Goal not found');
    }

    if (goal.userId !== userId) {
      const isFriend = await this.checkIsFriend(userId, goal.userId);
      if (!isFriend) {
        throw new ForbiddenException('You do not have access to view this goal');
      }
    }

    return goal;
  }

  private buildGoalUpdatePatch(dto: UpdateGoalDto, dateAsObject: boolean) {
    const patch: Record<string, any> = {};
    if (dto.title !== undefined) patch.title = dto.title;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.status !== undefined) patch.status = dto.status;
    if (dto.priority !== undefined) patch.priority = dto.priority;
    if (dto.category !== undefined) patch.category = dto.category;
    if (dto.estimatedTime !== undefined) patch.estimatedTime = dto.estimatedTime;
    if (dto.actualTime !== undefined) patch.actualTime = dto.actualTime;
    if (dto.startAt !== undefined) {
      patch.startAt = dateAsObject ? new Date(dto.startAt) : new Date(dto.startAt).toISOString();
    }
    if (dto.endAt !== undefined) {
      patch.endAt = dateAsObject ? new Date(dto.endAt) : new Date(dto.endAt).toISOString();
    }
    if (!dateAsObject) {
      if (dto.colorLabel !== undefined) patch.colorLabel = dto.colorLabel;
      if (dto.isRecurring !== undefined) patch.isRecurring = dto.isRecurring;
      if (dto.recurrenceRule !== undefined) patch.recurrenceRule = dto.recurrenceRule;
      if (dto.parentId !== undefined) patch.parentId = dto.parentId;
    }
    return patch;
  }

  /**
   * Updates an existing goal without overwriting omitted DTO fields.
   */
  async updateGoal(userId: string, goalId: string, dto: UpdateGoalDto) {
    if (this.prisma.isFallbackMode) {
      const goals = this.prisma.getMockGoals();
      const index = goals.findIndex((g) => g.id === goalId);
      if (index === -1) {
        throw new NotFoundException('Goal not found');
      }

      const currentGoal = goals[index];
      if (currentGoal.userId !== userId) {
        throw new ForbiddenException('You are not authorized to update this goal');
      }

      const patch = this.buildGoalUpdatePatch(dto, false);
      goals[index] = {
        ...currentGoal,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      this.prisma.saveMockGoals(goals);
      return goals[index];
    }

    const currentGoal = await this.prisma.goal.findUnique({ where: { id: goalId } });
    if (!currentGoal) {
      throw new NotFoundException('Goal not found');
    }
    if (currentGoal.userId !== userId) {
      throw new ForbiddenException('You are not authorized to update this goal');
    }

    const dataUpdate = this.buildGoalUpdatePatch(dto, true);

    const updated = await this.prisma.goal.update({
      where: { id: goalId },
      data: dataUpdate,
    });
    this.invalidateAnalytics(userId);
    return updated;
  }

  /**
   * Deletes a goal.
   */
  async deleteGoal(userId: string, goalId: string) {
    if (this.prisma.isFallbackMode) {
      const goals = this.prisma.getMockGoals();
      const index = goals.findIndex((g) => g.id === goalId);
      if (index === -1) {
        throw new NotFoundException('Goal not found');
      }

      if (goals[index].userId !== userId) {
        throw new ForbiddenException('You are not authorized to delete this goal');
      }

      this.prisma.saveMockGoals(goals.filter((g) => g.id !== goalId));
      return { message: 'Goal deleted successfully' };
    }

    const currentGoal = await this.prisma.goal.findUnique({ where: { id: goalId } });
    if (!currentGoal) {
      throw new NotFoundException('Goal not found');
    }
    if (currentGoal.userId !== userId) {
      throw new ForbiddenException('You are not authorized to delete this goal');
    }

    await this.prisma.goal.delete({ where: { id: goalId } });
    this.invalidateAnalytics(userId);
    return { message: 'Goal deleted successfully' };
  }

  /**
   * Lists goals for a user (with optional start and end date filters).
   * Retains all past, present, future, and archived plannings permanently.
   */
  async listGoals(userId: string, startAt?: string, endAt?: string) {
    if (this.prisma.isFallbackMode) {
      let goals = this.prisma.getMockGoals().filter((g) => g.userId === userId);
      if (startAt) goals = goals.filter((g) => g.startAt && g.startAt >= startAt);
      if (endAt) goals = goals.filter((g) => g.startAt && g.startAt <= endAt);
      return goals.sort((a, b) => String(a.startAt || '').localeCompare(String(b.startAt || '')));
    }

    const filters: any = { userId };
    if (startAt || endAt) {
      filters.startAt = {};
      if (startAt) filters.startAt.gte = new Date(startAt);
      if (endAt) filters.startAt.lte = new Date(endAt);
    }

    return this.prisma.goal.findMany({
      where: filters,
      orderBy: { startAt: 'asc' },
    });
  }

  /**
   * Add a comment to a goal (Social features).
   */
  async addComment(userId: string, goalId: string, content: string) {
    await this.getGoal(userId, goalId);

    if (this.prisma.isFallbackMode) {
      const comments = this.prisma.getMockComments();
      const profiles = this.prisma.getMockProfiles();
      const profile = profiles.find((p) => p.userId === userId) || {};

      const newComment = {
        id: crypto.randomUUID(),
        goalId,
        userId,
        displayName: profile.displayName || 'User',
        avatarUrl: profile.avatarUrl || null,
        content: content.trim(),
        createdAt: new Date().toISOString(),
      };
      comments.push(newComment);
      this.prisma.saveMockComments(comments);
      return newComment;
    }

    const comment = await this.prisma.comment.create({
      data: {
        goalId,
        userId,
        content: content.trim(),
      },
      include: {
        user: {
          include: { profile: true },
        },
      },
    });

    return {
      id: comment.id,
      goalId: comment.goalId,
      userId: comment.userId,
      displayName: comment.user.profile?.displayName || comment.user.username,
      avatarUrl: comment.user.profile?.avatarUrl || null,
      content: comment.content,
      createdAt: comment.createdAt.toISOString(),
    };
  }

  /**
   * Toggles an emoji reaction on a goal.
   */
  async addReaction(userId: string, goalId: string, emoji: string) {
    await this.getGoal(userId, goalId);

    if (this.prisma.isFallbackMode) {
      const reactions = this.prisma.getMockReactions();
      const docId = `${goalId}_${userId}_${encodeURIComponent(emoji)}`;
      const index = reactions.findIndex((r) => r.id === docId);

      if (index > -1) {
        reactions.splice(index, 1);
        this.prisma.saveMockReactions(reactions);
        return { message: 'Reaction removed', emoji, reacted: false };
      }

      reactions.push({
        id: docId,
        goalId,
        userId,
        emoji,
        createdAt: new Date().toISOString(),
      });
      this.prisma.saveMockReactions(reactions);
      return { message: 'Reaction added successfully', emoji, reacted: true };
    }

    const existing = await this.prisma.reaction.findUnique({
      where: {
        goalId_userId_emoji: { goalId, userId, emoji },
      },
    });

    if (existing) {
      await this.prisma.reaction.delete({
        where: {
          goalId_userId_emoji: { goalId, userId, emoji },
        },
      });
      return { message: 'Reaction removed', emoji, reacted: false };
    }

    await this.prisma.reaction.create({
      data: { goalId, userId, emoji },
    });

    return { message: 'Reaction added successfully', emoji, reacted: true };
  }

  /**
   * Fetch social metadata (comments & reactions) for a goal.
   */
  async getGoalSocialDetails(goalId: string) {
    if (this.prisma.isFallbackMode) {
      const comments = this.prisma.getMockComments().filter((c) => c.goalId === goalId);
      const reactions = this.prisma.getMockReactions().filter((r) => r.goalId === goalId);
      return { comments, reactions };
    }

    const [comments, reactions] = await Promise.all([
      this.prisma.comment.findMany({
        where: { goalId },
        include: { user: { select: { username: true, profile: { select: { displayName: true } } } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.reaction.findMany({
        where: { goalId },
      }),
    ]);

    return { comments, reactions };
  }

  /**
   * Fetch Social Feed activities for a user and their friends.
   */
  async getSocialFeed(userId: string) {
    const friendIds = new Set<string>([userId]);

    if (this.prisma.isFallbackMode) {
      const friendships = this.prisma.getMockFriendships();
      const accepted = friendships.filter(
        (f) => (f.senderId === userId || f.receiverId === userId) && f.status === 'ACCEPTED',
      );
      accepted.forEach((f) => {
        friendIds.add(f.senderId === userId ? f.receiverId : f.senderId);
      });

      const completedGoals = this.prisma
        .getMockGoals()
        .filter((g) => friendIds.has(g.userId) && g.status === 'COMPLETED');

      const profiles = this.prisma.getMockProfiles();
      const allComments = this.prisma.getMockComments();
      const allReactions = this.prisma.getMockReactions();

      const hydrated = completedGoals.map((g) => {
        const profile = profiles.find((p) => p.userId === g.userId) || {};
        const goalComments = allComments
          .filter((c) => c.goalId === g.id)
          .map((c) => ({
            id: c.id,
            user: c.userId === userId ? 'You' : c.displayName || 'Friend',
            text: c.content,
          }));
        const goalReactions = Array.from(
          new Set(allReactions.filter((r) => r.goalId === g.id).map((r) => r.emoji as string)),
        );

        return {
          id: g.id,
          userId: g.userId,
          type: 'GOAL_COMPLETED',
          createdAt: g.updatedAt,
          displayName: g.userId === userId ? 'You' : profile.displayName || 'Unknown Friend',
          avatarUrl: profile.avatarUrl || null,
          content: JSON.stringify({
            goalId: g.id,
            title: g.title,
            completedAt: g.updatedAt,
          }),
          comments: goalComments,
          reactions: goalReactions,
        };
      });

      return hydrated.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    }

    const friendships = await this.prisma.friendship.findMany({
      where: {
        OR: [{ senderId: userId }, { receiverId: userId }],
        status: 'ACCEPTED',
      },
    });

    friendships.forEach((f) => {
      friendIds.add(f.senderId === userId ? f.receiverId : f.senderId);
    });

    const completedGoals = await this.prisma.goal.findMany({
      where: {
        userId: { in: Array.from(friendIds) },
        status: 'COMPLETED',
      },
      include: {
        user: {
          include: { profile: true },
        },
        comments: {
          include: { user: { include: { profile: true } } },
          orderBy: { createdAt: 'asc' },
        },
        reactions: true,
      },
      orderBy: { updatedAt: 'desc' },
    });

    return completedGoals.map((g) => ({
      id: g.id,
      userId: g.userId,
      type: 'GOAL_COMPLETED',
      createdAt: g.updatedAt.toISOString(),
      displayName: g.userId === userId ? 'You' : g.user.profile?.displayName || g.user.username,
      avatarUrl: g.user.profile?.avatarUrl || null,
      content: JSON.stringify({
        goalId: g.id,
        title: g.title,
        completedAt: g.updatedAt.toISOString(),
      }),
      comments: g.comments.map((c) => ({
        id: c.id,
        user: c.userId === userId ? 'You' : c.user.profile?.displayName || c.user.username,
        text: c.content,
      })),
      reactions: Array.from(new Set(g.reactions.map((r) => r.emoji))),
    }));
  }

  /**
   * Helper to verify if two users are accepted friends.
   */
  private async checkIsFriend(userId: string, targetId: string): Promise<boolean> {
    if (this.prisma.isFallbackMode) {
      const friendships = this.prisma.getMockFriendships();
      return friendships.some(
        (f) =>
          ((f.senderId === userId && f.receiverId === targetId) ||
            (f.senderId === targetId && f.receiverId === userId)) &&
          f.status === 'ACCEPTED',
      );
    }

    const friendship = await this.prisma.friendship.findFirst({
      where: {
        OR: [
          { senderId: userId, receiverId: targetId },
          { senderId: targetId, receiverId: userId },
        ],
        status: 'ACCEPTED',
      },
    });

    return !!friendship;
  }
}
