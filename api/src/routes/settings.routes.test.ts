import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { SESSION_COOKIE_NAME } from '../auth/tokens.js';
import { createLogger } from '../logger.js';
import type { AuthService } from '../services/auth.service.js';
import type { Role } from '../types.js';

const silentLogger = createLogger('silent');
const CORS_ORIGIN = 'http://localhost:8080';
const ORG_A = '11111111-1111-1111-1111-111111111111';
const USER_ID = '22222222-2222-2222-2222-222222222222';

function makeAuthService(roleByToken: Record<string, Role>): AuthService {
  return {
    signup: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    authenticate: vi.fn(async (token) => {
      if (!token || !(token in roleByToken)) return null;
      return {
        userId: USER_ID,
        orgId: ORG_A,
        orgName: 'Acme Support',
        role: roleByToken[token] as Role,
        email: 'user@acme.test',
        name: 'User',
      };
    }),
  };
}

describe('/api/settings', () => {
  const authService = makeAuthService({
    'admin-token': 'admin',
    'agent-token': 'agent',
    'viewer-token': 'viewer',
  });

  const sampleSettings = {
    orgId: ORG_A,
    firstResponseSlaMinutes: 2,
    resolutionSlaMinutes: 60,
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  const sampleHistory = {
    history: [],
    pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 },
  };

  it('returns 401 when unauthenticated and 403 for agent/viewer', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      settings: {
        authService,
        getSettings: vi.fn(async () => sampleSettings),
        updateSettings: vi.fn(async (_orgId, _actorId, input) => ({ ...sampleSettings, ...input })),
        listHistory: vi.fn(async () => sampleHistory),
      },
    });

    expect((await request(app).get('/api/settings')).status).toBe(401);
    expect(
      (await request(app).get('/api/settings').set('Cookie', `${SESSION_COOKIE_NAME}=agent-token`))
        .status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/settings/history')
          .set('Cookie', `${SESSION_COOKIE_NAME}=viewer-token`)
      ).status,
    ).toBe(403);
  });

  it('allows admin to read settings, update with actorId, and paginate history', async () => {
    const getSettings = vi.fn(async () => sampleSettings);
    const updateSettings = vi.fn(async (_orgId, _actorId, input) => ({
      ...sampleSettings,
      ...input,
    }));
    const listHistory = vi.fn(async () => sampleHistory);
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      settings: { authService, getSettings, updateSettings, listHistory },
    });
    const cookie = `${SESSION_COOKIE_NAME}=admin-token`;

    const getRes = await request(app).get('/api/settings').set('Cookie', cookie);
    expect(getRes.status).toBe(200);
    expect(getSettings).toHaveBeenCalledWith(ORG_A);

    const patchRes = await request(app)
      .patch('/api/settings')
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', cookie)
      .send({ firstResponseSlaMinutes: 5, resolutionSlaMinutes: 120 });
    expect(patchRes.status).toBe(200);
    expect(updateSettings).toHaveBeenCalledWith(ORG_A, USER_ID, {
      firstResponseSlaMinutes: 5,
      resolutionSlaMinutes: 120,
    });

    const histRes = await request(app)
      .get('/api/settings/history?page=2&pageSize=5')
      .set('Cookie', cookie);
    expect(histRes.status).toBe(200);
    expect(listHistory).toHaveBeenCalledWith(ORG_A, { page: 2, pageSize: 5 });
  });

  it('rejects out-of-range SLA values with 400', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      settings: {
        authService,
        getSettings: vi.fn(async () => sampleSettings),
        updateSettings: vi.fn(async (_orgId, _actorId, input) => ({ ...sampleSettings, ...input })),
        listHistory: vi.fn(async () => sampleHistory),
      },
    });

    const res = await request(app)
      .patch('/api/settings')
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', `${SESSION_COOKIE_NAME}=admin-token`)
      .send({ firstResponseSlaMinutes: 0, resolutionSlaMinutes: 60 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
