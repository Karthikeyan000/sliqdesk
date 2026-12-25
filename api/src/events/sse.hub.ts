import type { DomainEvent } from './events.js';

export interface SseStream {
  write(chunk: string): boolean | void;
  end(): void;
}

interface ClientEntry {
  orgId: string;
  userId: string;
  stream: SseStream;
}

function formatSseMessage(event: DomainEvent): string {
  const { orgId: _orgId, ...clientPayload } = event;
  return `event: ${event.type}\ndata: ${JSON.stringify(clientPayload)}\n\n`;
}

export class SseHub {
  private readonly clientsByOrg = new Map<string, Set<ClientEntry>>();

  subscribe(orgId: string, userId: string, stream: SseStream): () => void {
    const entry: ClientEntry = { orgId, userId, stream };
    let orgSet = this.clientsByOrg.get(orgId);
    if (!orgSet) {
      orgSet = new Set<ClientEntry>();
      this.clientsByOrg.set(orgId, orgSet);
    }
    orgSet.add(entry);

    return () => {
      const current = this.clientsByOrg.get(orgId);
      if (!current) {
        return;
      }
      current.delete(entry);
      if (current.size === 0) {
        this.clientsByOrg.delete(orgId);
      }
    };
  }

  broadcast(event: DomainEvent): number {
    const orgSet = this.clientsByOrg.get(event.orgId);
    if (!orgSet || orgSet.size === 0) {
      return 0;
    }

    const frame = formatSseMessage(event);
    let sent = 0;
    for (const entry of orgSet) {
      entry.stream.write(frame);
      sent += 1;
    }
    return sent;
  }

  closeUserStreams(orgId: string, userId: string): number {
    const orgSet = this.clientsByOrg.get(orgId);
    if (!orgSet) {
      return 0;
    }

    let closed = 0;
    for (const entry of [...orgSet]) {
      if (entry.userId === userId) {
        orgSet.delete(entry);
        entry.stream.end();
        closed += 1;
      }
    }

    if (orgSet.size === 0) {
      this.clientsByOrg.delete(orgId);
    }
    return closed;
  }

  closeAll(): void {
    for (const orgSet of this.clientsByOrg.values()) {
      for (const entry of orgSet) {
        entry.stream.end();
      }
    }
    this.clientsByOrg.clear();
  }

  getClientCount(orgId?: string): number {
    if (orgId !== undefined) {
      return this.clientsByOrg.get(orgId)?.size ?? 0;
    }
    let total = 0;
    for (const orgSet of this.clientsByOrg.values()) {
      total += orgSet.size;
    }
    return total;
  }
}
