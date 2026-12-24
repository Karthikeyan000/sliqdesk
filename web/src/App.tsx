import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { CollapseIcon, LogoutIcon, MembersIcon, SdLogo, TicketsIcon } from './components/Icons';
import { AuthPage } from './pages/AuthPage';
import { MembersPage } from './pages/MembersPage';
import { TicketDetailPage } from './pages/TicketDetailPage';
import { TicketsPage } from './pages/TicketsPage';
import { canManageMembers } from './permissions';
import type { SseEventPayload, User } from './types';
import { useEventStream } from './useEventStream';

type View = { page: 'tickets' } | { page: 'ticket'; ticketId: string } | { page: 'members' };

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [view, setView] = useState<View>({ page: 'tickets' });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [ticketRefreshTick, setTicketRefreshTick] = useState(0);
  const [memberRefreshTick, setMemberRefreshTick] = useState(0);
  const [slaNotice, setSlaNotice] = useState<{ ticketId: string } | null>(null);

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
      setView({ page: 'tickets' });
      setSlaNotice(null);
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
          setView({ page: 'tickets' });
        }}
      />
    );
  }

  const pageTitle = view.page === 'members' ? 'Members' : 'Tickets';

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
            onClick={() => setView({ page: 'tickets' })}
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
            className={`sidebar-item ${view.page === 'tickets' || view.page === 'ticket' ? 'active' : ''}`}
            title="Tickets"
            onClick={() => setView({ page: 'tickets' })}
          >
            <span className="sidebar-icon">
              <TicketsIcon />
            </span>
            {!sidebarCollapsed && <span className="sidebar-label">Tickets</span>}
          </button>

          {canManageMembers(user.role) && (
            <button
              type="button"
              className={`sidebar-item ${view.page === 'members' ? 'active' : ''}`}
              title="Members"
              onClick={() => setView({ page: 'members' })}
            >
              <span className="sidebar-icon">
                <MembersIcon />
              </span>
              {!sidebarCollapsed && <span className="sidebar-label">Members</span>}
            </button>
          )}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-item sidebar-logout"
            title="Log out"
            onClick={() => void handleLogout()}
          >
            <span className="sidebar-icon">
              <LogoutIcon />
            </span>
            {!sidebarCollapsed && <span className="sidebar-label">Log out</span>}
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-title">{pageTitle}</div>
          <div className="topbar-meta">
            <span>{user.name}</span>
            <span className="badge badge-role">{user.role}</span>
          </div>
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
                    setView({ page: 'ticket', ticketId: slaNotice.ticketId });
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

          {view.page === 'tickets' && (
            <TicketsPage
              user={user}
              refreshTick={ticketRefreshTick}
              onSelectTicket={(ticketId) => setView({ page: 'ticket', ticketId })}
            />
          )}

          {view.page === 'ticket' && (
            <TicketDetailPage
              user={user}
              ticketId={view.ticketId}
              refreshTick={ticketRefreshTick}
              onBack={() => setView({ page: 'tickets' })}
            />
          )}

          {view.page === 'members' && canManageMembers(user.role) && (
            <MembersPage refreshTick={memberRefreshTick} />
          )}
        </main>
      </div>
    </div>
  );
}
