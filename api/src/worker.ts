import { loadConfig } from './config.js';
import { checkDatabase, createPool } from './db/pool.js';
import { createLogger } from './logger.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.LOG_LEVEL);
  const pool = createPool(config.DATABASE_URL);

  await checkDatabase(pool);
  logger.info(
    { slaMinutes: config.SLA_MINUTES, pollSeconds: config.SLA_POLL_SECONDS },
    'sla worker started (polling loop will be added in Phase 6)',
  );

  // Keep the process alive until Phase 6 adds the SLA polling interval.
  const keepAlive = setInterval(() => {
    // No-op heartbeat timer so Node does not exit immediately.
  }, 60_000);

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info({ signal }, 'shutting down worker');
    clearInterval(keepAlive);
    try {
      await pool.end();
      process.exit(0);
    } catch (err) {
      logger.error({ err }, 'error closing worker database pool');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

main().catch((err: unknown) => {
  console.error(JSON.stringify({ level: 'fatal', msg: 'worker startup failed', err: String(err) }));
  process.exit(1);
});
