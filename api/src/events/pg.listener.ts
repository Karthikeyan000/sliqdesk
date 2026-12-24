import pg from 'pg';
import type pino from 'pino';
import { EVENTS_CHANNEL, type DomainEvent } from './events.js';
import type { SseHub } from './sse.hub.js';

export interface PgEventListener {
  start(): Promise<void>;
  stop(): Promise<void>;
}

const VALID_EVENT_TYPES = new Set([
  'ticket.created',
  'ticket.updated',
  'ticket.overdue',
  'comment.created',
  'member.updated',
  'member.removed',
  'session.revoked',
]);

function parseEvent(raw: string | undefined): DomainEvent | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<DomainEvent>;
    if (
      typeof parsed.type !== 'string' ||
      !VALID_EVENT_TYPES.has(parsed.type) ||
      typeof parsed.orgId !== 'string'
    ) {
      return null;
    }
    return parsed as DomainEvent;
  } catch {
    return null;
  }
}

export function createPgEventListener(
  databaseUrl: string,
  sseHub: SseHub,
  logger: pino.Logger,
): PgEventListener {
  let client: pg.Client | null = null;
  let stopped = false;
  let reconnectTimer: NodeJS.Timeout | null = null;

  const scheduleReconnect = (): void => {
    if (stopped || reconnectTimer !== null) {
      return;
    }
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, 2_000);
    reconnectTimer.unref();
  };

  const handleNotification = (payload: string | undefined): void => {
    const event = parseEvent(payload);
    if (!event) {
      return;
    }

    if ((event.type === 'member.removed' || event.type === 'session.revoked') && event.userId) {
      sseHub.closeUserStreams(event.orgId, event.userId);
    }

    if (event.type !== 'session.revoked') {
      sseHub.broadcast(event);
    }
  };

  const connect = async (): Promise<void> => {
    if (stopped) {
      return;
    }

    const nextClient = new pg.Client({ connectionString: databaseUrl });
    client = nextClient;

    nextClient.on('notification', (msg) => {
      if (msg.channel === EVENTS_CHANNEL) {
        handleNotification(msg.payload);
      }
    });

    nextClient.on('error', (err) => {
      logger.error({ err }, 'pg listener connection error');
      if (client === nextClient) {
        client = null;
      }
      scheduleReconnect();
    });

    nextClient.on('end', () => {
      if (client === nextClient) {
        client = null;
      }
      if (!stopped) {
        logger.warn('pg listener connection ended, reconnecting');
        scheduleReconnect();
      }
    });

    try {
      await nextClient.connect();
      await nextClient.query(`LISTEN ${EVENTS_CHANNEL}`);
      logger.info({ channel: EVENTS_CHANNEL }, 'pg event listener started');
    } catch (err) {
      logger.error({ err }, 'failed to start pg event listener');
      try {
        await nextClient.end();
      } catch {
        // Ignore cleanup errors on failed connect.
      }
      if (client === nextClient) {
        client = null;
      }
      scheduleReconnect();
    }
  };

  return {
    async start(): Promise<void> {
      stopped = false;
      await connect();
    },

    async stop(): Promise<void> {
      stopped = true;
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (client) {
        const active = client;
        client = null;
        await active.end();
      }
    },
  };
}
