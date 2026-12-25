import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { SESSION_COOKIE_NAME } from '../auth/tokens.js';
import { AppError } from '../errors.js';
import { createLogger } from '../logger.js';
import type { AuthService } from '../services/auth.service.js';
import type { MembersService } from '../services/members.service.js';
import type { Role } from '../types.js';

const silentLogger = createLogger('silent');
const CORS_ORIGIN = 'http://localhost:8080';
const ORG_A = '11111111-1111-1111-1111-111111111111';
const MEMBER_ID = '22222222-2222-2222-2222-222222222222';
const OTHER_ORG_MEMBER_ID = '33333333-3333-3333-3333-333333333333';

function makeAuthService(roleByToken: Record<string, Role>): AuthService {
  return {
    signup: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    authenticate: vi.fn(async (token) => {
      if (!token || !(token in roleByToken)) {
        return null;
      }
      return {
        userId: 'aaaaaaa1-1111-1111-1111-111111111111',
        orgId: ORG_A,
        orgName: 'Org A',
        role: roleByToken[token] as Role,
        email: 'user@org-a.example',
        name: 'Test User',
      };
    }),
  };
}

function makeMembersService(overrides: Partial<MembersService> = {}): MembersService {
  return {
    listMembers: vi.fn(async (orgId) => [
      {
        id: MEMBER_ID,
        orgId,
        email: 'agent@org-a.example',
        name: 'Agent One',
        role: 'agent' as const,
      },
    ]),
    addMember: vi.fn(async (orgId, input) => ({
      id: MEMBER_ID,
      orgId,
      email: input.email.toLowerCase(),
      name: input.name,
      role: input.role,
    })),
    changeMemberRole: vi.fn(async (orgId, memberId, role) => {
      if (memberId === OTHER_ORG_MEMBER_ID) {
        throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found');
      }
      return {
        id: memberId,
        orgId,
        email: 'agent@org-a.example',
        name: 'Agent One',
        role,
      };
    }),
    removeMember: vi.fn(async (_orgId, memberId) => {
      if (memberId === OTHER_ORG_MEMBER_ID) {
        throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found');
      }
    }),
    ...overrides,
  };
}

describe('members routes', () => {
  const authService = makeAuthService({
    'admin-token': 'admin',
    'agent-token': 'agent',
    'viewer-token': 'viewer',
  });

  it('returns 401 when unauthenticated', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      members: { authService, membersService: makeMembersService() },
    });

    expect((await request(app).get('/api/members')).status).toBe(401);
  });

  it('returns 403 for agent and viewer on all member endpoints', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      members: { authService, membersService: makeMembersService() },
    });

    for (const token of ['agent-token', 'viewer-token']) {
      const cookie = `${SESSION_COOKIE_NAME}=${token}`;
      expect((await request(app).get('/api/members').set('Cookie', cookie)).status).toBe(403);
      expect(
        (
          await request(app)
            .post('/api/members')
            .set('Origin', CORS_ORIGIN)
            .set('Cookie', cookie)
            .send({
              name: 'New',
              email: 'new@org-a.example',
              role: 'viewer',
              password: 'temp-password-123',
            })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/members/${MEMBER_ID}`)
            .set('Origin', CORS_ORIGIN)
            .set('Cookie', cookie)
            .send({ role: 'admin' })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .delete(`/api/members/${MEMBER_ID}`)
            .set('Origin', CORS_ORIGIN)
            .set('Cookie', cookie)
        ).status,
      ).toBe(403);
    }
  });

  it('allows admin to list, add, change role, and remove members scoped to session orgId', async () => {
    const membersService = makeMembersService();
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      members: { authService, membersService },
    });
    const cookie = `${SESSION_COOKIE_NAME}=admin-token`;

    const listRes = await request(app).get('/api/members').set('Cookie', cookie);
    expect(listRes.status).toBe(200);
    expect(membersService.listMembers).toHaveBeenCalledWith(ORG_A);

    const addRes = await request(app)
      .post('/api/members')
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', cookie)
      .send({
        name: 'Bob',
        email: 'Bob@Org-A.example',
        role: 'agent',
        password: 'temp-password-123',
      });
    expect(addRes.status).toBe(201);
    expect(addRes.body.member.orgId).toBe(ORG_A);

    const patchRes = await request(app)
      .patch(`/api/members/${MEMBER_ID}`)
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', cookie)
      .send({ role: 'viewer' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.member.role).toBe('viewer');

    const delRes = await request(app)
      .delete(`/api/members/${MEMBER_ID}`)
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', cookie);
    expect(delRes.status).toBe(204);
  });

  it('returns 400 for invalid UUID and invalid request body', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      members: { authService, membersService: makeMembersService() },
    });
    const cookie = `${SESSION_COOKIE_NAME}=admin-token`;

    const badId = await request(app)
      .patch('/api/members/not-a-uuid')
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', cookie)
      .send({ role: 'viewer' });
    expect(badId.status).toBe(400);

    const badBody = await request(app)
      .post('/api/members')
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', cookie)
      .send({ name: '', email: 'invalid', role: 'owner', password: 'short' });
    expect(badBody.status).toBe(400);
  });

  it('returns 404 for cross-org member IDs and 409 for last admin / duplicate email', async () => {
    const membersService = makeMembersService({
      addMember: vi.fn(async () => {
        throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
      }),
      removeMember: vi.fn(async (_orgId, memberId) => {
        if (memberId === OTHER_ORG_MEMBER_ID) {
          throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found');
        }
        throw new AppError(409, 'LAST_ADMIN', 'Cannot remove the last active Admin');
      }),
    });
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      members: { authService, membersService },
    });
    const cookie = `${SESSION_COOKIE_NAME}=admin-token`;

    expect(
      (
        await request(app)
          .patch(`/api/members/${OTHER_ORG_MEMBER_ID}`)
          .set('Origin', CORS_ORIGIN)
          .set('Cookie', cookie)
          .send({ role: 'viewer' })
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .delete(`/api/members/${OTHER_ORG_MEMBER_ID}`)
          .set('Origin', CORS_ORIGIN)
          .set('Cookie', cookie)
      ).status,
    ).toBe(404);

    const lastAdmin = await request(app)
      .delete(`/api/members/${MEMBER_ID}`)
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', cookie);
    expect(lastAdmin.status).toBe(409);
    expect(lastAdmin.body.error.code).toBe('LAST_ADMIN');

    const dupEmail = await request(app)
      .post('/api/members')
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', cookie)
      .send({
        name: 'Dup',
        email: 'dup@org-a.example',
        role: 'agent',
        password: 'temp-password-123',
      });
    expect(dupEmail.status).toBe(409);
    expect(dupEmail.body.error.code).toBe('EMAIL_TAKEN');
  });
});
