import { describe, expect, it } from 'vitest';
import { parseRoute, routeToPath } from './router';

describe('router', () => {
  it('parses dashboard and ticket routes', () => {
    expect(parseRoute('/')).toEqual({ page: 'dashboard' });
    expect(parseRoute('/dashboard')).toEqual({ page: 'dashboard' });
    expect(parseRoute('/tickets')).toEqual({ page: 'tickets' });
    expect(parseRoute('/tickets/')).toEqual({ page: 'tickets' });
    expect(parseRoute('/tickets/new')).toEqual({ page: 'ticket-new' });
    expect(parseRoute('/tickets/abc-123')).toEqual({ page: 'ticket-detail', ticketId: 'abc-123' });
  });

  it('parses all member routes', () => {
    expect(parseRoute('/members')).toEqual({ page: 'members' });
    expect(parseRoute('/members/new')).toEqual({ page: 'member-new' });
    expect(parseRoute('/members/user-456')).toEqual({
      page: 'member-detail',
      memberId: 'user-456',
    });
    expect(parseRoute('/settings')).toEqual({ page: 'settings' });
    expect(routeToPath({ page: 'settings' })).toBe('/settings');
    expect(parseRoute('/settings/sla')).toEqual({ page: 'settings-sla' });
    expect(routeToPath({ page: 'settings-sla' })).toBe('/settings/sla');
    expect(parseRoute('/settings/lookups')).toEqual({ page: 'settings-lookups' });
    expect(parseRoute('/settings/lookups/Statuses/new')).toEqual({
      page: 'settings-lookup-new',
      kind: 'statuses',
    });
    expect(parseRoute('/settings/lookups/priorities/urgent')).toEqual({
      page: 'settings-lookup-detail',
      kind: 'priorities',
      key: 'urgent',
    });
    expect(parseRoute('/settings/lookups/roles/new')).toEqual({
      page: 'settings-lookup-new',
      kind: 'roles',
    });
    expect(routeToPath({ page: 'settings-lookup-new', kind: 'statuses' })).toBe(
      '/settings/lookups/statuses/new',
    );
    expect(routeToPath({ page: 'settings-lookup-detail', kind: 'roles', key: 'agent' })).toBe(
      '/settings/lookups/roles/agent',
    );
  });

  it('falls back to dashboard for unknown paths and formats paths consistently', () => {
    expect(parseRoute('/does-not-exist')).toEqual({ page: 'dashboard' });
    expect(routeToPath({ page: 'dashboard' })).toBe('/dashboard');
    expect(routeToPath({ page: 'ticket-new' })).toBe('/tickets/new');
    expect(routeToPath({ page: 'ticket-detail', ticketId: 'abc-123' })).toBe('/tickets/abc-123');
    expect(routeToPath({ page: 'member-new' })).toBe('/members/new');
    expect(routeToPath({ page: 'member-detail', memberId: 'user-456' })).toBe('/members/user-456');
  });
});
