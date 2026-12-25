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

  const samplePolicies = [
    {
      orgId: ORG_A,
      priority: 'urgent' as const,
      firstResponseSlaMinutes: 2,
      resolutionSlaMinutes: 30,
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    },
  ];

  const sampleClockStop = {
    frtStopStatus: 'in_progress' as const,
    resolutionStopStatus: 'resolved' as const,
  };

  const sampleHistory = {
    history: [],
    pagination: { page: 1, pageSize: 5, total: 0, totalPages: 1 },
  };

  it('returns 401 when unauthenticated and 403 for agent/viewer', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      settings: {
        authService,
        getPolicies: vi.fn(async () => samplePolicies),
        updatePolicy: vi.fn(async (_orgId, _actorId, priority, input) => ({
          orgId: ORG_A,
          priority,
          ...input,
          updatedAt: new Date(),
        })),
        getClockStop: vi.fn(async () => sampleClockStop),
        updateClockStop: vi.fn(async (_orgId, _actorId, input) => input),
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

  it('allows admin to read policies, update priority/clock-stop, and paginate history', async () => {
    const getPolicies = vi.fn(async () => samplePolicies);
    const updatePolicy = vi.fn(async (_orgId, _actorId, priority, input) => ({
      orgId: ORG_A,
      priority,
      ...input,
      updatedAt: new Date(),
    }));
    const getClockStop = vi.fn(async () => sampleClockStop);
    const updateClockStop = vi.fn(async (_orgId, _actorId, input) => input);
    const listHistory = vi.fn(async () => sampleHistory);
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      settings: {
        authService,
        getPolicies,
        updatePolicy,
        getClockStop,
        updateClockStop,
        listHistory,
      },
    });
    const cookie = `${SESSION_COOKIE_NAME}=admin-token`;

    const getRes = await request(app).get('/api/settings').set('Cookie', cookie);
    expect(getRes.status).toBe(200);
    expect(getPolicies).toHaveBeenCalledWith(ORG_A);
    expect(getClockStop).toHaveBeenCalledWith(ORG_A);

    const patchRes = await request(app)
      .patch('/api/settings/urgent')
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', cookie)
      .send({ firstResponseSlaMinutes: 5, resolutionSlaMinutes: 45 });
    expect(patchRes.status).toBe(200);
    expect(updatePolicy).toHaveBeenCalledWith(ORG_A, USER_ID, 'urgent', {
      firstResponseSlaMinutes: 5,
      resolutionSlaMinutes: 45,
    });

    const clockRes = await request(app)
      .patch('/api/settings/clock-stop')
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', cookie)
      .send({ frtStopStatus: 'resolved', resolutionStopStatus: 'closed' });
    expect(clockRes.status).toBe(200);
    expect(updateClockStop).toHaveBeenCalledWith(ORG_A, USER_ID, {
      frtStopStatus: 'resolved',
      resolutionStopStatus: 'closed',
    });

    const histRes = await request(app)
      .get('/api/settings/history?page=2&pageSize=5')
      .set('Cookie', cookie);
    expect(histRes.status).toBe(200);
    expect(listHistory).toHaveBeenCalledWith(ORG_A, { page: 2, pageSize: 5 });
  });

  it('rejects invalid priority or out-of-range values with 400', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      settings: {
        authService,
        getPolicies: vi.fn(async () => samplePolicies),
        updatePolicy: vi.fn(async (_orgId, _actorId, priority, input) => ({
          orgId: ORG_A,
          priority,
          ...input,
          updatedAt: new Date(),
        })),
        getClockStop: vi.fn(async () => sampleClockStop),
        updateClockStop: vi.fn(async (_orgId, _actorId, input) => input),
        listHistory: vi.fn(async () => sampleHistory),
      },
    });
    const cookie = `${SESSION_COOKIE_NAME}=admin-token`;

    expect(
      (
        await request(app)
          .patch('/api/settings/critical')
          .set('Origin', CORS_ORIGIN)
          .set('Cookie', cookie)
          .send({ firstResponseSlaMinutes: 5, resolutionSlaMinutes: 60 })
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .patch('/api/settings/high')
          .set('Origin', CORS_ORIGIN)
          .set('Cookie', cookie)
          .send({ firstResponseSlaMinutes: 0, resolutionSlaMinutes: 60 })
      ).status,
    ).toBe(400);
  });
});
