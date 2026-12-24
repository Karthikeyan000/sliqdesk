import { describe, expect, it, vi } from 'vitest';
import { SseHub, type SseStream } from './sse.hub.js';

function makeStream(): SseStream & { chunks: string[]; ended: boolean } {
  const stream = {
    chunks: [] as string[],
    ended: false,
    write: vi.fn((chunk: string) => {
      stream.chunks.push(chunk);
      return true;
    }),
    end: vi.fn(() => {
      stream.ended = true;
    }),
  };
  return stream;
}

describe('SseHub', () => {
  it('delivers events only to subscribers in the matching organization', () => {
    const hub = new SseHub();
    const orgAStream = makeStream();
    const orgBStream = makeStream();

    hub.subscribe('org-a', 'user-1', orgAStream);
    hub.subscribe('org-b', 'user-2', orgBStream);

    const sent = hub.broadcast({
      type: 'ticket.created',
      orgId: 'org-a',
      ticketId: 'ticket-123',
    });

    expect(sent).toBe(1);
    expect(orgAStream.chunks).toHaveLength(1);
    expect(orgAStream.chunks[0]).toContain('event: ticket.created');
    expect(orgAStream.chunks[0]).toContain('"ticketId":"ticket-123"');
    expect(orgAStream.chunks[0]).not.toContain('org-a');
    expect(orgBStream.chunks).toHaveLength(0);
  });

  it('closes only the targeted user streams within the targeted organization', () => {
    const hub = new SseHub();
    const user1Tab1 = makeStream();
    const user1Tab2 = makeStream();
    const user2SameOrg = makeStream();
    const sameUserIdOtherOrg = makeStream();

    hub.subscribe('org-a', 'user-1', user1Tab1);
    hub.subscribe('org-a', 'user-1', user1Tab2);
    hub.subscribe('org-a', 'user-2', user2SameOrg);
    hub.subscribe('org-b', 'user-1', sameUserIdOtherOrg);

    const closed = hub.closeUserStreams('org-a', 'user-1');

    expect(closed).toBe(2);
    expect(user1Tab1.ended).toBe(true);
    expect(user1Tab2.ended).toBe(true);
    expect(user2SameOrg.ended).toBe(false);
    expect(sameUserIdOtherOrg.ended).toBe(false);
    expect(hub.getClientCount('org-a')).toBe(1);
    expect(hub.getClientCount('org-b')).toBe(1);
  });

  it('removes subscriber cleanly on unsubscribe', () => {
    const hub = new SseHub();
    const stream = makeStream();
    const unsubscribe = hub.subscribe('org-a', 'user-1', stream);

    expect(hub.getClientCount('org-a')).toBe(1);
    unsubscribe();
    expect(hub.getClientCount('org-a')).toBe(0);
    expect(hub.broadcast({ type: 'ticket.updated', orgId: 'org-a', ticketId: 't-1' })).toBe(0);
  });
});
