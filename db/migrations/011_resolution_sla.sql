ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS resolution_due_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS tickets_resolution_due_at_idx
  ON tickets (resolution_due_at)
  WHERE resolution_due_at IS NOT NULL;

UPDATE tickets t
SET resolution_due_at = t.created_at + make_interval(mins => COALESCE(p.resolution_sla_minutes, 60))
FROM (SELECT 1) AS _
LEFT JOIN organization_sla_policies p ON false
WHERE t.resolution_due_at IS NULL
  AND t.status NOT IN ('resolved', 'closed');

UPDATE tickets t
SET resolution_due_at = t.created_at + make_interval(mins => p.resolution_sla_minutes)
FROM organization_sla_policies p
WHERE p.org_id = t.org_id
  AND p.priority = t.priority
  AND t.status NOT IN ('resolved', 'closed')
  AND t.overdue_at IS NULL;
