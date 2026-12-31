import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';

/**
 * Canonical cache key conventions for Momentum.
 * Every user-specific key MUST include userId to prevent cross-account leakage.
 */
export const CACHE_KEYS = {
  userProfile: (userId: string) => `user:profile:${userId}`,
  userPresence: (userId: string) => `user:presence:${userId}`,
  dashboardStats: (userId: string) => `dashboard:stats:${userId}`,
  dashboardAnalytics: (userId: string) => `dashboard:analytics:${userId}`,
  friendsList: (userId: string) => `friends:list:${userId}`,
  leaderboard: (scope: 'global' | 'friends' | 'weekly' | 'monthly', userId?: string) =>
    scope === 'friends' && userId ? `leaderboard:friends:${userId}` : `leaderboard:${scope}`,
} as const;

export const CACHE_TTL = {
  profileSec: 60,
  presenceSec: 75,
  dashboardSec: 20,
  analyticsSec: 30,
  friendsListSec: 20,
  leaderboardGlobalSec: 45,
  leaderboardFriendsSec: 20,
} as const;

/**
 * Centralized caching service built over RedisService (Upstash REST / ioredis /
 * bounded memory + PostgreSQL fallback). Includes in-flight promise deduplication
 * to prevent cache stampedes on hot keys.
 */
@Injectable()
export class CacheService {
  private readonly inFlight = new Map<string, Promise<any>>();

  constructor(private readonly redis: RedisService) {}

  isExternalRedisActive(): boolean {
    return this.redis.isExternalRedisActive();
  }

  getStats() {
    return this.redis.getStats();
  }

  // Backward-compatible string helpers
  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    await this.redis.set(key, value, ttlSeconds);
  }

  async get(key: string): Promise<string | null> {
    return this.redis.get(key);
  }

  async del(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async mget(keys: string[]): Promise<Array<string | null>> {
    return this.redis.mget(keys);
  }

  // Typed JSON cache API
  async getCache<T>(key: string): Promise<T | null> {
    const raw = await this.redis.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setCache<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    try {
      await this.redis.set(key, JSON.stringify(value), ttlSeconds);
    } catch {
      // Never block request path on non-critical cache write failure
    }
  }

  async deleteCache(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async invalidateCache(keys: string[]): Promise<void> {
    await this.redis.delMany(keys.filter(Boolean));
  }

  async invalidatePrefix(prefix: string): Promise<void> {
    await this.redis.delByPrefix(prefix);
  }

  /**
   * Stampede-safe read-through cache: concurrent misses for the same key share
   * a single loader execution instead of hammering PostgreSQL.
   */
  async getOrSetCache<T>(
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
  ): Promise<T> {
    const cached = await this.getCache<T>(key);
    if (cached !== null) return cached;

    const existing = this.inFlight.get(key);
    if (existing) return existing as Promise<T>;

    const promise = loader()
      .then(async (value) => {
        if (value !== undefined && value !== null) {
          await this.setCache(key, value, ttlSeconds);
        }
        return value;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    return promise;
  }
}
