import http from 'node:http';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { SESSION_COOKIE_NAME } from '../auth/tokens.js';
import { SseHub } from '../events/sse.hub.js';
import { createLogger } from '../logger.js';
import type { AuthService } from '../services/auth.service.js';

const silentLogger = createLogger('silent');
const CORS_ORIGIN = 'http://localhost:8080';

function makeAuthService(): AuthService {
  return {
    signup: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    authenticate: vi.fn(async (token) => {
      if (token !== 'valid-token') {
        return null;
      }
      return {
        userId: '11111111-1111-1111-1111-111111111111',
        orgId: '22222222-2222-2222-2222-222222222222',
        orgName: 'Org A',
        role: 'agent' as const,
        email: 'agent@org-a.example',
        name: 'Agent',
      };
    }),
  };
}

describe('GET /api/events', () => {
  it('returns 401 when unauthenticated', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      events: { authService: makeAuthService(), sseHub: new SseHub() },
    });

    const res = await request(app).get('/api/events');
    expect(res.status).toBe(401);
  });

  it('opens an SSE stream with required headers and sends initial connected event', async () => {
    const sseHub = new SseHub();
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      events: { authService: makeAuthService(), sseHub, heartbeatIntervalMs: 60_000 },
    });

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Unexpected server address');
    }

    try {
      const result = await new Promise<{
        statusCode: number | undefined;
        contentType: string | undefined;
        accelBuffering: string | string[] | undefined;
        firstChunk: string;
      }>((resolve, reject) => {
        const req = http.get(
          {
            hostname: '127.0.0.1',
            port: address.port,
            path: '/api/events',
            headers: {
              Cookie: `${SESSION_COOKIE_NAME}=valid-token`,
            },
          },
          (res) => {
            res.once('data', (chunk: Buffer) => {
              resolve({
                statusCode: res.statusCode,
                contentType: res.headers['content-type'],
                accelBuffering: res.headers['x-accel-buffering'],
                firstChunk: chunk.toString('utf8'),
              });
              req.destroy();
            });
          },
        );
        req.on('error', reject);
      });

      expect(result.statusCode).toBe(200);
      expect(result.contentType).toContain('text/event-stream');
      expect(result.accelBuffering).toBe('no');
      expect(result.firstChunk).toContain('event: connected');
    } finally {
      sseHub.closeAll();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
