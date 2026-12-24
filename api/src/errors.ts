import type { NextFunction, Request, Response } from 'express';
import type pino from 'pino';

export interface ErrorBody {
  error: {
    code: string;
    message: string;
    details: unknown;
  };
}

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details: unknown;

  constructor(statusCode: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(404, 'NOT_FOUND', 'Route not found'));
}

export function createErrorHandler(logger: pino.Logger) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    if (err instanceof AppError) {
      const body: ErrorBody = {
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
        },
      };
      res.status(err.statusCode).json(body);
      return;
    }

    if (
      err instanceof SyntaxError &&
      'status' in err &&
      (err as { status?: number }).status === 400
    ) {
      const body: ErrorBody = {
        error: {
          code: 'INVALID_JSON',
          message: 'Request body must be valid JSON',
          details: null,
        },
      };
      res.status(400).json(body);
      return;
    }

    logger.error({ err, method: req.method, path: req.originalUrl }, 'unhandled request error');
    const body: ErrorBody = {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
        details: null,
      },
    };
    res.status(500).json(body);
  };
}
