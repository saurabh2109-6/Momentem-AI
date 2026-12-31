import { ConfigService } from '@nestjs/config';
import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { CACHE_KEYS, CacheService } from './cache.service';
import { StorageService } from '../storage/storage.service';

const emptyConfig = { get: () => undefined } as unknown as ConfigService;

describe('CacheService + RedisService fallback + StorageService', () => {
  it('falls back cleanly to in-memory cache when external Redis is unset', async () => {
    const redis = new RedisService(emptyConfig);
    redis.onModuleInit();
    const cache = new CacheService(redis);

    expect(redis.getProvider()).toBe('memory-fallback');
    expect(cache.isExternalRedisActive()).toBe(false);

    await cache.setCache(CACHE_KEYS.userProfile('u1'), { name: 'Tester' }, 30);
    expect(await cache.getCache<{ name: string }>(CACHE_KEYS.userProfile('u1'))).toEqual({
      name: 'Tester',
    });

    await cache.deleteCache(CACHE_KEYS.userProfile('u1'));
    expect(await cache.getCache(CACHE_KEYS.userProfile('u1'))).toBeNull();
  });

  it('deduplicates concurrent cache misses to prevent stampedes', async () => {
    const redis = new RedisService(emptyConfig);
    redis.onModuleInit();
    const cache = new CacheService(redis);

    let loadCount = 0;
    const loader = async () => {
      loadCount += 1;
      await new Promise((r) => setTimeout(r, 25));
      return { score: 99 };
    };

    const [a, b, c] = await Promise.all([
      cache.getOrSetCache(CACHE_KEYS.leaderboard('global'), 30, loader),
      cache.getOrSetCache(CACHE_KEYS.leaderboard('global'), 30, loader),
      cache.getOrSetCache(CACHE_KEYS.leaderboard('global'), 30, loader),
    ]);

    expect(loadCount).toBe(1);
    expect(a).toEqual({ score: 99 });
    expect(b).toEqual({ score: 99 });
    expect(c).toEqual({ score: 99 });
    expect(cache.getStats().hits).toBe(0);

    // Subsequent hit comes straight from cache
    const d = await cache.getOrSetCache(CACHE_KEYS.leaderboard('global'), 30, loader);
    expect(d).toEqual({ score: 99 });
    expect(loadCount).toBe(1);
    expect(cache.getStats().hits).toBe(1);
  });

  it('handles StorageService gracefully when R2 env vars are absent and guards ownership', async () => {
    const storage = new StorageService(emptyConfig);

    expect(storage.isConfigured()).toBe(false);
    expect(storage.getStatus().provider).toBe('inline-postgres-fallback');
    await expect(
      storage.uploadImageDataUrl('u1', 'data:image/png;base64,iVBORw0KGgo=', 'avatars'),
    ).rejects.toThrow(ServiceUnavailableException);

    // Configured instance blocks deleting another user's object or path traversal
    const configured = new StorageService(
      new ConfigService({
        STORAGE_ENDPOINT: 'https://example.r2.cloudflarestorage.com',
        STORAGE_ACCESS_KEY: 'test-key',
        STORAGE_SECRET_KEY: 'test-secret',
        STORAGE_BUCKET: 'momentum-media',
      }),
    );
    expect(configured.isConfigured()).toBe(true);
    await expect(configured.deleteObject('u1', 'avatars/u2/file.jpg')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(configured.deleteObject('u1', 'avatars/u1/../u2/file.jpg')).rejects.toThrow(
      ForbiddenException,
    );
  });
});
