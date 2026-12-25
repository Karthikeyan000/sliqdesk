import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';
import type {
  OrgSettingsHistoryItem,
  OrgSlaPolicy,
  PaginationMeta,
  TicketPriority,
} from '../types';

interface SlaSettingsPageProps {
  onBack: () => void;
}

interface DraftValues {
  firstResponseSlaMinutes: string;
  resolutionSlaMinutes: string;
  frtStopOnInProgress: boolean;
}

export function SlaSettingsPage({ onBack }: SlaSettingsPageProps) {
  const [policies, setPolicies] = useState<OrgSlaPolicy[]>([]);
  const [drafts, setDrafts] = useState<Record<TicketPriority, DraftValues>>({
    urgent: { firstResponseSlaMinutes: '2', resolutionSlaMinutes: '30', frtStopOnInProgress: true },
    high: { firstResponseSlaMinutes: '5', resolutionSlaMinutes: '60', frtStopOnInProgress: true },
    medium: {
      firstResponseSlaMinutes: '30',
      resolutionSlaMinutes: '240',
      frtStopOnInProgress: true,
    },
    low: { firstResponseSlaMinutes: '60', resolutionSlaMinutes: '480', frtStopOnInProgress: true },
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pendingPriority, setPendingPriority] = useState<TicketPriority | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [history, setHistory] = useState<OrgSettingsHistoryItem[]>([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPagination, setHistoryPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: 5,
    total: 0,
    totalPages: 1,
  });

  const loadSettings = useCallback(async () => {
    setError(null);
    try {
      const result = await api.getSettings();
      setPolicies(result.policies);
      setDrafts((prev) => {
        const next = { ...prev };
        for (const p of result.policies) {
          next[p.priority] = {
            firstResponseSlaMinutes: String(p.firstResponseSlaMinutes),
            resolutionSlaMinutes: String(p.resolutionSlaMinutes),
            frtStopOnInProgress: p.frtStopOnInProgress,
          };
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load SLA settings');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async (page: number) => {
    try {
      const result = await api.listSettingsHistory({ page, pageSize: 5 });
      setHistory(result.history);
      setHistoryPagination(result.pagination);
    } catch {
      // Keep current history list if fetch fails transiently.
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    void loadHistory(historyPage);
  }, [loadHistory, historyPage]);

  const updateDraft = <K extends keyof DraftValues>(
    priority: TicketPriority,
    field: K,
    value: DraftValues[K],
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [priority]: {
        ...prev[priority],
        [field]: value,
      },
    }));
  };

  const confirmSave = async () => {
    if (!pendingPriority) return;
    const draft = drafts[pendingPriority];
    setError(null);
    setSavedNotice(null);
    setSaving(true);
    try {
      await api.updateSlaPolicy(pendingPriority, {
        firstResponseSlaMinutes: Number(draft.firstResponseSlaMinutes),
        resolutionSlaMinutes: Number(draft.resolutionSlaMinutes),
        frtStopOnInProgress: draft.frtStopOnInProgress,
      });
      setSavedNotice(`${pendingPriority.toUpperCase()} SLA settings saved.`);
      setPendingPriority(null);
      await loadSettings();
      setHistoryPage(1);
      await loadHistory(1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save SLA settings');
      setPendingPriority(null);
    } finally {
      setSaving(false);
    }
  };

  const pendingDraft = pendingPriority ? drafts[pendingPriority] : null;

  return (
    <section>
      <div className="section-header">
        <h2>SLA Configuration</h2>
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          Back to settings
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {savedNotice && <div className="alert alert-success">{savedNotice}</div>}

      <div className="card">
        <p className="muted" style={{ marginTop: 0 }}>
          Configure First Response and Resolution SLA targets separately for each ticket priority.
        </p>

        {loading ? (
          <p className="muted">Loading settings...</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Priority</th>
                <th>First Response SLA (min)</th>
                <th>Resolution SLA (min)</th>
                <th>Stop FRT on in_progress</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {policies.map((policy) => {
                const draft = drafts[policy.priority];
                const isDirty =
                  Number(draft.firstResponseSlaMinutes) !== policy.firstResponseSlaMinutes ||
                  Number(draft.resolutionSlaMinutes) !== policy.resolutionSlaMinutes ||
                  draft.frtStopOnInProgress !== policy.frtStopOnInProgress;
                return (
                  <tr key={policy.priority}>
                    <td>
                      <span className={`badge badge-priority-${policy.priority}`}>
                        {policy.priority}
                      </span>
                    </td>
                    <td>
                      <input
                        type="number"
                        min={1}
                        max={10080}
                        style={{ width: 110 }}
                        value={draft.firstResponseSlaMinutes}
                        onChange={(e) =>
                          updateDraft(policy.priority, 'firstResponseSlaMinutes', e.target.value)
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min={1}
                        max={43200}
                        style={{ width: 110 }}
                        value={draft.resolutionSlaMinutes}
                        onChange={(e) =>
                          updateDraft(policy.priority, 'resolutionSlaMinutes', e.target.value)
                        }
                      />
                    </td>
                    <td>
                      <label className="checkbox-inline">
                        <input
                          type="checkbox"
                          checked={draft.frtStopOnInProgress}
                          onChange={(e) =>
                            updateDraft(policy.priority, 'frtStopOnInProgress', e.target.checked)
                          }
                        />
                        <span>{draft.frtStopOnInProgress ? 'Yes' : 'No'}</span>
                      </label>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn"
                        disabled={saving || !isDirty}
                        onClick={() => {
                          setError(null);
                          setSavedNotice(null);
                          setPendingPriority(policy.priority);
                        }}
                      >
                        Save
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h3 className="card-title">Change History</h3>
        {history.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            No SLA configuration changes recorded yet.
          </p>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Priority</th>
                  <th>Changed By</th>
                  <th>First Response SLA</th>
                  <th>Resolution SLA</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.id}>
                    <td>{new Date(item.createdAt).toLocaleString()}</td>
                    <td>
                      {item.priority ? (
                        <span className={`badge badge-priority-${item.priority}`}>
                          {item.priority}
                        </span>
                      ) : (
                        <span className="badge">all</span>
                      )}
                    </td>
                    <td>
                      {item.actorName ?? 'System'}
                      {item.actorRole && (
                        <>
                          {' '}
                          <span className="badge">{item.actorRole}</span>
                        </>
                      )}
                    </td>
                    <td>
                      {item.previousFirstResponseSlaMinutes !== null
                        ? `${item.previousFirstResponseSlaMinutes}m → ${item.firstResponseSlaMinutes}m`
                        : `${item.firstResponseSlaMinutes}m`}
                    </td>
                    <td>
                      {item.previousResolutionSlaMinutes !== null
                        ? `${item.previousResolutionSlaMinutes}m → ${item.resolutionSlaMinutes}m`
                        : `${item.resolutionSlaMinutes}m`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="pagination">
              <span>
                Page {historyPagination.page} of {historyPagination.totalPages} (
                {historyPagination.total} total)
              </span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={historyPagination.page <= 1}
                  onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={historyPagination.page >= historyPagination.totalPages}
                  onClick={() => setHistoryPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <ConfirmModal
        open={pendingPriority !== null}
        title={pendingPriority ? `Save ${pendingPriority.toUpperCase()} SLA?` : 'Save SLA?'}
        message={
          pendingPriority && pendingDraft
            ? `Set ${pendingPriority.toUpperCase()} First Response SLA to ${pendingDraft.firstResponseSlaMinutes} minutes and Resolution SLA to ${pendingDraft.resolutionSlaMinutes} minutes?`
            : ''
        }
        confirmLabel="Save"
        busy={saving}
        onCancel={() => setPendingPriority(null)}
        onConfirm={() => void confirmSave()}
      />
    </section>
  );
}
