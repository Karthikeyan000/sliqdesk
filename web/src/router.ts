export type AppRoute =
  | { page: 'dashboard' }
  | { page: 'tickets' }
  | { page: 'ticket-new' }
  | { page: 'ticket-detail'; ticketId: string }
  | { page: 'members' }
  | { page: 'member-new' }
  | { page: 'member-detail'; memberId: string };

export function parseRoute(pathname: string): AppRoute {
  const cleaned = pathname.replace(/\/+$/, '') || '/';
  const parts = cleaned.split('/').filter(Boolean);

  if (parts.length === 0 || (parts.length === 1 && parts[0] === 'dashboard')) {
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
