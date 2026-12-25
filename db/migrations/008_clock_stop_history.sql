ALTER TABLE organization_settings_history
  ALTER COLUMN first_response_sla_minutes DROP NOT NULL,
  ALTER COLUMN resolution_sla_minutes DROP NOT NULL;

ALTER TABLE organization_settings_history
  ADD COLUMN IF NOT EXISTS change_type text NOT NULL DEFAULT 'sla_policy'
    CHECK (change_type IN ('sla_policy', 'clock_stop')),
  ADD COLUMN IF NOT EXISTS previous_frt_stop_status text NULL
    CHECK (previous_frt_stop_status IS NULL OR previous_frt_stop_status IN ('in_progress', 'resolved', 'closed')),
  ADD COLUMN IF NOT EXISTS frt_stop_status text NULL
    CHECK (frt_stop_status IS NULL OR frt_stop_status IN ('in_progress', 'resolved', 'closed')),
  ADD COLUMN IF NOT EXISTS previous_resolution_stop_status text NULL
    CHECK (previous_resolution_stop_status IS NULL OR previous_resolution_stop_status IN ('in_progress', 'resolved', 'closed')),
  ADD COLUMN IF NOT EXISTS resolution_stop_status text NULL
    CHECK (resolution_stop_status IS NULL OR resolution_stop_status IN ('in_progress', 'resolved', 'closed'));
