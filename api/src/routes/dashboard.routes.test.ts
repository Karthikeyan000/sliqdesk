import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { SESSION_COOKIE_NAME } from '../auth/tokens.js';
import { createLogger } from '../logger.js';
import type { DashboardData } from '../repositories/dashboard.repo.js';
import type { AuthService } from '../services/auth.service.js';

const silentLogger = createLogger('silent');
const CORS_ORIGIN = 'http://localhost:8080';

const sampleData: DashboardData = {
  year: 2026,
  month: null,
  assigneeId: null,
  summary: {
    totalTickets: 5,
    openTickets: 3,
    closedTickets: 2,
    assignedToMe: 2,
    openAssignedToMe: 1,
    closedByMe: 1,
  },
  monthly: Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    total: 0,
    resolved: 0,
    resolutionRate: 0,
  })),
  sla: { withinSla: 2, breached: 1, pending: 1, totalTracked: 4 },
  assigneePerformance: [],
};

function makeAuthService(): AuthService {
  return {
    signup: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    authenticate: vi.fn(async (token) => {
      if (token !== 'valid-token') return null;
      return {
        userId: '11111111-1111-1111-1111-111111111111',
        orgId: '22222222-2222-2222-2222-222222222222',
        orgName: 'Acme Support',
        role: 'admin' as const,
        email: 'admin@acme.test',
        name: 'Alice',
      };
    }),
  };
}

describe('GET /api/dashboard', () => {
  it('returns 401 when unauthenticated', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      dashboard: { authService: makeAuthService(), loadDashboard: vi.fn(async () => sampleData) },
    });

    expect((await request(app).get('/api/dashboard')).status).toBe(401);
  });

  it('passes validated year, month, and assigneeId scoped to session auth context', async () => {
    const loadDashboard = vi.fn(async () => sampleData);
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      dashboard: { authService: makeAuthService(), loadDashboard },
    });

    const assigneeId = '33333333-3333-3333-3333-333333333333';
    const res = await request(app)
      .get(`/api/dashboard?year=2026&month=12&assigneeId=${assigneeId}`)
      .set('Cookie', `${SESSION_COOKIE_NAME}=valid-token`);

    expect(res.status).toBe(200);
    expect(loadDashboard).toHaveBeenCalledWith(
      expect.objectContaining({ orgId: '22222222-2222-2222-2222-222222222222', role: 'admin' }),
      { year: 2026, month: 12, assigneeId },
    );
  });

  it('rejects invalid month query parameter with 400', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      dashboard: { authService: makeAuthService(), loadDashboard: vi.fn(async () => sampleData) },
    });

    const res = await request(app)
      .get('/api/dashboard?year=2026&month=13')
      .set('Cookie', `${SESSION_COOKIE_NAME}=valid-token`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
