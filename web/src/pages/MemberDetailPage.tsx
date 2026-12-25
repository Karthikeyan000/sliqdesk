import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import type { Role, User } from '../types';

interface MemberDetailPageProps {
  memberId: string;
  refreshTick: number;
  onBack: () => void;
  onRemoved: () => void;
}

export function MemberDetailPage({
  memberId,
  refreshTick,
  onBack,
  onRemoved,
}: MemberDetailPageProps) {
  const [member, setMember] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const handleRoleChange = async (nextRole: Role) => {
    if (!member) return;
    setError(null);
    setSaving(true);
    try {
      const result = await api.updateMemberRole(member.id, nextRole);
      setMember(result.member);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update role');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!member) return;
    setError(null);
    setSaving(true);
    try {
      await api.removeMember(member.id);
      onRemoved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove member');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="muted">Loading member...</p>;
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
                  onChange={(e) => void handleRoleChange(e.target.value as Role)}
                >
                  <option value="admin">admin</option>
                  <option value="agent">agent</option>
                  <option value="viewer">viewer</option>
                </select>
              </label>
              <button
                type="button"
                className="btn btn-danger"
                disabled={saving}
                onClick={() => void handleRemove()}
              >
                {saving ? 'Updating...' : 'Remove member'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
