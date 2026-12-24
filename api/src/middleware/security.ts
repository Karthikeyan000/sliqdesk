import type { RequestHandler } from 'express';
import { AppError } from '../errors.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function requireJsonContentType(reqMethods = STATE_CHANGING_METHODS): RequestHandler {
  return (req, _res, next) => {
    if (!reqMethods.has(req.method)) {
      next();
      return;
    }

    const contentLength = req.headers['content-length'];
    const hasBody =
      (contentLength !== undefined && contentLength !== '0') ||
      req.headers['transfer-encoding'] !== undefined;

    if (!hasBody) {
      next();
      return;
    }

    if (!req.is('application/json')) {
      next(
        new AppError(
          415,
          'UNSUPPORTED_MEDIA_TYPE',
          'Content-Type must be application/json for requests with a body',
        ),
      );
      return;
    }
    next();
  };
}

export function requireSameOrigin(allowedOrigin: string): RequestHandler {
  const normalizedAllowed = new URL(allowedOrigin).origin;

  return (req, _res, next) => {
    if (!STATE_CHANGING_METHODS.has(req.method)) {
      next();
      return;
    }

    const originHeader = req.headers.origin;
    if (originHeader === undefined) {
      next();
      return;
    }

    let requestOrigin: string;
    try {
      requestOrigin = new URL(originHeader).origin;
    } catch {
      next(new AppError(403, 'INVALID_ORIGIN', 'Invalid Origin header'));
      return;
    }

    if (requestOrigin !== normalizedAllowed) {
      next(new AppError(403, 'INVALID_ORIGIN', 'Request origin is not allowed'));
      return;
    }

    next();
  };
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  now?: () => number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const buckets = new Map<string, Bucket>();
  const now = options.now ?? Date.now;

  return (req, res, next) => {
    const currentTime = now();
    const key = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= currentTime) {
      buckets.set(key, { count: 1, resetAt: currentTime + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - currentTime) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(new AppError(429, 'RATE_LIMITED', 'Too many requests, please try again later'));
      return;
    }

    existing.count += 1;
    next();
  };
}
