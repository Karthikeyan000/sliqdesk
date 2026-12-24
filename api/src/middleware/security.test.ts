import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { createLogger } from '../logger.js';
import { createRateLimiter } from './security.js';
import express from 'express';
import { createErrorHandler } from '../errors.js';

const silentLogger = createLogger('silent');
const CORS_ORIGIN = 'http://localhost:8080';

describe('security middleware', () => {
  it('rejects state-changing request from disallowed Origin', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
    });

    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: 'a@b.com', password: 'secret' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('INVALID_ORIGIN');
  });

  it('rejects state-changing request with non-JSON Content-Type body', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
    });

    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', CORS_ORIGIN)
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('email=a@b.com&password=secret');

    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('rate limits after max requests within window and resets after window expires', async () => {
    let fakeNow = 1_000_000;
    const app = express();
    app.post(
      '/limited',
      createRateLimiter({ windowMs: 60_000, max: 2, now: () => fakeNow }),
      (_req, res) => {
        res.status(200).json({ ok: true });
      },
    );
    app.use(createErrorHandler(silentLogger));

    expect((await request(app).post('/limited')).status).toBe(200);
    expect((await request(app).post('/limited')).status).toBe(200);

    const blocked = await request(app).post('/limited');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(blocked.headers['retry-after']).toBeDefined();

    fakeNow += 60_001;
    expect((await request(app).post('/limited')).status).toBe(200);
  });
});
