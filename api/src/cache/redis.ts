import type pino from 'pino';
import { createClient } from 'redis';

export const DEFAULT_CACHE_TTL_SECONDS = 300;

export function lookupsCacheKey(orgId: string): string {
  return `org:${orgId}:lookups`;
}

export function slaSettingsCacheKey(orgId: string): string {
  return `org:${orgId}:sla`;
}

export interface CacheClient {
  getJson<T>(key: string): Promise<T | null>;
  setJson<T>(key: string, value: T, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  incrementWithTtl(
    key: string,
    windowSeconds: number,
  ): Promise<{ count: number; ttlSeconds: number } | null>;
  close(): Promise<void>;
}

export function createNoopCache(): CacheClient {
  return {
    async getJson() {
      return null;
    },
    async setJson() {
      // No-op when Redis is disabled.
    },
    async del() {
      // No-op when Redis is disabled.
    },
    async incrementWithTtl() {
      return null;
    },
    async close() {
      // Nothing to close.
    },
  };
}

export interface RedisClientLike {
  isReady: boolean;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, options?: { EX?: number }): Promise<unknown>;
  del(key: string): Promise<unknown>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
  ttl(key: string): Promise<number>;
  quit(): Promise<unknown>;
}

export function wrapRedisClient(
  client: RedisClientLike,
  logger: Pick<pino.Logger, 'warn'>,
): CacheClient {
  return {
    async getJson<T>(key: string): Promise<T | null> {
      if (!client.isReady) {
        return null;
      }
      try {
        const raw = await client.get(key);
        if (!raw) {
          return null;
        }
        return JSON.parse(raw) as T;
      } catch (err) {
        logger.warn({ err, key }, 'redis get failed; falling back to postgres');
        return null;
      }
    },

    async setJson<T>(key: string, value: T, ttlSeconds = DEFAULT_CACHE_TTL_SECONDS): Promise<void> {
      if (!client.isReady) {
        return;
      }
      try {
        await client.set(key, JSON.stringify(value), { EX: ttlSeconds });
      } catch (err) {
        logger.warn({ err, key }, 'redis set failed; continuing without cache');
      }
    },

    async del(key: string): Promise<void> {
      if (!client.isReady) {
        return;
      }
      try {
        await client.del(key);
      } catch (err) {
        logger.warn({ err, key }, 'redis del failed');
      }
    },

    async incrementWithTtl(
      key: string,
      windowSeconds: number,
    ): Promise<{ count: number; ttlSeconds: number } | null> {
      if (!client.isReady) {
        return null;
      }
      try {
        const count = await client.incr(key);
        if (count === 1) {
          await client.expire(key, windowSeconds);
          return { count, ttlSeconds: windowSeconds };
        }
        const ttl = await client.ttl(key);
        return { count, ttlSeconds: ttl > 0 ? ttl : windowSeconds };
      } catch (err) {
        logger.warn({ err, key }, 'redis rate-limit increment failed; falling back');
        return null;
      }
    },

    async close(): Promise<void> {
      try {
        if (client.isReady) {
          await client.quit();
        }
      } catch (err) {
        logger.warn({ err }, 'error closing redis client');
      }
    },
  };
}

export async function connectRedisCache(
  redisUrl: string | undefined,
  logger: pino.Logger,
): Promise<CacheClient> {
  if (!redisUrl) {
    logger.info('REDIS_URL not set; running without Redis cache');
    return createNoopCache();
  }

  const client = createClient({
    url: redisUrl,
    socket: {
      reconnectStrategy: (retries) => Math.min(retries * 200, 3000),
    },
  });

  client.on('error', (err) => {
    logger.warn({ err }, 'redis client error');
  });

  try {
    await client.connect();
    logger.info('redis connected');
  } catch (err) {
    logger.warn({ err }, 'failed to connect to redis at startup; falling back to postgres');
  }

  return wrapRedisClient(client as unknown as RedisClientLike, logger);
}
