import { loadConfig } from './config.js';
import { checkDatabase, createPool } from './db/pool.js';
import { createLogger } from './logger.js';
import { flagOverdueTickets } from './services/sla.service.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.LOG_LEVEL);
  const pool = createPool(config.DATABASE_URL);

  await checkDatabase(pool);
  logger.info(
    { slaMinutes: config.SLA_MINUTES, pollSeconds: config.SLA_POLL_SECONDS },
    'sla worker started',
  );

  let shuttingDown = false;
  let inFlight: Promise<void> | null = null;

  const runTick = async (): Promise<void> => {
    if (shuttingDown || inFlight !== null) {
      return;
    }

    inFlight = (async () => {
      try {
        const flagged = await flagOverdueTickets(pool);
        if (flagged.length > 0) {
          logger.info(
            { count: flagged.length, ticketIds: flagged.map((t) => t.id) },
            'flagged overdue tickets',
          );
        }
      } catch (err) {
        logger.error({ err }, 'sla worker tick failed');
      } finally {
        inFlight = null;
      }
    })();

    await inFlight;
  };

  void runTick();

  const timer = setInterval(() => {
    void runTick();
  }, config.SLA_POLL_SECONDS * 1000);

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info({ signal }, 'shutting down worker');
    clearInterval(timer);

    if (inFlight !== null) {
      await inFlight;
    }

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
