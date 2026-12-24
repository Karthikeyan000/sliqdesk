import type { Role } from './types.js';

export interface TicketAccessTarget {
  assigneeId: string | null;
}

export interface ActorIdentity {
  userId: string;
  role: Role;
}

export function canViewTickets(role: Role): boolean {
  return role === 'admin' || role === 'agent' || role === 'viewer';
}

export function canCreateTicket(role: Role): boolean {
  return role === 'admin' || role === 'agent';
}

export function canAddComment(role: Role): boolean {
  return role === 'admin' || role === 'agent';
}

export function canUpdateTicket(actor: ActorIdentity, ticket: TicketAccessTarget): boolean {
  if (actor.role === 'admin') {
    return true;
  }
  if (actor.role === 'agent') {
    return ticket.assigneeId === null || ticket.assigneeId === actor.userId;
  }
  return false;
}

export function canManageMembers(role: Role): boolean {
  return role === 'admin';
}

export function canBeAssignee(role: Role): boolean {
  return role === 'admin' || role === 'agent';
}
