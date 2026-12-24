import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { checkDatabase, createPool } from './db/pool.js';
import { createLogger } from './logger.js';
import { createAuthService } from './services/auth.service.js';
import { createCommentsService } from './services/comments.service.js';
import { createMembersService } from './services/members.service.js';
import { createTicketsService } from './services/tickets.service.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.LOG_LEVEL);
  const pool = createPool(config.DATABASE_URL);
  const authService = createAuthService(pool, config.SESSION_TTL_HOURS);
  const membersService = createMembersService(pool);
  const ticketsService = createTicketsService(pool, config.SLA_MINUTES);
  const commentsService = createCommentsService(pool);

  const app = createApp({
    logger,
    checkHealth: () => checkDatabase(pool),
    corsOrigin: config.CORS_ORIGIN,
    auth: {
      authService,
      cookieSecure: config.COOKIE_SECURE,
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

    server.close(async (closeErr) => {
      if (closeErr) {
        logger.error({ err: closeErr }, 'error closing http server');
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
