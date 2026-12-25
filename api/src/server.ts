import { createApp } from './app.js';
import { connectRedisCache } from './cache/redis.js';
import { loadConfig } from './config.js';
import { checkDatabase, createPool } from './db/pool.js';
import { createPgEventListener } from './events/pg.listener.js';
import { SseHub } from './events/sse.hub.js';
import { createLogger } from './logger.js';
import { createPoolDashboardLoader } from './routes/dashboard.routes.js';
import { createPoolSettingsHandlers } from './routes/settings.routes.js';
import { createPoolUploadHandlers } from './routes/uploads.routes.js';
import { createAuthService } from './services/auth.service.js';
import { createCommentsService } from './services/comments.service.js';
import { createMembersService } from './services/members.service.js';
import { createTicketsService } from './services/tickets.service.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.LOG_LEVEL);
  const pool = createPool(config.DATABASE_URL);
  const cache = await connectRedisCache(config.REDIS_URL, logger);
  const sseHub = new SseHub();
  const eventListener = createPgEventListener(config.DATABASE_URL, sseHub, logger);
  await eventListener.start();

  const authService = createAuthService(pool, config.SESSION_TTL_HOURS);
  const membersService = createMembersService(pool);
  const ticketsService = createTicketsService(pool, config.SLA_MINUTES);
  const commentsService = createCommentsService(pool);
  const settingsHandlers = createPoolSettingsHandlers(pool, config.SLA_MINUTES);
  const uploadHandlers = createPoolUploadHandlers(pool);

  const app = createApp({
    logger,
    checkHealth: () => checkDatabase(pool),
    corsOrigin: config.CORS_ORIGIN,
    auth: {
      authService,
      cookieSecure: config.COOKIE_SECURE,
      cache,
    },
    members: {
      authService,
      membersService,
    },
    tickets: {
      authService,
      ticketsService,
      commentsService,
    },
    events: {
      authService,
      sseHub,
    },
    dashboard: {
      authService,
      loadDashboard: createPoolDashboardLoader(pool),
    },
    settings: {
      authService,
      cache,
      ...settingsHandlers,
    },
    lookups: {
      authService,
      pool,
      cache,
    },
    uploads: {
      authService,
      ...uploadHandlers,
    },
  });

  const server = app.listen(config.PORT, () => {
    logger.info({ port: config.PORT, env: config.NODE_ENV }, 'api server started');
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info({ signal }, 'shutting down api server');

    const forceTimer = setTimeout(() => {
      logger.error('forced shutdown after timeout');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    sseHub.closeAll();
    server.close(async (closeErr) => {
      if (closeErr) {
        logger.error({ err: closeErr }, 'error closing http server');
      }
      try {
        await eventListener.stop();
      } catch (listenerErr) {
        logger.error({ err: listenerErr }, 'error stopping pg event listener');
      }
      try {
        await cache.close();
      } catch (cacheErr) {
        logger.error({ err: cacheErr }, 'error closing redis cache');
      }
      try {
        await pool.end();
      } catch (poolErr) {
        logger.error({ err: poolErr }, 'error closing database pool');
      }
      process.exit(closeErr ? 1 : 0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err: unknown) => {
  console.error(JSON.stringify({ level: 'fatal', msg: 'api startup failed', err: String(err) }));
  process.exit(1);
});
