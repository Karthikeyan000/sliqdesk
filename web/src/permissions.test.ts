import { describe, expect, it } from 'vitest';
import {
  allowedNextStatuses,
  canAddComment,
  canCreateTicket,
  canManageMembers,
  canUpdateTicket,
} from './permissions';
import type { Ticket, User } from './types';

function makeUser(role: User['role'], id = 'u-1'): User {
  return { id, orgId: 'org-1', email: 'u@example.com', name: 'User', role };
}

function makeTicket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: 't-1',
    orgId: 'org-1',
    title: 'Issue',
    description: 'Details',
    status: 'open',
    priority: 'medium',
    assigneeId: null,
    assigneeName: null,
    createdBy: 'u-1',
    createdByName: 'User',
    slaDueAt: null,
    resolutionDueAt: null,
    resolutionSlaMinutes: 60,
    resolvedAt: null,
    overdueAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('web permissions helpers', () => {
  it('mirrors role permissions for UI controls', () => {
    expect(canCreateTicket('admin')).toBe(true);
    expect(canCreateTicket('agent')).toBe(true);
    expect(canCreateTicket('viewer')).toBe(false);

    expect(canAddComment('admin')).toBe(true);
    expect(canAddComment('agent')).toBe(true);
    expect(canAddComment('viewer')).toBe(false);

    expect(canManageMembers('admin')).toBe(true);
    expect(canManageMembers('agent')).toBe(false);
    expect(canManageMembers('viewer')).toBe(false);
  });

  it('enforces agent ownership and closed-ticket lock in UI', () => {
    expect(canUpdateTicket(makeUser('admin'), makeTicket({ assigneeId: 'other' }))).toBe(true);
    expect(canUpdateTicket(makeUser('admin'), makeTicket({ status: 'closed' }))).toBe(false);
    expect(canUpdateTicket(makeUser('agent', 'a-1'), makeTicket({ assigneeId: null }))).toBe(true);
    expect(canUpdateTicket(makeUser('agent', 'a-1'), makeTicket({ assigneeId: 'a-1' }))).toBe(true);
    expect(canUpdateTicket(makeUser('agent', 'a-1'), makeTicket({ assigneeId: 'a-2' }))).toBe(
      false,
    );
    expect(canUpdateTicket(makeUser('viewer'), makeTicket())).toBe(false);
  });

  it('lists only valid next statuses', () => {
    expect(allowedNextStatuses('open')).toEqual(['open', 'in_progress', 'resolved', 'closed']);
    expect(allowedNextStatuses('in_progress')).toEqual(['in_progress', 'open', 'resolved']);
    expect(allowedNextStatuses('resolved')).toEqual(['resolved', 'in_progress', 'closed']);
    expect(allowedNextStatuses('closed')).toEqual(['closed']);
  });
});
