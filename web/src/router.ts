export type AppRoute =
  | { page: 'dashboard' }
  | { page: 'tickets' }
  | { page: 'ticket-new' }
  | { page: 'ticket-detail'; ticketId: string }
  | { page: 'members' }
  | { page: 'member-new' }
  | { page: 'member-detail'; memberId: string }
  | { page: 'settings' }
  | { page: 'settings-sla' }
  | { page: 'settings-lookups' };

export function parseRoute(pathname: string): AppRoute {
  const cleaned = pathname.replace(/\/+$/, '') || '/';
  const parts = cleaned.split('/').filter(Boolean);

  if (parts.length === 0 || (parts.length === 1 && parts[0] === 'dashboard')) {
    if (parts.length === 1 && parts[0] === 'settings') {
      return { page: 'settings' };
    }

    return { page: 'dashboard' };
  }

  if (parts.length === 1 && parts[0] === 'tickets') {
    return { page: 'tickets' };
  }

  if (parts[0] === 'tickets' && parts.length === 2) {
    const segment = parts[1] ?? '';
    if (segment === 'new') {
      return { page: 'ticket-new' };
    }
    return { page: 'ticket-detail', ticketId: decodeURIComponent(segment) };
  }

  if (parts[0] === 'members') {
    if (parts.length === 1) {
      return { page: 'members' };
    }
    if (parts.length === 2) {
      const segment = parts[1] ?? '';
      if (segment === 'new') {
        return { page: 'member-new' };
      }
      return { page: 'member-detail', memberId: decodeURIComponent(segment) };
    }
  }

  if (parts[0] === 'settings') {
    if (parts.length === 1) {
      return { page: 'settings' };
    }
    if (parts.length === 2 && parts[1] === 'sla') {
      return { page: 'settings-sla' };
    }
    if (parts.length === 2 && parts[1] === 'lookups') {
      return { page: 'settings-lookups' };
    }
  }

  return { page: 'dashboard' };
}

export function routeToPath(route: AppRoute): string {
  switch (route.page) {
    case 'dashboard':
      return '/dashboard';
    case 'tickets':
      return '/tickets';
    case 'ticket-new':
      return '/tickets/new';
    case 'ticket-detail':
      return `/tickets/${encodeURIComponent(route.ticketId)}`;
    case 'members':
      return '/members';
    case 'member-new':
      return '/members/new';
    case 'member-detail':
      return `/members/${encodeURIComponent(route.memberId)}`;
    case 'settings':
      return '/settings';
    case 'settings-sla':
      return '/settings/sla';
    case 'settings-lookups':
      return '/settings/lookups';
  }
}

export function navigateTo(path: string, replace = false): void {
  if (replace) {
    window.history.replaceState({}, '', path);
  } else {
    window.history.pushState({}, '', path);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}
