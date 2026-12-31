import { Injectable, OnModuleInit, OnModuleDestroy, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { PrismaService } from '../prisma/prisma.service';

export type CacheProvider = 'upstash-rest' | 'ioredis' | 'postgres-fallback' | 'memory-fallback';

const MAX_LOCAL_CACHE_ENTRIES = 500;
const UPSTASH_TIMEOUT_MS = 1800;

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client?: Redis;
  private upstashUrl?: string;
  private upstashToken?: string;
  private isFallbackMode = false;
  private ioredisReady = false;
  private localCache = new Map<string, { value: string; expiresAt: number }>();

  public hits = 0;
  public misses = 0;
  public errors = 0;

  constructor(
    private config: ConfigService,
    @Optional() private prisma?: PrismaService,
  ) {}

  getProvider(): CacheProvider {
    if (this.upstashUrl && this.upstashToken) return 'upstash-rest';
    if (this.client && this.ioredisReady && !this.isFallbackMode) return 'ioredis';
    if (this.prisma && !this.prisma.isFallbackMode) return 'postgres-fallback';
    return 'memory-fallback';
  }

  /** True when a dedicated external Redis (Upstash REST or ioredis) is actively enabled. */
  isExternalRedisActive(): boolean {
    const p = this.getProvider();
    return p === 'upstash-rest' || p === 'ioredis';
  }

  onModuleInit() {
    const upstashRestUrl = this.config.get<string>('UPSTASH_REDIS_REST_URL')?.trim();
    const upstashRestToken =
      this.config.get<string>('UPSTASH_REDIS_REST_TOKEN')?.trim() ||
      this.config.get<string>('REDIS_TOKEN')?.trim();
    const redisUrl = this.config.get<string>('REDIS_URL')?.trim();

    // 1. Preferred on Vercel Serverless: Upstash Redis REST (HTTPS, zero TCP socket leaks)
    if (upstashRestUrl && upstashRestToken && /^https:\/\//i.test(upstashRestUrl)) {
      this.upstashUrl = upstashRestUrl.replace(/\/+$/, '');
      this.upstashToken = upstashRestToken;
      this.isFallbackMode = false;
      this.logger.log('Configured Upstash Redis REST cache layer.');
      return;
    }

    if (redisUrl && /^https:\/\//i.test(redisUrl) && upstashRestToken) {
      this.upstashUrl = redisUrl.replace(/\/+$/, '');
      this.upstashToken = upstashRestToken;
      this.isFallbackMode = false;
      this.logger.log('Configured Upstash Redis REST cache layer via REDIS_URL.');
      return;
    }

    // 2. Fallback to standard TCP Redis (localhost / Railway / Render)
    if (!redisUrl || (process.env.VERCEL && redisUrl.includes('localhost'))) {
      this.logger.warn(
        'No external Redis configured (set UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN or REDIS_URL). Using bounded in-memory + PostgreSQL AppCache fallback.',
      );
      this.isFallbackMode = true;
      return;
    }

    try {
      this.client = new Redis(redisUrl, {
        maxRetriesPerRequest: 1,
        connectTimeout: 2500,
        commandTimeout: 2000,
        lazyConnect: false,
        retryStrategy(times) {
          if (times > 3) return null;
          return Math.min(times * 150, 2000);
        },
      });

      this.client.on('ready', () => {
        this.logger.log('Connected to Redis via ioredis.');
        this.ioredisReady = true;
        this.isFallbackMode = false;
      });

      this.client.on('close', () => {
        this.ioredisReady = false;
      });

      this.client.on('error', (err) => {
        this.errors++;
        this.ioredisReady = false;
        this.logger.warn(`Redis connection error: ${err.message}. Falling back gracefully.`);
        this.isFallbackMode = true;
      });
    } catch (err: any) {
      this.errors++;
      this.logger.warn(`Failed to initialize Redis client: ${err.message}. Falling back gracefully.`);
      this.isFallbackMode = true;
    }
  }

  async onModuleDestroy() {
    if (this.client) {
      try {
        this.ioredisReady = false;
        this.client.disconnect();
      } catch {
        // ignore close errors
      }
    }
  }

  private async upstashCommand<T = any>(args: Array<string | number>): Promise<T> {
    if (!this.upstashUrl || !this.upstashToken) {
      throw new Error('Upstash Redis REST not configured');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTASH_TIMEOUT_MS);
    try {
      const res = await fetch(this.upstashUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.upstashToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(args),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Upstash HTTP ${res.status}`);
      }
      const data = (await res.json()) as { result?: T; error?: string };
      if (data.error) throw new Error(data.error);
      return data.result as T;
    } finally {
      clearTimeout(timer);
    }
  }

  private setLocal(key: string, value: string, ttlSeconds?: number): void {
    if (this.localCache.size >= MAX_LOCAL_CACHE_ENTRIES && !this.localCache.has(key)) {
      const oldest = this.localCache.keys().next().value;
      if (oldest) this.localCache.delete(oldest);
    }
    const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : Infinity;
    this.localCache.set(key, { value, expiresAt });
  }

  private getLocal(key: string): string | null {
    const entry = this.localCache.get(key);
    if (!entry) return null;
    if (entry.expiresAt < Date.now()) {
      this.localCache.delete(key);
      return null;
    }
    return entry.value;
  }

  private async setFallback(key: string, value: string, ttlSeconds?: number): Promise<void> {
    // Always populate fast bounded local memory first (zero DB latency inside warm instance)
    this.setLocal(key, value, ttlSeconds ? Math.min(ttlSeconds, 60) : 60);

    // Also persist to PostgreSQL AppCache only for non-tiny shared keys when DB is live
    if (this.prisma && !this.prisma.isFallbackMode && value.length <= 250_000) {
      try {
        const expiresAt = ttlSeconds ? new Date(Date.now() + ttlSeconds * 1000) : null;
        await this.prisma.$executeRawUnsafe(
          'INSERT INTO "AppCache" ("key", "value", "expiresAt") VALUES ($1, $2, $3) ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "expiresAt" = EXCLUDED."expiresAt"',
          key,
          value,
          expiresAt,
        );
      } catch (err: any) {
        this.logger.warn(`PostgreSQL cache fallback write failed: ${err.message}`);
      }
    }
  }

  private async getFallback(key: string): Promise<string | null> {
    const localVal = this.getLocal(key);
    if (localVal !== null) return localVal;

    if (this.prisma && !this.prisma.isFallbackMode) {
      try {
        const rows = await this.prisma.$queryRawUnsafe<Array<{ value: string; expiresAt: Date | null }>>(
          'SELECT "value", "expiresAt" FROM "AppCache" WHERE "key" = $1 LIMIT 1',
          key,
        );
        const row = rows?.[0];
        if (!row) return null;
        if (row.expiresAt && new Date(row.expiresAt).getTime() < Date.now()) {
          await this.delFallback(key);
          return null;
        }
        this.setLocal(key, row.value, 20);
        return row.value;
      } catch (err: any) {
        this.logger.warn(`PostgreSQL cache fallback read failed: ${err.message}`);
      }
    }
    return null;
  }

  private async delFallback(key: string): Promise<void> {
    this.localCache.delete(key);
    if (this.prisma && !this.prisma.isFallbackMode) {
      try {
        await this.prisma.$executeRawUnsafe('DELETE FROM "AppCache" WHERE "key" = $1', key);
      } catch (err: any) {
        this.logger.warn(`PostgreSQL cache fallback delete failed: ${err.message}`);
      }
    }
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (this.upstashUrl && this.upstashToken) {
      try {
        if (ttlSeconds) {
          await this.upstashCommand(['SET', key, value, 'EX', Math.max(1, Math.round(ttlSeconds))]);
        } else {
          await this.upstashCommand(['SET', key, value]);
        }
        this.setLocal(key, value, ttlSeconds ? Math.min(ttlSeconds, 15) : 15);
        return;
      } catch (err: any) {
        this.errors++;
        this.logger.warn(`Upstash SET failed (${key}): ${err.message}`);
      }
    }

    if (this.client && this.ioredisReady && !this.isFallbackMode) {
      try {
        if (ttlSeconds) {
          await this.client.set(key, value, 'EX', Math.max(1, Math.round(ttlSeconds)));
        } else {
          await this.client.set(key, value);
        }
        this.setLocal(key, value, ttlSeconds ? Math.min(ttlSeconds, 15) : 15);
        return;
      } catch (err: any) {
        this.errors++;
        this.logger.warn(`ioredis SET failed (${key}): ${err.message}`);
      }
    }

    await this.setFallback(key, value, ttlSeconds);
  }

  async get(key: string): Promise<string | null> {
    if (this.upstashUrl && this.upstashToken) {
      try {
        const res = await this.upstashCommand<string | null>(['GET', key]);
        if (res !== null && res !== undefined) {
          this.hits++;
          return res;
        }
        this.misses++;
        return null;
      } catch (err: any) {
        this.errors++;
        this.logger.warn(`Upstash GET failed (${key}): ${err.message}`);
      }
    }

    if (this.client && this.ioredisReady && !this.isFallbackMode) {
      try {
        const res = await this.client.get(key);
        if (res !== null && res !== undefined) {
          this.hits++;
          return res;
        }
        this.misses++;
        return null;
      } catch (err: any) {
        this.errors++;
        this.logger.warn(`ioredis GET failed (${key}): ${err.message}`);
      }
    }

    const val = await this.getFallback(key);
    if (val !== null) this.hits++;
    else this.misses++;
    return val;
  }

  async mget(keys: string[]): Promise<Array<string | null>> {
    if (keys.length === 0) return [];
    if (this.upstashUrl && this.upstashToken) {
      try {
        const res = await this.upstashCommand<Array<string | null>>(['MGET', ...keys]);
        return Array.isArray(res) ? res : keys.map(() => null);
      } catch (err: any) {
        this.errors++;
        this.logger.warn(`Upstash MGET failed: ${err.message}`);
      }
    }
    if (this.client && this.ioredisReady && !this.isFallbackMode) {
      try {
        return await this.client.mget(...keys);
      } catch (err: any) {
        this.errors++;
        this.logger.warn(`ioredis MGET failed: ${err.message}`);
      }
    }
    return Promise.all(keys.map((k) => this.getFallback(k)));
  }

  async del(key: string): Promise<void> {
    this.localCache.delete(key);
    if (this.upstashUrl && this.upstashToken) {
      try {
        await this.upstashCommand(['DEL', key]);
        return;
      } catch (err: any) {
        this.errors++;
        this.logger.warn(`Upstash DEL failed (${key}): ${err.message}`);
      }
    }
    if (this.client && this.ioredisReady && !this.isFallbackMode) {
      try {
        await this.client.del(key);
        return;
      } catch (err: any) {
        this.errors++;
        this.logger.warn(`ioredis DEL failed (${key}): ${err.message}`);
      }
    }
    await this.delFallback(key);
  }

  async delMany(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    keys.forEach((k) => this.localCache.delete(k));
    if (this.upstashUrl && this.upstashToken) {
      try {
        await this.upstashCommand(['DEL', ...keys]);
        return;
      } catch (err: any) {
        this.errors++;
        this.logger.warn(`Upstash DEL(many) failed: ${err.message}`);
      }
    }
    if (this.client && this.ioredisReady && !this.isFallbackMode) {
      try {
        await this.client.del(...keys);
        return;
      } catch (err: any) {
        this.errors++;
        this.logger.warn(`ioredis DEL(many) failed: ${err.message}`);
      }
    }
    await Promise.all(keys.map((k) => this.delFallback(k)));
  }

  async delByPrefix(prefix: string): Promise<void> {
    for (const k of Array.from(this.localCache.keys())) {
      if (k.startsWith(prefix)) this.localCache.delete(k);
    }
    if (this.upstashUrl && this.upstashToken) {
      try {
        const keys = await this.upstashCommand<string[]>(['KEYS', `${prefix}*`]);
        if (Array.isArray(keys) && keys.length > 0) {
          await this.upstashCommand(['DEL', ...keys.slice(0, 100)]);
        }
        return;
      } catch (err: any) {
        this.errors++;
        this.logger.warn(`Upstash prefix invalidate failed (${prefix}): ${err.message}`);
      }
    }
    if (this.client && this.ioredisReady && !this.isFallbackMode) {
      try {
        const keys = await this.client.keys(`${prefix}*`);
        if (keys.length > 0) await this.client.del(...keys.slice(0, 100));
        return;
      } catch (err: any) {
        this.errors++;
        this.logger.warn(`ioredis prefix invalidate failed (${prefix}): ${err.message}`);
      }
    }
    if (this.prisma && !this.prisma.isFallbackMode) {
      try {
        await this.prisma.$executeRawUnsafe(
          'DELETE FROM "AppCache" WHERE "key" LIKE $1',
          `${prefix}%`,
        );
      } catch (err: any) {
        this.logger.warn(`PostgreSQL prefix invalidate failed (${prefix}): ${err.message}`);
      }
    }
  }

  getStats() {
    const total = this.hits + this.misses;
    return {
      provider: this.getProvider(),
      externalRedis: this.isExternalRedisActive(),
      hits: this.hits,
      misses: this.misses,
      errors: this.errors,
      hitRatePct: total > 0 ? Math.round((this.hits / total) * 100) : 0,
      localEntries: this.localCache.size,
    };
  }
}
