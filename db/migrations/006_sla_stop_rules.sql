ALTER TABLE organization_sla_policies
  ADD COLUMN IF NOT EXISTS frt_stop_on_in_progress boolean NOT NULL DEFAULT true;

ALTER TABLE organization_settings_history
  ADD COLUMN IF NOT EXISTS frt_stop_on_in_progress boolean NULL;
