import { describe, expect, it, vi } from 'vitest';
import {
  createNoopCache,
  lookupsCacheKey,
  slaSettingsCacheKey,
  wrapRedisClient,
  type RedisClientLike,
} from './redis.js';

function createMockLogger() {
  return { warn: vi.fn() };
}

describe('redis cache helpers', () => {
  it('builds org-scoped cache keys', () => {
    expect(lookupsCacheKey('org-1')).toBe('org:org-1:lookups');
    expect(slaSettingsCacheKey('org-2')).toBe('org:org-2:sla');
  });

  it('returns null/no-op when disabled', async () => {
    const cache = createNoopCache();
    await cache.setJson('k', { a: 1 });
    expect(await cache.getJson('k')).toBeNull();
    expect(await cache.incrementWithTtl('rl:ip', 60)).toBeNull();
    await cache.del('k');
    await cache.close();
  });

  it('caches JSON values and invalidates cleanly', async () => {
    const store = new Map<string, string>();
    const client: RedisClientLike = {
      isReady: true,
      async get(key) {
        return store.get(key) ?? null;
      },
      async set(key, value) {
        store.set(key, value);
        return 'OK';
      },
      async del(key) {
        store.delete(key);
        return 1;
      },
      async incr(key) {
        const next = Number(store.get(key) ?? '0') + 1;
        store.set(key, String(next));
        return next;
      },
      async expire() {
        return 1;
      },
      async ttl() {
        return 45;
      },
      async quit() {
        return 'OK';
      },
    };
    const logger = createMockLogger();
    const cache = wrapRedisClient(client, logger);

    expect(await cache.getJson('org:1:lookups')).toBeNull();
    await cache.setJson('org:1:lookups', { statuses: ['open'] }, 60);
    expect(await cache.getJson<{ statuses: string[] }>('org:1:lookups')).toEqual({
      statuses: ['open'],
    });
    await cache.del('org:1:lookups');
    expect(await cache.getJson('org:1:lookups')).toBeNull();

    expect(await cache.incrementWithTtl('rl:1', 60)).toEqual({ count: 1, ttlSeconds: 60 });
    expect(await cache.incrementWithTtl('rl:1', 60)).toEqual({ count: 2, ttlSeconds: 45 });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('falls back to null and logs warning when Redis throws', async () => {
    const client: RedisClientLike = {
      isReady: true,
      async get() {
        throw new Error('connection lost');
      },
      async set() {
        throw new Error('connection lost');
      },
      async del() {
        throw new Error('connection lost');
      },
      async incr() {
        throw new Error('connection lost');
      },
      async expire() {
        throw new Error('connection lost');
      },
      async ttl() {
        throw new Error('connection lost');
      },
      async quit() {
        return 'OK';
      },
    };
    const logger = createMockLogger();
    const cache = wrapRedisClient(client, logger);

    expect(await cache.getJson('org:1:sla')).toBeNull();
    await cache.setJson('org:1:sla', { ok: true });
    await cache.del('org:1:sla');
    expect(await cache.incrementWithTtl('rl:1', 60)).toBeNull();
    expect(logger.warn).toHaveBeenCalledTimes(4);
  });
});
