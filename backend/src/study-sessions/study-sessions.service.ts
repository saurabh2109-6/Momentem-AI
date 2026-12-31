import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CACHE_KEYS, CacheService } from '../cache/cache.service';

export type StudySessionType = 'POMODORO' | 'STOPWATCH' | 'COUNTDOWN';
export type StudySessionStatus = 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';

export interface StartStudySessionInput {
  title?: string;
  subject?: string;
  topic?: string;
  sessionType?: StudySessionType;
  targetDurationSec?: number;
  breakDurationSec?: number;
}

@Injectable()
export class StudySessionsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly cache?: CacheService,
  ) {}

  private formatRow(r: any) {
    const nowMs = Date.now();
    const baseFocused = Number(r.focusedDurationSec || 0);
    const liveDelta =
      r.status === 'RUNNING' && r.lastResumedAt
        ? Math.max(0, Math.floor((nowMs - new Date(r.lastResumedAt).getTime()) / 1000))
        : 0;
    return {
      id: r.id,
      userId: r.userId,
      title: r.title || 'Study Session',
      subject: r.subject || 'General',
      topic: r.topic || null,
      sessionType: (r.sessionType || 'POMODORO') as StudySessionType,
      targetDurationSec: Number(r.targetDurationSec ?? 1500),
      breakDurationSec: Number(r.breakDurationSec ?? 300),
      focusedDurationSec: baseFocused,
      liveFocusedSec: baseFocused + liveDelta,
      pausedTotalSec: Number(r.pausedTotalSec ?? 0),
      status: r.status as StudySessionStatus,
      startedAt: r.startedAt instanceof Date ? r.startedAt.toISOString() : String(r.startedAt),
      lastResumedAt:
        r.lastResumedAt instanceof Date
          ? r.lastResumedAt.toISOString()
          : r.lastResumedAt || null,
      endedAt:
        r.endedAt instanceof Date ? r.endedAt.toISOString() : r.endedAt || null,
    };
  }

  private invalidateUserCaches(userId: string) {
    if (this.cache) {
      void this.cache.invalidateCache([
        CACHE_KEYS.dashboardAnalytics(userId),
        CACHE_KEYS.dashboardStats(userId),
      ]);
    }
  }

  async getActiveSession(userId: string) {
    if (this.prisma.isFallbackMode) {
      return null;
    }
    const rows = await this.prisma.$queryRawUnsafe<Array<any>>(
      'SELECT * FROM "StudySession" WHERE "userId" = $1 AND "status" IN (\'RUNNING\', \'PAUSED\') ORDER BY "startedAt" DESC LIMIT 1',
      userId,
    );
    return rows?.[0] ? this.formatRow(rows[0]) : null;
  }

  async startSession(userId: string, input: StartStudySessionInput) {
    const id = crypto.randomUUID();
    const title = (input.title || 'Study Session').trim().slice(0, 100);
    const subject = (input.subject || 'General').trim().slice(0, 80);
    const topic = input.topic ? input.topic.trim().slice(0, 120) : null;
    const sessionType: StudySessionType =
      input.sessionType === 'STOPWATCH' || input.sessionType === 'COUNTDOWN'
        ? input.sessionType
        : 'POMODORO';
    const targetDurationSec = Math.max(60, Math.min(18000, Math.round(input.targetDurationSec ?? 1500)));
    const breakDurationSec = Math.max(0, Math.min(3600, Math.round(input.breakDurationSec ?? 300)));

    if (this.prisma.isFallbackMode) {
      const now = new Date().toISOString();
      return {
        id,
        userId,
        title,
        subject,
        topic,
        sessionType,
        targetDurationSec,
        breakDurationSec,
        focusedDurationSec: 0,
        liveFocusedSec: 0,
        pausedTotalSec: 0,
        status: 'RUNNING' as StudySessionStatus,
        startedAt: now,
        lastResumedAt: now,
        endedAt: null,
      };
    }

    // Complete/cancel any duplicate active session for this user so timer never double-counts
    await this.prisma.$executeRawUnsafe(
      `UPDATE "StudySession"
       SET "status" = 'CANCELLED', "endedAt" = NOW(), "lastResumedAt" = NULL
       WHERE "userId" = $1 AND "status" IN ('RUNNING', 'PAUSED')`,
      userId,
    );

    const rows = await this.prisma.$queryRawUnsafe<Array<any>>(
      `INSERT INTO "StudySession"
        ("id", "userId", "title", "subject", "topic", "sessionType", "targetDurationSec", "breakDurationSec", "focusedDurationSec", "pausedTotalSec", "status", "startedAt", "lastResumedAt", "createdAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,0,0,'RUNNING',NOW(),NOW(),NOW())
       RETURNING *`,
      id,
      userId,
      title,
      subject,
      topic,
      sessionType,
      targetDurationSec,
      breakDurationSec,
    );
    return this.formatRow(rows[0]);
  }

  async pauseSession(userId: string, id: string) {
    if (this.prisma.isFallbackMode) throw new NotFoundException('Session not found');
    const rows = await this.prisma.$queryRawUnsafe<Array<any>>(
      'SELECT * FROM "StudySession" WHERE "id" = $1 AND "userId" = $2 LIMIT 1',
      id,
      userId,
    );
    const s = rows?.[0];
    if (!s) throw new NotFoundException('Study session not found');
    if (s.status !== 'RUNNING') return this.formatRow(s);

    const deltaSec = s.lastResumedAt
      ? Math.max(0, Math.floor((Date.now() - new Date(s.lastResumedAt).getTime()) / 1000))
      : 0;
    const newFocused = Number(s.focusedDurationSec || 0) + Math.min(deltaSec, 8 * 3600);

    const updated = await this.prisma.$queryRawUnsafe<Array<any>>(
      `UPDATE "StudySession"
       SET "focusedDurationSec" = $1, "status" = 'PAUSED', "lastResumedAt" = NULL
       WHERE "id" = $2 AND "userId" = $3
       RETURNING *`,
      newFocused,
      id,
      userId,
    );
    this.invalidateUserCaches(userId);
    return this.formatRow(updated[0]);
  }

  async resumeSession(userId: string, id: string) {
    if (this.prisma.isFallbackMode) throw new NotFoundException('Session not found');
    const updated = await this.prisma.$queryRawUnsafe<Array<any>>(
      `UPDATE "StudySession"
       SET "status" = 'RUNNING', "lastResumedAt" = NOW()
       WHERE "id" = $1 AND "userId" = $2 AND "status" = 'PAUSED'
       RETURNING *`,
      id,
      userId,
    );
    if (!updated?.[0]) {
      const existing = await this.prisma.$queryRawUnsafe<Array<any>>(
        'SELECT * FROM "StudySession" WHERE "id" = $1 AND "userId" = $2 LIMIT 1',
        id,
        userId,
      );
      if (!existing?.[0]) throw new NotFoundException('Study session not found');
      return this.formatRow(existing[0]);
    }
    return this.formatRow(updated[0]);
  }

  async completeSession(userId: string, id: string) {
    if (this.prisma.isFallbackMode) throw new NotFoundException('Session not found');
    const rows = await this.prisma.$queryRawUnsafe<Array<any>>(
      'SELECT * FROM "StudySession" WHERE "id" = $1 AND "userId" = $2 LIMIT 1',
      id,
      userId,
    );
    const s = rows?.[0];
    if (!s) throw new NotFoundException('Study session not found');

    const deltaSec =
      s.status === 'RUNNING' && s.lastResumedAt
        ? Math.max(0, Math.floor((Date.now() - new Date(s.lastResumedAt).getTime()) / 1000))
        : 0;
    const totalFocused = Number(s.focusedDurationSec || 0) + Math.min(deltaSec, 8 * 3600);

    const updated = await this.prisma.$queryRawUnsafe<Array<any>>(
      `UPDATE "StudySession"
       SET "focusedDurationSec" = $1, "status" = 'COMPLETED', "lastResumedAt" = NULL, "endedAt" = NOW()
       WHERE "id" = $2 AND "userId" = $3
       RETURNING *`,
      totalFocused,
      id,
      userId,
    );
    this.invalidateUserCaches(userId);
    return this.formatRow(updated[0]);
  }

  async cancelSession(userId: string, id: string) {
    if (this.prisma.isFallbackMode) return { cancelled: true };
    await this.prisma.$executeRawUnsafe(
      `UPDATE "StudySession"
       SET "status" = 'CANCELLED', "lastResumedAt" = NULL, "endedAt" = NOW()
       WHERE "id" = $1 AND "userId" = $2`,
      id,
      userId,
    );
    this.invalidateUserCaches(userId);
    return { cancelled: true };
  }

  async getStudyAnalytics(userId: string) {
    if (this.prisma.isFallbackMode) {
      return {
        todaySec: 0,
        weekSec: 0,
        monthSec: 0,
        totalSec: 0,
        sessionCount: 0,
        averageDailySec: 0,
        streakDays: 0,
        peakHourLabel: null,
        bySubject: [],
        dailySeries: [],
        recentSessions: [],
      };
    }

    const rows = await this.prisma.$queryRawUnsafe<Array<any>>(
      `SELECT "id", "title", "subject", "topic", "sessionType", "targetDurationSec", "focusedDurationSec", "status", "startedAt", "lastResumedAt", "endedAt"
       FROM "StudySession"
       WHERE "userId" = $1 AND "status" IN ('COMPLETED', 'PAUSED', 'RUNNING')
       ORDER BY "startedAt" DESC
       LIMIT 300`,
      userId,
    );

    const now = new Date();
    const todayKey = now.toISOString().slice(0, 10);
    const weekStartMs = now.getTime() - 6 * 86400_000;
    const monthStartMs = now.getTime() - 29 * 86400_000;

    let todaySec = 0;
    let weekSec = 0;
    let monthSec = 0;
    let totalSec = 0;
    const subjectTotals = new Map<string, number>();
    const dayTotals = new Map<string, number>();
    const hourBuckets = new Array<number>(24).fill(0);

    for (const r of rows) {
      const f = this.formatRow(r);
      const dur = f.liveFocusedSec;
      if (dur <= 0) continue;

      const startDate = new Date(f.startedAt);
      const startMs = startDate.getTime();
      const dayKey = startDate.toISOString().slice(0, 10);

      totalSec += dur;
      if (dayKey === todayKey) todaySec += dur;
      if (startMs >= weekStartMs) weekSec += dur;
      if (startMs >= monthStartMs) monthSec += dur;

      subjectTotals.set(f.subject, (subjectTotals.get(f.subject) || 0) + dur);
      dayTotals.set(dayKey, (dayTotals.get(dayKey) || 0) + dur);
      hourBuckets[startDate.getHours()] += dur;
    }

    // 7-day graph series
    const dailySeries: Array<{ date: string; label: string; focusedSec: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400_000);
      const key = d.toISOString().slice(0, 10);
      dailySeries.push({
        date: key,
        label: d.toLocaleDateString('en-US', { weekday: 'short' }),
        focusedSec: dayTotals.get(key) || 0,
      });
    }

    // Compute streak (consecutive UTC days with > 60s focused study)
    let streakDays = 0;
    for (let i = 0; i < 60; i++) {
      const d = new Date(now.getTime() - i * 86400_000);
      const key = d.toISOString().slice(0, 10);
      const val = dayTotals.get(key) || 0;
      if (val >= 60) streakDays++;
      else if (i === 0) continue;
      else break;
    }

    let bestHour = -1;
    let bestHourSec = 0;
    hourBuckets.forEach((sec, hr) => {
      if (sec > bestHourSec) {
        bestHourSec = sec;
        bestHour = hr;
      }
    });
    const peakHourLabel =
      bestHour >= 0 && bestHourSec > 0
        ? `${String(bestHour).padStart(2, '0')}:00 – ${String((bestHour + 1) % 24).padStart(2, '0')}:00`
        : null;

    const bySubject = Array.from(subjectTotals.entries())
      .map(([subject, seconds]) => ({ subject, seconds }))
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 6);

    const activeDaysLast30 = Array.from(dayTotals.entries()).filter(
      ([k, v]) => new Date(k).getTime() >= monthStartMs && v > 0,
    ).length;

    return {
      todaySec,
      weekSec,
      monthSec,
      totalSec,
      sessionCount: rows.filter((r) => Number(r.focusedDurationSec || 0) > 0 || r.status === 'RUNNING').length,
      averageDailySec: activeDaysLast30 > 0 ? Math.round(monthSec / activeDaysLast30) : 0,
      streakDays,
      peakHourLabel,
      bySubject,
      dailySeries,
      recentSessions: rows.slice(0, 8).map((r) => this.formatRow(r)),
    };
  }
}
