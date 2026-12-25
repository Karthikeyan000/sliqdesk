import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';
import { LogoLoader } from '../components/LogoLoader';
import type { Role, User } from '../types';
import { useLookups } from '../useLookups';

interface MemberDetailPageProps {
  memberId: string;
  refreshTick: number;
  onBack: () => void;
  onRemoved: () => void;
}

type PendingAction = { kind: 'remove' } | { kind: 'role'; nextRole: Role } | null;

export function MemberDetailPage({
  memberId,
  refreshTick,
  onBack,
  onRemoved,
}: MemberDetailPageProps) {
  const lookups = useLookups();
  const [member, setMember] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAction>(null);

  const loadMember = useCallback(async () => {
    setError(null);
    try {
      const result = await api.listMembers();
      const found = result.members.find((m) => m.id === memberId) ?? null;
      setMember(found);
      if (!found) {
        setError('Member not found');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load member');
    } finally {
      setLoading(false);
    }
  }, [memberId]);

  useEffect(() => {
    void loadMember();
  }, [loadMember, refreshTick]);

  const confirmPending = async () => {
    if (!member || !pending) return;
    setError(null);
    setSaving(true);
    try {
      if (pending.kind === 'remove') {
        await api.removeMember(member.id);
        setPending(null);
        onRemoved();
      } else {
        const result = await api.updateMemberRole(member.id, pending.nextRole);
        setMember(result.member);
        setPending(null);
      }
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

  if (loading) {
    return <LogoLoader label="Loading member..." />;
  }

  return (
    <section>
      <div className="section-header">
        <h2>{member ? member.name : 'Member'}</h2>
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          Back to members
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {member && (
        <div className="card">
          <div className="form-grid">
            <div>
              <div className="muted">Name</div>
              <div style={{ fontWeight: 600 }}>{member.name}</div>
            </div>
            <div>
              <div className="muted">Email</div>
              <div>{member.email}</div>
            </div>
            <div className="form-row">
              <label>
                Role
                <select
                  disabled={saving}
                  value={member.role}
                  onChange={(e) => {
                    const nextRole = e.target.value as Role;
                    if (nextRole !== member.role) {
                      setPending({ kind: 'role', nextRole });
                    }
                  }}
                >
                  {lookups.roles.map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn btn-danger"
                disabled={saving}
                onClick={() => setPending({ kind: 'remove' })}
              >
                {saving ? 'Updating...' : 'Remove member'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={pending !== null && member !== null}
        title={pending?.kind === 'remove' ? 'Remove member?' : 'Change member role?'}
        message={
          pending?.kind === 'remove' && member
            ? `Remove ${member.name} (${member.email})? They will be signed out immediately and their non-closed tickets will be unassigned. Their past comments will remain.`
            : pending?.kind === 'role' && member
              ? `Change ${member.name}'s role from ${member.role} to ${pending.nextRole}? This takes effect immediately.`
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
