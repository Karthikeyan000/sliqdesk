import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { loadConfig } from '../config.js';
import { createLogger } from '../logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MIGRATIONS_DIR = path.resolve(__dirname, '../../../db/migrations');

export async function runMigrations(
  pool: pg.Pool,
  migrationsDir: string,
  log: (msg: string, meta?: Record<string, unknown>) => void,
): Promise<string[]> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const entries = await readdir(migrationsDir);
  const files = entries.filter((name) => name.endsWith('.sql')).sort();
  const appliedResult = await pool.query<{ filename: string }>(
    'SELECT filename FROM schema_migrations',
  );
  const applied = new Set(appliedResult.rows.map((row) => row.filename));

  const newlyApplied: string[] = [];

  for (const filename of files) {
    if (applied.has(filename)) {
      continue;
    }

    const sql = await readFile(path.join(migrationsDir, filename), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
      await client.query('COMMIT');
      newlyApplied.push(filename);
      log('applied migration', { filename });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  return newlyApplied;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.LOG_LEVEL);
  const migrationsDir = config.MIGRATIONS_DIR ?? DEFAULT_MIGRATIONS_DIR;
  const pool = new pg.Pool({ connectionString: config.DATABASE_URL });

  try {
    const applied = await runMigrations(pool, migrationsDir, (msg, meta) => {
      logger.info(meta ?? {}, msg);
    });
    logger.info({ count: applied.length }, 'migrations complete');
  } finally {
    await pool.end();
  }
}

const isEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err: unknown) => {
    console.error(JSON.stringify({ level: 'fatal', msg: 'migration failed', err: String(err) }));
    process.exit(1);
  });
}
