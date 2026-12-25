import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';
import { LogoLoader } from '../components/LogoLoader';
import type { Role, User } from '../types';

interface MembersPageProps {
  refreshTick: number;
  onNewMember: () => void;
  onSelectMember: (memberId: string) => void;
}

type PendingAction =
  { kind: 'remove'; member: User } | { kind: 'role'; member: User; nextRole: Role } | null;

type MemberSortCol = 'name' | 'email' | 'role';

export function MembersPage({ refreshTick, onNewMember, onSelectMember }: MembersPageProps) {
  const [members, setMembers] = useState<User[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [sortBy, setSortBy] = useState<MemberSortCol>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAction>(null);

  const toggleSort = (col: MemberSortCol) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  const sortIndicator = (col: MemberSortCol): string => {
    if (sortBy !== col) return '↕';
    return sortDir === 'asc' ? '↑' : '↓';
  };

  const normalizedSearch = searchInput.trim().toLowerCase();
  const filteredMembers = normalizedSearch
    ? members.filter(
        (m) =>
          m.name.toLowerCase().includes(normalizedSearch) ||
          m.email.toLowerCase().includes(normalizedSearch) ||
          m.role.toLowerCase().includes(normalizedSearch),
      )
    : members;

  const visibleMembers = [...filteredMembers].sort((a, b) => {
    const cmp = a[sortBy].localeCompare(b[sortBy], undefined, { sensitivity: 'base' });
    return sortDir === 'asc' ? cmp : -cmp;
  });

  const loadMembers = useCallback(async () => {
    setError(null);
    try {
      const result = await api.listMembers();
      setMembers(result.members);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load members');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers, refreshTick]);

  const confirmPending = async () => {
    if (!pending) return;
    setError(null);
    setSaving(true);
    try {
      if (pending.kind === 'remove') {
        await api.removeMember(pending.member.id);
      } else {
        await api.updateMemberRole(pending.member.id, pending.nextRole);
      }
      setPending(null);
      await loadMembers();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : pending.kind === 'remove'
            ? 'Failed to remove member'
            : 'Failed to update role',
      );
      setPending(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section>
      <div className="section-header">
        <h2>Members</h2>
        <button type="button" className="btn" onClick={onNewMember}>
          Add member
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <div className="form-row" style={{ marginBottom: '1rem' }}>
          <label className="search-field">
            Search
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, email, or role..."
            />
          </label>
        </div>

        {loading ? (
          <LogoLoader label="Loading members..." />
        ) : visibleMembers.length === 0 ? (
          <p className="muted">No members match your search.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>
                  <button type="button" className="sort-btn" onClick={() => toggleSort('name')}>
                    Name <span className="sort-icon">{sortIndicator('name')}</span>
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-btn" onClick={() => toggleSort('email')}>
                    Email <span className="sort-icon">{sortIndicator('email')}</span>
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-btn" onClick={() => toggleSort('role')}>
                    Role <span className="sort-icon">{sortIndicator('role')}</span>
                  </button>
                </th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleMembers.map((member) => (
                <tr key={member.id}>
                  <td>
                    <button
                      type="button"
                      className="ticket-link"
                      onClick={() => onSelectMember(member.id)}
                    >
                      {member.name}
                    </button>
                  </td>
                  <td>{member.email}</td>
                  <td>
                    <select
                      value={member.role}
                      disabled={saving}
                      onChange={(e) => {
                        const nextRole = e.target.value as Role;
                        if (nextRole !== member.role) {
                          setPending({ kind: 'role', member, nextRole });
                        }
                      }}
                    >
                      <option value="admin">admin</option>
                      <option value="agent">agent</option>
                      <option value="viewer">viewer</option>
                    </select>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={saving}
                      onClick={() => setPending({ kind: 'remove', member })}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <ConfirmModal
        open={pending !== null}
        title={pending?.kind === 'remove' ? 'Remove member?' : 'Change member role?'}
        message={
          pending?.kind === 'remove'
            ? `Remove ${pending.member.name} (${pending.member.email})? They will be signed out immediately and their non-closed tickets will be unassigned. Their past comments will remain.`
            : pending
              ? `Change ${pending.member.name}'s role from ${pending.member.role} to ${pending.nextRole}? This takes effect immediately.`
              : ''
        }
        confirmLabel={pending?.kind === 'remove' ? 'Remove member' : 'Update role'}
        variant={pending?.kind === 'remove' ? 'danger' : 'primary'}
        busy={saving}
        onCancel={() => setPending(null)}
        onConfirm={() => void confirmPending()}
      />
    </section>
  );
}
