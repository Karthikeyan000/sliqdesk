import type { TicketPriority, TicketStatus } from './types.js';

const ALLOWED_TRANSITIONS: Record<TicketStatus, readonly TicketStatus[]> = {
  open: ['in_progress', 'resolved', 'closed'],
  in_progress: ['open', 'resolved'],
  resolved: ['in_progress', 'closed'],
  closed: [],
};

export function canTransitionStatus(from: TicketStatus, to: TicketStatus): boolean {
  if (from === 'closed') {
    return false;
  }
  if (from === to) {
    return true;
  }
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function isSlaPriority(priority: TicketPriority): boolean {
  return priority === 'high' || priority === 'urgent';
}

export function computeSlaOnCreate(
  priority: TicketPriority,
  now: Date,
  slaMinutes: number,
): Date | null {
  if (!isSlaPriority(priority)) {
    return null;
  }
  return new Date(now.getTime() + slaMinutes * 60 * 1000);
}

export interface SlaUpdateContext {
  currentStatus: TicketStatus;
  currentPriority: TicketPriority;
  currentSlaDueAt: Date | null;
  nextStatus: TicketStatus;
  nextPriority: TicketPriority;
  now: Date;
  slaMinutes: number;
  frtStopStatus?: 'in_progress' | 'resolved' | 'closed';
}

const STATUS_STAGE: Record<TicketStatus, number> = {
  open: 0,
  in_progress: 1,
  resolved: 2,
  closed: 3,
};

export function computeSlaOnUpdate(ctx: SlaUpdateContext): Date | null {
  if (ctx.nextStatus === 'resolved' || ctx.nextStatus === 'closed') {
    return null;
  }

  const stopStatus = ctx.frtStopStatus ?? 'resolved';
  if (STATUS_STAGE[ctx.nextStatus] >= STATUS_STAGE[stopStatus]) {
    return null;
  }

  if (!isSlaPriority(ctx.nextPriority)) {
    return null;
  }

  // Moving between high and urgent keeps the existing deadline without resetting it.
  if (isSlaPriority(ctx.currentPriority)) {
    return ctx.currentSlaDueAt;
  }

  return new Date(ctx.now.getTime() + ctx.slaMinutes * 60 * 1000);
}
