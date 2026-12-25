import { Router } from 'express';
import type { SseHub } from '../events/sse.hub.js';
import { createRequireAuth, getAuthContext } from '../middleware/auth.js';
import type { AuthService } from '../services/auth.service.js';

export interface EventsRouterOptions {
  authService: AuthService;
  sseHub: SseHub;
  heartbeatIntervalMs?: number;
}

export function createEventsRouter(options: EventsRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authService);
  const heartbeatMs = options.heartbeatIntervalMs ?? 25_000;

  router.get('/', requireAuth, (req, res) => {
    const auth = getAuthContext(req);

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    res.write(`event: connected\ndata: ${JSON.stringify({ type: 'connected' })}\n\n`);

    const unsubscribe = options.sseHub.subscribe(auth.orgId, auth.userId, res);

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, heartbeatMs);
    heartbeat.unref();

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  return router;
}
