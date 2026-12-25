import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';
import { LogoLoader } from '../components/LogoLoader';
import { useLookups } from '../useLookups';
import type {
  ClockStopStatus,
  OrgClockStopConfig,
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
}

type PendingSave = { kind: 'policy'; priority: TicketPriority } | { kind: 'clock-stop' } | null;

export function SlaSettingsPage({ onBack }: SlaSettingsPageProps) {
  const lookups = useLookups();
  const [policies, setPolicies] = useState<OrgSlaPolicy[]>([]);
  const [drafts, setDrafts] = useState<Record<TicketPriority, DraftValues>>({
    urgent: { firstResponseSlaMinutes: '2', resolutionSlaMinutes: '30' },
    high: { firstResponseSlaMinutes: '5', resolutionSlaMinutes: '60' },
    medium: { firstResponseSlaMinutes: '30', resolutionSlaMinutes: '240' },
    low: { firstResponseSlaMinutes: '60', resolutionSlaMinutes: '480' },
  });

  const [clockStop, setClockStop] = useState<OrgClockStopConfig>({
    frtStopStatus: 'in_progress',
    resolutionStopStatus: 'resolved',
  });
  const [clockStopDraft, setClockStopDraft] = useState<OrgClockStopConfig>({
    frtStopStatus: 'in_progress',
    resolutionStopStatus: 'resolved',
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<PendingSave>(null);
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
      setClockStop(result.clockStop);
      setClockStopDraft(result.clockStop);
      setDrafts((prev) => {
        const next = { ...prev };
        for (const p of result.policies) {
          next[p.priority] = {
            firstResponseSlaMinutes: String(p.firstResponseSlaMinutes),
            resolutionSlaMinutes: String(p.resolutionSlaMinutes),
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

  const updateDraft = (priority: TicketPriority, field: keyof DraftValues, value: string) => {
    setDrafts((prev) => ({
      ...prev,
      [priority]: {
        ...prev[priority],
        [field]: value,
      },
    }));
  };

  const confirmSave = async () => {
    if (!pending) return;
    setError(null);
    setSavedNotice(null);
    setSaving(true);
    try {
      if (pending.kind === 'policy') {
        const draft = drafts[pending.priority];
        if (!draft) {
          setPending(null);
          return;
        }
        await api.updateSlaPolicy(pending.priority, {
          firstResponseSlaMinutes: Number(draft.firstResponseSlaMinutes),
          resolutionSlaMinutes: Number(draft.resolutionSlaMinutes),
        });
        setSavedNotice(`${pending.priority.toUpperCase()} SLA settings saved.`);
        setHistoryPage(1);
        await loadHistory(1);
      } else {
        const result = await api.updateClockStop(clockStopDraft);
        setClockStop(result.clockStop);
        setClockStopDraft(result.clockStop);
        setSavedNotice('Clock stop configuration saved.');
        setHistoryPage(1);
        await loadHistory(1);
      }
      setPending(null);
      await loadSettings();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save SLA settings');
      setPending(null);
    } finally {
      setSaving(false);
    }
  };

  const isClockStopDirty =
    clockStopDraft.frtStopStatus !== clockStop.frtStopStatus ||
    clockStopDraft.resolutionStopStatus !== clockStop.resolutionStopStatus;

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
          <LogoLoader label="Loading SLA settings..." />
        ) : (
          <table>
            <thead>
              <tr>
                <th>Priority</th>
                <th>First Response SLA (min)</th>
                <th>Resolution SLA (min)</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {policies.map((policy) => {
                const draft = drafts[policy.priority] ?? {
                  firstResponseSlaMinutes: String(policy.firstResponseSlaMinutes),
                  resolutionSlaMinutes: String(policy.resolutionSlaMinutes),
                };
                const isDirty =
                  Number(draft.firstResponseSlaMinutes) !== policy.firstResponseSlaMinutes ||
                  Number(draft.resolutionSlaMinutes) !== policy.resolutionSlaMinutes;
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
                        style={{ width: 120 }}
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
                        style={{ width: 120 }}
                        value={draft.resolutionSlaMinutes}
                        onChange={(e) =>
                          updateDraft(policy.priority, 'resolutionSlaMinutes', e.target.value)
                        }
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn"
                        disabled={saving || !isDirty}
                        onClick={() => {
                          setError(null);
                          setSavedNotice(null);
                          setPending({ kind: 'policy', priority: policy.priority });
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
        <h3 className="card-title">Clock Stop Configuration</h3>
        <p className="muted" style={{ marginTop: 0 }}>
          Choose the ticket status at which each SLA clock stops running.
        </p>

        <div className="form-row">
          <label>
            FRT Clock Stops At
            <select
              disabled={loading || saving}
              value={clockStopDraft.frtStopStatus}
              onChange={(e) =>
                setClockStopDraft((prev) => ({
                  ...prev,
                  frtStopStatus: e.target.value as ClockStopStatus,
                }))
              }
            >
              {lookups.statuses
                .filter((s) => s.key !== 'open')
                .map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
            </select>
          </label>

          <label>
            Resolution Clock Stops At
            <select
              disabled={loading || saving}
              value={clockStopDraft.resolutionStopStatus}
              onChange={(e) =>
                setClockStopDraft((prev) => ({
                  ...prev,
                  resolutionStopStatus: e.target.value as ClockStopStatus,
                }))
              }
            >
              {lookups.statuses
                .filter((s) => s.key !== 'open')
                .map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
            </select>
          </label>

          <button
            type="button"
            className="btn"
            disabled={loading || saving || !isClockStopDirty}
            onClick={() => {
              setError(null);
              setSavedNotice(null);
              setPending({ kind: 'clock-stop' });
            }}
          >
            Save
          </button>
        </div>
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
                      {item.changeType === 'clock_stop' ? (
                        <span className="badge badge-role">clock stop</span>
                      ) : item.priority ? (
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
                      {item.changeType === 'clock_stop'
                        ? item.previousFrtStopStatus && item.frtStopStatus
                          ? `Stop: ${item.previousFrtStopStatus} → ${item.frtStopStatus}`
                          : '—'
                        : item.previousFirstResponseSlaMinutes !== null
                          ? `${item.previousFirstResponseSlaMinutes}m → ${item.firstResponseSlaMinutes}m`
                          : `${item.firstResponseSlaMinutes}m`}
                    </td>
                    <td>
                      {item.changeType === 'clock_stop'
                        ? item.previousResolutionStopStatus && item.resolutionStopStatus
                          ? `Stop: ${item.previousResolutionStopStatus} → ${item.resolutionStopStatus}`
                          : '—'
                        : item.previousResolutionSlaMinutes !== null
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
        open={pending !== null}
        title={
          pending?.kind === 'policy'
            ? `Save ${pending.priority.toUpperCase()} SLA?`
            : 'Save Clock Stop Configuration?'
        }
        message={
          pending?.kind === 'policy'
            ? `Set ${pending.priority.toUpperCase()} First Response SLA to ${drafts[pending.priority]?.firstResponseSlaMinutes ?? ''} minutes and Resolution SLA to ${drafts[pending.priority]?.resolutionSlaMinutes ?? ''} minutes?`
            : `Stop FRT clock at ${clockStopDraft.frtStopStatus} and Resolution clock at ${clockStopDraft.resolutionStopStatus}?`
        }
        confirmLabel="Save"
        busy={saving}
        onCancel={() => setPending(null)}
        onConfirm={() => void confirmSave()}
      />
    </section>
  );
}
