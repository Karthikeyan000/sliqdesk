import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { LogoLoader } from '../components/LogoLoader';
import { canManageMembers } from '../permissions';
import type { DashboardData, User } from '../types';

interface DashboardPageProps {
  user: User;
  refreshTick: number;
}

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function MonthlyResolutionChart({ data }: { data: DashboardData['monthly'] }) {
  const maxTotal = Math.max(1, ...data.map((d) => d.total));
  const chartHeight = 170;
  const chartWidth = 600;
  const padLeft = 34;
  const padBottom = 26;
  const padTop = 16;
  const plotWidth = chartWidth - padLeft - 12;
  const plotHeight = chartHeight - padTop - padBottom;
  const groupWidth = plotWidth / 12;
  const barWidth = Math.max(8, groupWidth * 0.34);

  return (
    <div className="chart-wrap">
      <div className="chart-legend">
        <span className="legend-item">
          <span className="legend-swatch swatch-total" /> Total
        </span>
        <span className="legend-item">
          <span className="legend-swatch swatch-resolved" /> Resolved / Closed
        </span>
      </div>

      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        className="svg-chart"
        role="img"
        aria-label="Monthly ticket volume and resolved count"
      >
        {[0, 0.5, 1].map((fraction) => {
          const y = padTop + plotHeight * (1 - fraction);
          const label = Math.round(maxTotal * fraction);
          return (
            <g key={fraction}>
              <line x1={padLeft} x2={chartWidth - 8} y1={y} y2={y} className="chart-grid" />
              <text x={padLeft - 6} y={y + 4} textAnchor="end" className="chart-axis-text">
                {label}
              </text>
            </g>
          );
        })}

        {data.map((entry, idx) => {
          const xBase = padLeft + idx * groupWidth + groupWidth * 0.14;
          const totalH = (entry.total / maxTotal) * plotHeight;
          const resolvedH = (entry.resolved / maxTotal) * plotHeight;
          const totalY = padTop + plotHeight - totalH;
          const resolvedY = padTop + plotHeight - resolvedH;
          const labelX = padLeft + idx * groupWidth + groupWidth / 2;

          return (
            <g key={entry.month}>
              <title>
                {MONTH_LABELS[idx]}: {entry.total} total, {entry.resolved} resolved (
                {entry.resolutionRate}%)
              </title>
              <rect
                x={xBase}
                y={totalY}
                width={barWidth}
                height={Math.max(0, totalH)}
                rx="3"
                className="bar-total"
              />
              <rect
                x={xBase + barWidth + 2}
                y={resolvedY}
                width={barWidth}
                height={Math.max(0, resolvedH)}
                rx="3"
                className="bar-resolved"
              />
              <text x={labelX} y={chartHeight - 6} textAnchor="middle" className="chart-axis-text">
                {MONTH_LABELS[idx]}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function SlaDonutChart({ sla }: { sla: DashboardData['sla'] }) {
  const total = sla.totalTracked;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    { key: 'within', label: 'Within SLA', value: sla.withinSla, color: '#16a34a' },
    { key: 'breached', label: 'Breached', value: sla.breached, color: '#dc2626' },
    { key: 'pending', label: 'In Progress', value: sla.pending, color: '#f59e0b' },
  ];

  let offset = 0;
  const complianceRate =
    sla.withinSla + sla.breached > 0
      ? Math.round((sla.withinSla / (sla.withinSla + sla.breached)) * 100)
      : 100;

  return (
    <div className="sla-chart-layout">
      <svg viewBox="0 0 140 140" className="sla-donut" role="img" aria-label="SLA tracking donut">
        <circle cx="70" cy="70" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="18" />
        {total > 0 &&
          segments.map((seg) => {
            if (seg.value === 0) return null;
            const dash = (seg.value / total) * circumference;
            const currentOffset = offset;
            offset += dash;
            return (
              <circle
                key={seg.key}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth="18"
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-currentOffset}
                transform="rotate(-90 70 70)"
              />
            );
          })}
        <text x="70" y="66" textAnchor="middle" className="donut-value">
          {sla.withinSla + sla.breached === 0 ? '—' : `${complianceRate}%`}
        </text>
        <text x="70" y="84" textAnchor="middle" className="donut-sub">
          Within SLA
        </text>
      </svg>

      <div className="sla-legend">
        {segments.map((seg) => (
          <div className="sla-legend-row" key={seg.key}>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: seg.color }} />
              {seg.label}
            </span>
            <strong>{seg.value}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardPage({ user, refreshTick }: DashboardPageProps) {
  const currentYear = new Date().getFullYear();
  const years = [currentYear - 1, currentYear, currentYear + 1];

  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState<number | ''>('');
  const [assigneeId, setAssigneeId] = useState('');
  const [members, setMembers] = useState<User[]>([]);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = canManageMembers(user.role);

  useEffect(() => {
    if (!isAdmin) return;
    void api
      .listMembers()
      .then((res) => setMembers(res.members))
      .catch(() => setMembers([]));
  }, [isAdmin]);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const result = await api.getDashboard({
        year,
        month: month === '' ? undefined : month,
        assigneeId: isAdmin && assigneeId ? assigneeId : undefined,
      });
      setData(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [year, month, assigneeId, isAdmin]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, refreshTick]);

  const isAgent = user.role === 'agent';

  return (
    <section>
      <div className="section-header">
        <h2>Dashboard</h2>
        <div className="form-row">
          <label>
            Year
            <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <label>
            Month
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">All months</option>
              {MONTH_LABELS.map((label, idx) => (
                <option key={label} value={idx + 1}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {isAdmin && (
            <label>
              Assignee
              <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                <option value="">All assignees</option>
                {members
                  .filter((m) => m.role === 'admin' || m.role === 'agent')
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading || !data ? (
        <LogoLoader label="Loading dashboard..." />
      ) : (
        <>
          <div className="kpi-grid">
            {isAgent ? (
              <>
                <div className="kpi-card">
                  <div className="kpi-label">Tickets Assigned to Me</div>
                  <div className="kpi-value">{data.summary.assignedToMe}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Open Assigned to Me</div>
                  <div className="kpi-value kpi-primary">{data.summary.openAssignedToMe}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Tickets Closed by Me</div>
                  <div className="kpi-value kpi-success">{data.summary.closedByMe}</div>
                </div>
              </>
            ) : (
              <>
                <div className="kpi-card">
                  <div className="kpi-label">Total Tickets</div>
                  <div className="kpi-value">{data.summary.totalTickets}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Open Tickets</div>
                  <div className="kpi-value kpi-primary">{data.summary.openTickets}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Closed Tickets</div>
                  <div className="kpi-value kpi-success">{data.summary.closedTickets}</div>
                </div>
              </>
            )}
          </div>

          <div className="dashboard-grid">
            <div className="card">
              <h3 className="card-title">Monthly Tickets & Resolution Rate ({data.year})</h3>
              <MonthlyResolutionChart data={data.monthly} />
            </div>

            <div className="card">
              <h3 className="card-title">SLA Tracking</h3>
              <SlaDonutChart sla={data.sla} />
            </div>
          </div>

          <div className="card">
            <h3 className="card-title">Assignee Performance</h3>
            {data.assigneePerformance.length === 0 ? (
              <p className="muted">No ticket data for the selected period.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Assignee</th>
                    <th>Total</th>
                    <th>Open</th>
                    <th>Closed</th>
                    <th>Within SLA</th>
                    <th>Breached</th>
                  </tr>
                </thead>
                <tbody>
                  {data.assigneePerformance.map((row) => (
                    <tr key={row.assigneeId ?? 'unassigned'}>
                      <td style={{ fontWeight: 600 }}>{row.assigneeName}</td>
                      <td>{row.total}</td>
                      <td>{row.open}</td>
                      <td>{row.closed}</td>
                      <td>{row.withinSla}</td>
                      <td>
                        {row.breached > 0 ? (
                          <span className="badge badge-overdue">{row.breached}</span>
                        ) : (
                          0
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </section>
  );
}
