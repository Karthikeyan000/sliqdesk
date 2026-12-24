import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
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

  return (
    <>
      <header className="topbar">
        <button type="button" className="topbar-brand" onClick={() => setView({ page: 'tickets' })}>
          Sliq<span>Desk</span>
        </button>

        <nav className="topbar-nav">
          <button
            type="button"
            className={`nav-btn ${view.page === 'tickets' || view.page === 'ticket' ? 'active' : ''}`}
            onClick={() => setView({ page: 'tickets' })}
          >
            Tickets
          </button>
          {canManageMembers(user.role) && (
            <button
              type="button"
              className={`nav-btn ${view.page === 'members' ? 'active' : ''}`}
              onClick={() => setView({ page: 'members' })}
            >
              Members
            </button>
          )}
        </nav>

        <div className="topbar-meta">
          <span>{user.name}</span>
          <span className="badge badge-role">{user.role}</span>
          <button type="button" className="nav-btn" onClick={() => void handleLogout()}>
            Log out
          </button>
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
    </>
  );
}
