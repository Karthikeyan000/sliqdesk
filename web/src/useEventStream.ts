import { useEffect, useRef } from 'react';
import type { SseEventPayload } from './types';

const EVENT_TYPES = [
  'connected',
  'ticket.created',
  'ticket.updated',
  'ticket.overdue',
  'comment.created',
  'member.updated',
  'member.removed',
] as const;

export function useEventStream(enabled: boolean, onEvent: (event: SseEventPayload) => void): void {
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const source = new EventSource('/api/events', { withCredentials: true });
    let hasConnectedOnce = false;

    const listeners: Array<{ type: string; handler: EventListener }> = [];

    for (const type of EVENT_TYPES) {
      const handler: EventListener = (evt) => {
        const messageEvent = evt as MessageEvent<string>;
        let payload: SseEventPayload = { type };
        try {
          payload = JSON.parse(messageEvent.data) as SseEventPayload;
        } catch {
          // Keep type-only payload when event body is not JSON.
        }

        if (type === 'connected') {
          if (hasConnectedOnce) {
            onEventRef.current({ type: 'reconnected' });
          }
          hasConnectedOnce = true;
          return;
        }

        onEventRef.current(payload);
      };

      source.addEventListener(type, handler);
      listeners.push({ type, handler });
    }

    return () => {
      for (const { type, handler } of listeners) {
        source.removeEventListener(type, handler);
      }
      source.close();
    };
  }, [enabled]);
}
