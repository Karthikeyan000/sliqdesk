import type { RequestHandler } from 'express';
import { AppError } from '../errors.js';
import type { Role } from '../types.js';
import { getAuthContext } from './auth.js';

export function requirePermission(predicate: (role: Role) => boolean): RequestHandler {
  return (req, _res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!predicate(auth.role)) {
        next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action'));
        return;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
