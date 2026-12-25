ALTER TABLE organization_settings
  ADD COLUMN IF NOT EXISTS frt_stop_status text NOT NULL DEFAULT 'in_progress'
    CHECK (frt_stop_status IN ('in_progress', 'resolved', 'closed')),
  ADD COLUMN IF NOT EXISTS resolution_stop_status text NOT NULL DEFAULT 'resolved'
    CHECK (resolution_stop_status IN ('in_progress', 'resolved', 'closed'));

INSERT INTO organization_settings (org_id)
SELECT id FROM organizations
ON CONFLICT (org_id) DO NOTHING;
