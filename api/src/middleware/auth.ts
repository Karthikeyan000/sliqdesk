import type { Request, RequestHandler } from 'express';
import { SESSION_COOKIE_NAME } from '../auth/tokens.js';
import { AppError } from '../errors.js';
import type { AuthService } from '../services/auth.service.js';
import type { AuthContext } from '../types.js';

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}

export function getAuthContext(req: Request): AuthContext {
  const auth = (req as AuthenticatedRequest).auth;
  if (!auth) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required');
  }
  return auth;
}

export function getSessionCookie(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[SESSION_COOKIE_NAME];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function createRequireAuth(authService: AuthService): RequestHandler {
  return async (req, _res, next) => {
    try {
      const token = getSessionCookie(req);
      const auth = await authService.authenticate(token);
      if (!auth) {
        next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
        return;
      }
      (req as AuthenticatedRequest).auth = auth;
      next();
    } catch (err) {
      next(err);
    }
  };
}
