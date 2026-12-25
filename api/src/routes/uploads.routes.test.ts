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
const UPLOAD_ID = '22222222-2222-2222-2222-222222222222';
const OTHER_ORG_UPLOAD_ID = '33333333-3333-3333-3333-333333333333';

function makeAuthService(roleByToken: Record<string, Role>): AuthService {
  return {
    signup: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    authenticate: vi.fn(async (token) => {
      if (!token || !(token in roleByToken)) return null;
      return {
        userId: '44444444-4444-4444-4444-444444444444',
        orgId: ORG_A,
        orgName: 'Acme Support',
        role: roleByToken[token] as Role,
        email: 'user@acme.test',
        name: 'User',
      };
    }),
  };
}

describe('/api/uploads', () => {
  const authService = makeAuthService({
    'agent-token': 'agent',
    'viewer-token': 'viewer',
  });

  const samplePng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  it('rejects unauthenticated uploads and viewer uploads', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      uploads: {
        authService,
        saveUpload: vi.fn(async () => UPLOAD_ID),
        getUpload: vi.fn(async () => null),
      },
    });

    expect((await request(app).get(`/api/uploads/${UPLOAD_ID}`)).status).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/uploads')
          .set('Origin', CORS_ORIGIN)
          .set('Cookie', `${SESSION_COOKIE_NAME}=viewer-token`)
          .send({ mimeType: 'image/png', dataBase64: samplePng.toString('base64') })
      ).status,
    ).toBe(403);
  });

  it('allows agent to upload and serves same-org image while returning 404 cross-org', async () => {
    const saveUpload = vi.fn(async () => UPLOAD_ID);
    const getUpload = vi.fn(async (_orgId, id) => {
      if (id === OTHER_ORG_UPLOAD_ID) return null;
      return { id: UPLOAD_ID, mimeType: 'image/png', data: samplePng };
    });
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      uploads: { authService, saveUpload, getUpload },
    });
    const cookie = `${SESSION_COOKIE_NAME}=agent-token`;

    const postRes = await request(app)
      .post('/api/uploads')
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', cookie)
      .send({ mimeType: 'image/png', dataBase64: samplePng.toString('base64') });
    expect(postRes.status).toBe(201);
    expect(postRes.body).toEqual({ id: UPLOAD_ID, url: `/api/uploads/${UPLOAD_ID}` });

    const okGet = await request(app).get(`/api/uploads/${UPLOAD_ID}`).set('Cookie', cookie);
    expect(okGet.status).toBe(200);
    expect(okGet.headers['content-type']).toContain('image/png');
    expect(okGet.headers['x-content-type-options']).toBe('nosniff');

    const crossOrgGet = await request(app)
      .get(`/api/uploads/${OTHER_ORG_UPLOAD_ID}`)
      .set('Cookie', cookie);
    expect(crossOrgGet.status).toBe(404);
  });
});
