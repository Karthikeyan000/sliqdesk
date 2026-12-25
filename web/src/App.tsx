import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { CollapseIcon, DashboardIcon, MembersIcon, SdLogo, TicketsIcon } from './components/Icons';
import { ProfileMenu } from './components/ProfileMenu';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { MemberDetailPage } from './pages/MemberDetailPage';
import { MembersPage } from './pages/MembersPage';
import { NewMemberPage } from './pages/NewMemberPage';
import { NewTicketPage } from './pages/NewTicketPage';
import { TicketDetailPage } from './pages/TicketDetailPage';
import { TicketsPage } from './pages/TicketsPage';
import { canManageMembers } from './permissions';
import { navigateTo, parseRoute, routeToPath, type AppRoute } from './router';
import type { SseEventPayload, User } from './types';
import { useEventStream } from './useEventStream';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [route, setRoute] = useState<AppRoute>(() => parseRoute(window.location.pathname));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [ticketRefreshTick, setTicketRefreshTick] = useState(0);
  const [memberRefreshTick, setMemberRefreshTick] = useState(0);
  const [slaNotice, setSlaNotice] = useState<{ ticketId: string } | null>(null);

  useEffect(() => {
    const syncRoute = () => {
      setRoute(parseRoute(window.location.pathname));
    };
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

  const go = useCallback((next: AppRoute, replace = false) => {
    navigateTo(routeToPath(next), replace);
  }, []);

  const loadMe = useCallback(async () => {
    try {
      const result = await api.me();
      setUser(result.user);
    } catch {
      setUser(null);
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  useEffect(() => {
    if (!user) {
      return;
    }
    const isMembersRoute =
      route.page === 'members' || route.page === 'member-new' || route.page === 'member-detail';
    if (isMembersRoute && !canManageMembers(user.role)) {
      go({ page: 'tickets' }, true);
    }
  }, [user, route.page, go]);

  const handleEvent = useCallback(
    (event: SseEventPayload) => {
      if (event.type === 'reconnected') {
        setTicketRefreshTick((n) => n + 1);
        setMemberRefreshTick((n) => n + 1);
        void loadMe();
        return;
      }

      if (
        event.type === 'ticket.created' ||
        event.type === 'ticket.updated' ||
        event.type === 'comment.created'
      ) {
        setTicketRefreshTick((n) => n + 1);
        return;
      }

      if (event.type === 'ticket.overdue') {
        setTicketRefreshTick((n) => n + 1);
        if (event.ticketId) {
          setSlaNotice({ ticketId: event.ticketId });
        }
        return;
      }

      if (event.type === 'member.updated' || event.type === 'member.removed') {
        setMemberRefreshTick((n) => n + 1);
        void loadMe();
      }
    },
    [loadMe],
  );

  useEventStream(user !== null, handleEvent);

  const handleLogout = async () => {
    try {
      await api.logout();
    } finally {
      setUser(null);
      setSlaNotice(null);
      go({ page: 'dashboard' }, true);
    }
  };

  if (checkingAuth) {
    return (
      <main className="container">
        <p className="muted">Loading SliqDesk...</p>
      </main>
    );
  }

  if (!user) {
    return (
      <AuthPage
        onAuthenticated={(authenticatedUser) => {
          setUser(authenticatedUser);
          if (window.location.pathname === '/') {
            go({ page: 'dashboard' }, true);
          }
        }}
      />
    );
  }

  const isDashboardNavActive = route.page === 'dashboard';
  const isTicketsNavActive =
    route.page === 'tickets' || route.page === 'ticket-new' || route.page === 'ticket-detail';
  const isMembersNavActive =
    route.page === 'members' || route.page === 'member-new' || route.page === 'member-detail';

  return (
    <div className="app-shell">
      <aside
        className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}
        aria-label="Primary navigation"
      >
        <div className="sidebar-header">
          <button
            type="button"
            className="sidebar-brand"
            title="SliqDesk"
            onClick={() => go({ page: 'tickets' })}
          >
            <SdLogo size={32} />
            {!sidebarCollapsed && (
              <span className="sidebar-brand-text">
                Sliq<span>Desk</span>
              </span>
            )}
          </button>
          <button
            type="button"
            className="sidebar-toggle"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setSidebarCollapsed((prev) => !prev)}
          >
            <CollapseIcon collapsed={sidebarCollapsed} />
          </button>
        </div>

        <nav className="sidebar-nav">
          <button
            type="button"
            className={`sidebar-item ${isDashboardNavActive ? 'active' : ''}`}
            title="Dashboard"
            onClick={() => go({ page: 'dashboard' })}
          >
            <span className="sidebar-icon">
              <DashboardIcon />
            </span>
            {!sidebarCollapsed && <span className="sidebar-label">Dashboard</span>}
          </button>

          <button
            type="button"
            className={`sidebar-item ${isTicketsNavActive ? 'active' : ''}`}
            title="Tickets"
            onClick={() => go({ page: 'tickets' })}
          >
            <span className="sidebar-icon">
              <TicketsIcon />
            </span>
            {!sidebarCollapsed && <span className="sidebar-label">Tickets</span>}
          </button>

          {canManageMembers(user.role) && (
            <button
              type="button"
              className={`sidebar-item ${isMembersNavActive ? 'active' : ''}`}
              title="Members"
              onClick={() => go({ page: 'members' })}
            >
              <span className="sidebar-icon">
                <MembersIcon />
              </span>
              {!sidebarCollapsed && <span className="sidebar-label">Members</span>}
            </button>
          )}
        </nav>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-title">{user.orgName ?? 'Organization'}</div>
          <ProfileMenu user={user} onLogout={() => void handleLogout()} />
        </header>

        <main className="container">
          {slaNotice && (
            <div className="alert alert-sla">
              <span>
                <strong>SLA Alert:</strong> A ticket in your organization is now overdue.
              </span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-accent"
                  onClick={() => {
                    go({ page: 'ticket-detail', ticketId: slaNotice.ticketId });
                    setSlaNotice(null);
                  }}
                >
                  View ticket
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setSlaNotice(null)}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {route.page === 'dashboard' && (
            <DashboardPage user={user} refreshTick={ticketRefreshTick} />
          )}

          {route.page === 'tickets' && (
            <TicketsPage
              user={user}
              refreshTick={ticketRefreshTick}
              onNewTicket={() => go({ page: 'ticket-new' })}
              onSelectTicket={(ticketId) => go({ page: 'ticket-detail', ticketId })}
            />
          )}

          {route.page === 'ticket-new' && (
            <NewTicketPage
              user={user}
              onCancel={() => go({ page: 'tickets' })}
              onCreated={(ticketId) => go({ page: 'ticket-detail', ticketId })}
            />
          )}

          {route.page === 'ticket-detail' && (
            <TicketDetailPage
              user={user}
              ticketId={route.ticketId}
              refreshTick={ticketRefreshTick}
              onBack={() => go({ page: 'tickets' })}
            />
          )}

          {route.page === 'members' && canManageMembers(user.role) && (
            <MembersPage
              refreshTick={memberRefreshTick}
              onNewMember={() => go({ page: 'member-new' })}
              onSelectMember={(memberId) => go({ page: 'member-detail', memberId })}
            />
          )}

          {route.page === 'member-new' && canManageMembers(user.role) && (
            <NewMemberPage
              onCancel={() => go({ page: 'members' })}
              onCreated={(memberId) => go({ page: 'member-detail', memberId })}
            />
          )}

          {route.page === 'member-detail' && canManageMembers(user.role) && (
            <MemberDetailPage
              memberId={route.memberId}
              refreshTick={memberRefreshTick}
              onBack={() => go({ page: 'members' })}
              onRemoved={() => go({ page: 'members' })}
            />
          )}
        </main>
      </div>
    </div>
  );
}
