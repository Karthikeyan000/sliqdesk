import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';

interface SlaSettingsPageProps {
  onBack: () => void;
}

export function SlaSettingsPage({ onBack }: SlaSettingsPageProps) {
  const [firstResponseMinutes, setFirstResponseMinutes] = useState('2');
  const [resolutionMinutes, setResolutionMinutes] = useState('60');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const loadSettings = useCallback(async () => {
    setError(null);
    try {
      const result = await api.getSettings();
      setFirstResponseMinutes(String(result.settings.firstResponseSlaMinutes));
      setResolutionMinutes(String(result.settings.resolutionSlaMinutes));
      setUpdatedAt(result.settings.updatedAt);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSubmit = (evt: FormEvent) => {
    evt.preventDefault();
    setError(null);
    setSavedNotice(false);
    setConfirmOpen(true);
  };

  const confirmSave = async () => {
    setError(null);
    setSaving(true);
    try {
      const result = await api.updateSettings({
        firstResponseSlaMinutes: Number(firstResponseMinutes),
        resolutionSlaMinutes: Number(resolutionMinutes),
      });
      setFirstResponseMinutes(String(result.settings.firstResponseSlaMinutes));
      setResolutionMinutes(String(result.settings.resolutionSlaMinutes));
      setUpdatedAt(result.settings.updatedAt);
      setConfirmOpen(false);
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save settings');
      setConfirmOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section>
      <div className="section-header">
        <h2>SLA Configuration</h2>
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          Back to settings
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {savedNotice && (
        <div className="alert alert-success">SLA settings saved for this organization.</div>
      )}

      <div className="card">
        <p className="muted" style={{ marginTop: 0 }}>
          Configure SLA targets used for new and escalated <strong>high</strong> /{' '}
          <strong>urgent</strong> tickets in your organization.
        </p>

        {loading ? (
          <p className="muted">Loading settings...</p>
        ) : (
          <form className="form-grid" onSubmit={handleSubmit} style={{ maxWidth: 420 }}>
            <label>
              First Response SLA (minutes)
              <input
                type="number"
                required
                min={1}
                max={10080}
                value={firstResponseMinutes}
                onChange={(e) => setFirstResponseMinutes(e.target.value)}
              />
              <span className="muted">
                Time allowed before the first Admin or Agent comment on a high/urgent ticket.
              </span>
            </label>

            <label>
              Resolution SLA (minutes)
              <input
                type="number"
                required
                min={1}
                max={43200}
                value={resolutionMinutes}
                onChange={(e) => setResolutionMinutes(e.target.value)}
              />
              <span className="muted">
                Target total time to resolve or close a high/urgent ticket.
              </span>
            </label>

            <div className="form-row">
              <button className="btn" type="submit" disabled={saving}>
                Save SLA settings
              </button>
            </div>

            {updatedAt && (
              <p className="muted" style={{ marginBottom: 0 }}>
                Last updated: {new Date(updatedAt).toLocaleString()}
              </p>
            )}
          </form>
        )}
      </div>

      <ConfirmModal
        open={confirmOpen}
        title="Save SLA settings?"
        message={`Set First Response SLA to ${firstResponseMinutes} minutes and Resolution SLA to ${resolutionMinutes} minutes for this organization?`}
        confirmLabel="Save settings"
        busy={saving}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmSave()}
      />
    </section>
  );
}
