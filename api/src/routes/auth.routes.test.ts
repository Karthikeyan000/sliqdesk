import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { SESSION_COOKIE_NAME } from '../auth/tokens.js';
import { AppError } from '../errors.js';
import { createLogger } from '../logger.js';
import type { AuthService } from '../services/auth.service.js';

const silentLogger = createLogger('silent');
const CORS_ORIGIN = 'http://localhost:8080';

function makeMockAuthService(overrides: Partial<AuthService> = {}): AuthService {
  return {
    signup: vi.fn(async (input) => ({
      user: {
        id: '11111111-1111-1111-1111-111111111111',
        orgId: '22222222-2222-2222-2222-222222222222',
        email: input.email.toLowerCase(),
        name: input.name,
        role: 'admin' as const,
      },
      sessionToken: 'raw-session-token',
      expiresAt: new Date(Date.now() + 60_000),
    })),
    login: vi.fn(async (input) => ({
      user: {
        id: '11111111-1111-1111-1111-111111111111',
        orgId: '22222222-2222-2222-2222-222222222222',
        email: input.email.toLowerCase(),
        name: 'Alice',
        role: 'admin' as const,
      },
      sessionToken: 'raw-login-token',
      expiresAt: new Date(Date.now() + 60_000),
    })),
    logout: vi.fn(async () => undefined),
    authenticate: vi.fn(async (token) => {
      if (token === 'valid-token') {
        return {
          userId: '11111111-1111-1111-1111-111111111111',
          orgId: '22222222-2222-2222-2222-222222222222',
          orgName: 'Acme Support',
          role: 'agent' as const,
          email: 'alice@example.com',
          name: 'Alice',
        };
      }
      return null;
    }),
    ...overrides,
  };
}

describe('auth routes', () => {
  it('POST /api/auth/signup creates org admin and sets HttpOnly SameSite=Lax cookie', async () => {
    const authService = makeMockAuthService();
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      auth: { authService, cookieSecure: false },
    });

    const res = await request(app).post('/api/auth/signup').set('Origin', CORS_ORIGIN).send({
      orgName: 'Acme Corp',
      name: 'Alice',
      email: 'Alice@Example.com',
      password: 'strong-password-123',
    });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('admin');
    const setCookie = res.headers['set-cookie'] as unknown as string[] | undefined;
    expect(setCookie?.[0]).toContain(`${SESSION_COOKIE_NAME}=raw-session-token`);
    expect(setCookie?.[0]).toContain('HttpOnly');
    expect(setCookie?.[0]).toContain('SameSite=Lax');
  });

  it('POST /api/auth/signup returns 400 on invalid input', async () => {
    const authService = makeMockAuthService();
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      auth: { authService, cookieSecure: false },
    });

    const res = await request(app)
      .post('/api/auth/signup')
      .set('Origin', CORS_ORIGIN)
      .send({ orgName: '', email: 'bad', password: 'short' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/auth/signup surfaces 409 when email already exists', async () => {
    const authService = makeMockAuthService({
      signup: vi.fn(async () => {
        throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
      }),
    });
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      auth: { authService, cookieSecure: false },
    });

    const res = await request(app).post('/api/auth/signup').set('Origin', CORS_ORIGIN).send({
      orgName: 'Acme Corp',
      name: 'Alice',
      email: 'alice@example.com',
      password: 'strong-password-123',
    });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('GET /api/auth/me returns 401 when unauthenticated or session invalid', async () => {
    const authService = makeMockAuthService();
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      auth: { authService, cookieSecure: false },
    });

    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', `${SESSION_COOKIE_NAME}=expired`))
        .status,
    ).toBe(401);
  });

  it('GET /api/auth/me returns session user with live role', async () => {
    const authService = makeMockAuthService();
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      auth: { authService, cookieSecure: false },
    });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${SESSION_COOKIE_NAME}=valid-token`);

    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({
      id: '11111111-1111-1111-1111-111111111111',
      orgId: '22222222-2222-2222-2222-222222222222',
      orgName: 'Acme Support',
      role: 'agent',
      email: 'alice@example.com',
      name: 'Alice',
    });
  });

  it('POST /api/auth/logout clears session cookie and calls logout', async () => {
    const logoutSpy = vi.fn(async () => undefined);
    const authService = makeMockAuthService({ logout: logoutSpy });
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      auth: { authService, cookieSecure: false },
    });

    const res = await request(app)
      .post('/api/auth/logout')
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', `${SESSION_COOKIE_NAME}=valid-token`);

    expect(res.status).toBe(204);
    expect(logoutSpy).toHaveBeenCalledWith('valid-token');
    const setCookie = res.headers['set-cookie'] as unknown as string[] | undefined;
    expect(setCookie?.[0]).toContain(`${SESSION_COOKIE_NAME}=;`);
  });

  it('rate limits repeated login attempts', async () => {
    const authService = makeMockAuthService();
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      auth: { authService, cookieSecure: false, loginRateLimitMax: 2 },
    });

    const payload = { email: 'alice@example.com', password: 'password123' };
    expect(
      (await request(app).post('/api/auth/login').set('Origin', CORS_ORIGIN).send(payload)).status,
    ).toBe(200);
    expect(
      (await request(app).post('/api/auth/login').set('Origin', CORS_ORIGIN).send(payload)).status,
    ).toBe(200);
    const third = await request(app)
      .post('/api/auth/login')
      .set('Origin', CORS_ORIGIN)
      .send(payload);
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('RATE_LIMITED');
  });
});
