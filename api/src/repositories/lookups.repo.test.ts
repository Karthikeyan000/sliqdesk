import { describe, expect, it } from 'vitest';
import { formatUsageWarning, isProtectedLookupKey, normalizeLookupKey } from './lookups.repo.js';

describe('lookups helpers', () => {
  it('normalizes labels into snake_case keys', () => {
    expect(normalizeLookupKey('On Hold')).toBe('on_hold');
    expect(normalizeLookupKey('  Tier-2 Support!  ')).toBe('tier_2_support');
    expect(normalizeLookupKey('Urgent')).toBe('urgent');
  });

  it('formats clear delete-in-use warnings with exact counts', () => {
    expect(
      formatUsageWarning('status', 'in_progress', [
        { place: 'ticket', count: 3 },
        { place: 'SLA clock-stop rule', count: 1 },
      ]),
    ).toBe(
      'Cannot delete status "in_progress" because it is already used in 3 tickets and 1 SLA clock-stop rule.',
    );

    expect(formatUsageWarning('role', 'agent', [{ place: 'member', count: 1 }])).toBe(
      'Cannot delete role "agent" because it is already used in 1 member.',
    );
  });

  it('protects core workflow and admin keys', () => {
    expect(isProtectedLookupKey('statuses', 'open')).toBe(true);
    expect(isProtectedLookupKey('statuses', 'closed')).toBe(true);
    expect(isProtectedLookupKey('statuses', 'on_hold')).toBe(false);
    expect(isProtectedLookupKey('roles', 'admin')).toBe(true);
    expect(isProtectedLookupKey('roles', 'agent')).toBe(false);
    expect(isProtectedLookupKey('priorities', 'urgent')).toBe(false);
  });
});
