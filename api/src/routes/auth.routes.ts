import { Router, type Response } from 'express';
import { z } from 'zod';
import { SESSION_COOKIE_NAME } from '../auth/tokens.js';
import type { CacheClient } from '../cache/redis.js';
import { AppError } from '../errors.js';
import { createRequireAuth, getAuthContext, getSessionCookie } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/security.js';
import type { AuthService } from '../services/auth.service.js';

const signupSchema = z.object({
  orgName: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(128),
});

export interface AuthRouterOptions {
  authService: AuthService;
  cookieSecure: boolean;
  cache?: CacheClient;
  loginRateLimitMax?: number;
  loginRateLimitWindowMs?: number;
}

function setSessionCookie(
  res: Response,
  token: string,
  expiresAt: Date,
  cookieSecure: boolean,
): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSecure,
    path: '/',
    expires: expiresAt,
  });
}

function clearSessionCookie(res: Response, cookieSecure: boolean): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSecure,
    path: '/',
  });
}

function parseBody<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request body', result.error.flatten());
  }
  return result.data;
}

export function createAuthRouter(options: AuthRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authService);
  const authRateLimit = createRateLimiter({
    windowMs: options.loginRateLimitWindowMs ?? 15 * 60 * 1000,
    max: options.loginRateLimitMax ?? 20,
    prefix: 'rl:auth',
    cache: options.cache,
  });

  router.post('/signup', authRateLimit, async (req, res, next) => {
    try {
      const input = parseBody(signupSchema, req.body);
      const result = await options.authService.signup(input);
      setSessionCookie(res, result.sessionToken, result.expiresAt, options.cookieSecure);
      res.status(201).json({ user: result.user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', authRateLimit, async (req, res, next) => {
    try {
      const input = parseBody(loginSchema, req.body);
      const result = await options.authService.login(input);
      setSessionCookie(res, result.sessionToken, result.expiresAt, options.cookieSecure);
      res.status(200).json({ user: result.user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      const token = getSessionCookie(req);
      await options.authService.logout(token);
      clearSessionCookie(res, options.cookieSecure);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    const auth = getAuthContext(req);
    res.json({
      user: {
        id: auth.userId,
        orgId: auth.orgId,
        orgName: auth.orgName,
        email: auth.email,
        name: auth.name,
        role: auth.role,
      },
    });
  });

  return router;
}
