CREATE TABLE organization_sla_policies (
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  priority text NOT NULL CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  first_response_sla_minutes integer NOT NULL
    CHECK (first_response_sla_minutes >= 1 AND first_response_sla_minutes <= 10080),
  resolution_sla_minutes integer NOT NULL
    CHECK (resolution_sla_minutes >= 1 AND resolution_sla_minutes <= 43200),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, priority)
);

ALTER TABLE organization_settings_history
  ADD COLUMN IF NOT EXISTS priority text NULL
  CHECK (priority IS NULL OR priority IN ('low', 'medium', 'high', 'urgent'));

-- Backfill per-priority rows for existing organizations, honoring any previous high/urgent setting.
INSERT INTO organization_sla_policies (org_id, priority, first_response_sla_minutes, resolution_sla_minutes)
SELECT o.id, p.priority,
       CASE
         WHEN p.priority IN ('urgent', 'high') AND s.first_response_sla_minutes IS NOT NULL
           THEN s.first_response_sla_minutes
         ELSE p.default_first_response
       END,
       CASE
         WHEN p.priority IN ('urgent', 'high') AND s.resolution_sla_minutes IS NOT NULL
           THEN s.resolution_sla_minutes
         ELSE p.default_resolution
       END
FROM organizations o
LEFT JOIN organization_settings s ON s.org_id = o.id
CROSS JOIN (
  VALUES
    ('urgent', 2, 30),
    ('high', 5, 60),
    ('medium', 30, 240),
    ('low', 60, 480)
) AS p(priority, default_first_response, default_resolution)
ON CONFLICT (org_id, priority) DO NOTHING;
