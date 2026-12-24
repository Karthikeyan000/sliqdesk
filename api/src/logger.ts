import pino from 'pino';

export function createLogger(level: string): pino.Logger {
  return pino({
    level,
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: ['req.headers.cookie', 'req.headers.authorization', 'password', 'passwordHash'],
      remove: true,
    },
  });
}
