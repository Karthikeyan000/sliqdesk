import type { Role, Ticket, TicketStatus, User } from './types';

const ALLOWED_TRANSITIONS: Record<TicketStatus, readonly TicketStatus[]> = {
  open: ['in_progress', 'resolved', 'closed'],
  in_progress: ['open', 'resolved'],
  resolved: ['in_progress', 'closed'],
  closed: [],
};

// Mirrors server permissions so UI controls match server enforcement.
export function canCreateTicket(role: Role): boolean {
  return role === 'admin' || role === 'agent';
}

export function canAddComment(role: Role): boolean {
  return role === 'admin' || role === 'agent';
}

export function canManageMembers(role: Role): boolean {
  return role === 'admin';
}

export function canUpdateTicket(user: User, ticket: Ticket): boolean {
  if (ticket.status === 'closed') {
    return false;
  }
  if (user.role === 'admin') {
    return true;
  }
  if (user.role === 'agent') {
    return ticket.assigneeId === null || ticket.assigneeId === user.id;
  }
  return false;
}

export function allowedNextStatuses(current: TicketStatus): TicketStatus[] {
  if (current === 'closed') {
    return ['closed'];
  }
  const next = ALLOWED_TRANSITIONS[current] ?? [];
  return [current, ...next];
}
