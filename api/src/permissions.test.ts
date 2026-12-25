import { describe, expect, it } from 'vitest';
import {
  canAddComment,
  canBeAssignee,
  canCreateTicket,
  canManageMembers,
  canUpdateTicket,
  canViewTickets,
} from './permissions.js';

describe('permissions matrix', () => {
  it('allows all roles to view tickets', () => {
    expect(canViewTickets('admin')).toBe(true);
    expect(canViewTickets('agent')).toBe(true);
    expect(canViewTickets('viewer')).toBe(true);
  });

  it('allows only admin and agent to create tickets and add comments', () => {
    expect(canCreateTicket('admin')).toBe(true);
    expect(canCreateTicket('agent')).toBe(true);
    expect(canCreateTicket('viewer')).toBe(false);

    expect(canAddComment('admin')).toBe(true);
    expect(canAddComment('agent')).toBe(true);
    expect(canAddComment('viewer')).toBe(false);
  });

  it('enforces update ticket ownership rule for agents', () => {
    const admin = { userId: 'admin-1', role: 'admin' as const };
    const agent = { userId: 'agent-1', role: 'agent' as const };
    const viewer = { userId: 'viewer-1', role: 'viewer' as const };

    const unassigned = { assigneeId: null };
    const ownTicket = { assigneeId: 'agent-1' };
    const otherTicket = { assigneeId: 'agent-2' };

    expect(canUpdateTicket(admin, unassigned)).toBe(true);
    expect(canUpdateTicket(admin, ownTicket)).toBe(true);
    expect(canUpdateTicket(admin, otherTicket)).toBe(true);

    expect(canUpdateTicket(agent, unassigned)).toBe(true);
    expect(canUpdateTicket(agent, ownTicket)).toBe(true);
    expect(canUpdateTicket(agent, otherTicket)).toBe(false);

    expect(canUpdateTicket(viewer, unassigned)).toBe(false);
    expect(canUpdateTicket(viewer, ownTicket)).toBe(false);
    expect(canUpdateTicket(viewer, otherTicket)).toBe(false);
  });

  it('allows only admin to manage members', () => {
    expect(canManageMembers('admin')).toBe(true);
    expect(canManageMembers('agent')).toBe(false);
    expect(canManageMembers('viewer')).toBe(false);
  });

  it('disallows viewer as ticket assignee', () => {
    expect(canBeAssignee('admin')).toBe(true);
    expect(canBeAssignee('agent')).toBe(true);
    expect(canBeAssignee('viewer')).toBe(false);
  });
});
