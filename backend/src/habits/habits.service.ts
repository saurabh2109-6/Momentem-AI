import { Injectable, NotFoundException, ForbiddenException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CACHE_KEYS, CacheService } from '../cache/cache.service';
import { CreateHabitDto, UpdateHabitDto, LogHabitDto } from './dto/create-habit.dto';
import * as crypto from 'crypto';

@Injectable()
export class HabitsService {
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
   * Creates a new habit.
   */
  async createHabit(userId: string, dto: CreateHabitDto) {
    if (this.prisma.isFallbackMode) {
      const habits = this.prisma.getMockHabits();
      const newHabit = {
        id: crypto.randomUUID(),
        userId,
        name: dto.name,
        description: dto.description || null,
        frequency: dto.frequency,
        daysOfWeek: dto.daysOfWeek || [],
        logs: {},
        currentStreak: 0,
        longestStreak: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      habits.push(newHabit);
      this.prisma.saveMockHabits(habits);
      return newHabit;
    }

    const created = await this.prisma.habit.create({
      data: {
        userId,
        name: dto.name,
        description: dto.description || null,
        frequency: dto.frequency,
        daysOfWeek: dto.daysOfWeek || [],
        logs: {},
      },
    });
    this.invalidateAnalytics(userId);
    return created;
  }

  /**
   * Retrieves a single habit.
   */
  async getHabit(userId: string, habitId: string) {
    if (this.prisma.isFallbackMode) {
      const habits = this.prisma.getMockHabits();
      const habit = habits.find((h) => h.id === habitId);
      if (!habit) {
        throw new NotFoundException('Habit not found');
      }
      if (habit.userId !== userId) {
        throw new ForbiddenException('You do not have access to this habit');
      }
      return habit;
    }

    const habit = await this.prisma.habit.findUnique({
      where: { id: habitId },
    });

    if (!habit) {
      throw new NotFoundException('Habit not found');
    }

    if (habit.userId !== userId) {
      throw new ForbiddenException('You do not have access to this habit');
    }

    return habit;
  }

  /**
   * Updates an existing habit without overwriting omitted DTO fields.
   */
  async updateHabit(userId: string, habitId: string, dto: UpdateHabitDto) {
    const patch: Record<string, any> = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.frequency !== undefined) patch.frequency = dto.frequency;
    if (dto.daysOfWeek !== undefined) patch.daysOfWeek = dto.daysOfWeek;

    if (this.prisma.isFallbackMode) {
      const habits = this.prisma.getMockHabits();
      const index = habits.findIndex((h) => h.id === habitId);
      if (index === -1) {
        throw new NotFoundException('Habit not found');
      }

      const habit = habits[index];
      if (habit.userId !== userId) {
        throw new ForbiddenException('You are not authorized to update this habit');
      }

      habits[index] = {
        ...habit,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      this.prisma.saveMockHabits(habits);
      return habits[index];
    }

    const currentHabit = await this.prisma.habit.findUnique({ where: { id: habitId } });
    if (!currentHabit) {
      throw new NotFoundException('Habit not found');
    }
    if (currentHabit.userId !== userId) {
      throw new ForbiddenException('You are not authorized to update this habit');
    }

    const updated = await this.prisma.habit.update({
      where: { id: habitId },
      data: patch,
    });
    this.invalidateAnalytics(userId);
    return updated;
  }

  /**
   * Deletes a habit.
   */
  async deleteHabit(userId: string, habitId: string) {
    if (this.prisma.isFallbackMode) {
      const habits = this.prisma.getMockHabits();
      const index = habits.findIndex((h) => h.id === habitId);
      if (index === -1) {
        throw new NotFoundException('Habit not found');
      }

      if (habits[index].userId !== userId) {
        throw new ForbiddenException('You are not authorized to delete this habit');
      }

      this.prisma.saveMockHabits(habits.filter((h) => h.id !== habitId));
      return { message: 'Habit deleted successfully' };
    }

    const currentHabit = await this.prisma.habit.findUnique({ where: { id: habitId } });
    if (!currentHabit) {
      throw new NotFoundException('Habit not found');
    }
    if (currentHabit.userId !== userId) {
      throw new ForbiddenException('You are not authorized to delete this habit');
    }

    await this.prisma.habit.delete({ where: { id: habitId } });
    this.invalidateAnalytics(userId);
    return { message: 'Habit deleted successfully' };
  }

  /**
   * Lists all habits for a user.
   */
  async listHabits(userId: string) {
    if (this.prisma.isFallbackMode) {
      return this.prisma.getMockHabits().filter((h) => h.userId === userId);
    }

    return this.prisma.habit.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Logs a completion/uncompletion date for a habit and recalculates streaks.
   */
  async logHabit(userId: string, habitId: string, dto: LogHabitDto) {
    const habit = await this.getHabit(userId, habitId);

    const logs = (habit.logs as Record<string, boolean>) || {};
    const updatedLogs = { ...logs };
    updatedLogs[dto.date] = dto.completed;

    const streakResult = this.calculateStreaks(updatedLogs, dto.date);

    if (this.prisma.isFallbackMode) {
      const habits = this.prisma.getMockHabits();
      const index = habits.findIndex((h) => h.id === habitId);
      habits[index].logs = updatedLogs;
      habits[index].currentStreak = streakResult.currentStreak;
      habits[index].longestStreak = streakResult.longestStreak;
      habits[index].updatedAt = new Date().toISOString();
      this.prisma.saveMockHabits(habits);
    } else {
      await this.prisma.habit.update({
        where: { id: habitId },
        data: {
          logs: updatedLogs,
          currentStreak: streakResult.currentStreak,
          longestStreak: streakResult.longestStreak,
        },
      });
    }

    this.invalidateAnalytics(userId);
    return {
      habitId,
      date: dto.date,
      completed: dto.completed,
      currentStreak: streakResult.currentStreak,
      longestStreak: streakResult.longestStreak,
    };
  }

  /**
   * Core algorithm to compute streaks from date maps (YYYY-MM-DD).
   */
  private calculateStreaks(logs: Record<string, boolean>, referenceDateStr?: string) {
    const completedDates = Object.keys(logs)
      .filter((dateStr) => logs[dateStr] === true)
      .sort((a, b) => b.localeCompare(a));

    if (completedDates.length === 0) {
      return { currentStreak: 0, longestStreak: 0 };
    }

    const parseUtcDay = (dateStr: string) => {
      const [y, m, d] = dateStr.split('-').map(Number);
      return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
    };
    const formatUtcDay = (d: Date) => d.toISOString().split('T')[0];

    const utcTodayStr = formatUtcDay(new Date());
    const utcTomorrowDate = parseUtcDay(utcTodayStr);
    utcTomorrowDate.setUTCDate(utcTomorrowDate.getUTCDate() + 1);
    const utcTomorrowStr = formatUtcDay(utcTomorrowDate);

    // Anchor "today" to the client's local date when within +/- 1 day of UTC
    let anchorTodayStr = utcTodayStr;
    if (referenceDateStr && /^\d{4}-\d{2}-\d{2}$/.test(referenceDateStr)) {
      const diffMs = Math.abs(parseUtcDay(referenceDateStr).getTime() - parseUtcDay(utcTodayStr).getTime());
      if (diffMs <= 86_400_000) {
        anchorTodayStr = referenceDateStr;
      }
    }

    const anchorToday = parseUtcDay(anchorTodayStr);
    const anchorYesterday = new Date(anchorToday.getTime() - 86_400_000);
    const anchorYesterdayStr = formatUtcDay(anchorYesterday);

    // 1. Calculate Current Streak
    let currentStreak = 0;
    const startDate =
      logs[utcTomorrowStr] === true && utcTomorrowStr > anchorTodayStr
        ? parseUtcDay(utcTomorrowStr)
        : logs[anchorTodayStr] === true
          ? anchorToday
          : logs[anchorYesterdayStr] === true
            ? anchorYesterday
            : null;

    if (startDate) {
      const walkDate = new Date(startDate.getTime());
      while (logs[formatUtcDay(walkDate)] === true) {
        currentStreak++;
        walkDate.setUTCDate(walkDate.getUTCDate() - 1);
      }
    }

    // 2. Calculate Longest Streak (Historical Max)
    const sortedAsc = [...completedDates].sort((a, b) => a.localeCompare(b));
    let longestStreak = 0;
    let tempStreak = 0;
    let prevDate: Date | null = null;

    for (const dateStr of sortedAsc) {
      const currentDate = parseUtcDay(dateStr);
      if (prevDate === null) {
        tempStreak = 1;
      } else {
        const diffDays = Math.round((currentDate.getTime() - prevDate.getTime()) / 86_400_000);
        if (diffDays === 1) {
          tempStreak++;
        } else if (diffDays > 1) {
          longestStreak = Math.max(longestStreak, tempStreak);
          tempStreak = 1;
        }
      }
      prevDate = currentDate;
    }
    longestStreak = Math.max(longestStreak, tempStreak, currentStreak);

    return { currentStreak, longestStreak };
  }
}
