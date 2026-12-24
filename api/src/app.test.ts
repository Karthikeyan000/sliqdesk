import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createLogger } from './logger.js';

const silentLogger = createLogger('silent');
const CORS_ORIGIN = 'http://localhost:8080';

describe('loadConfig', () => {
  it('parses valid configuration with defaults', () => {
    const config = loadConfig({
      DATABASE_URL: 'postgres://user:pass@localhost:5432/sliqdesk',
    });
    expect(config.PORT).toBe(3000);
    expect(config.COOKIE_SECURE).toBe(false);
    expect(config.SLA_MINUTES).toBe(2);
    expect(config.SLA_POLL_SECONDS).toBe(10);
  });

  it('rejects missing or invalid DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(/Invalid environment configuration/);
    expect(() => loadConfig({ DATABASE_URL: 'not-a-url' })).toThrow(
      /Invalid environment configuration/,
    );
  });
});

describe('API shell', () => {
  it('returns 200 on GET /api/health when database is reachable', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
    });

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'ok' });
  });

  it('returns 503 with standard error shape when database check fails', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => {
        throw new Error('connection refused');
      },
      corsOrigin: CORS_ORIGIN,
    });

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Database is unavailable',
        details: null,
      },
    });
  });

  it('returns 404 with standard error shape for unknown routes', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
    });

    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
        details: null,
      },
    });
  });
});
