CREATE TABLE organization_settings (
  org_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  first_response_sla_minutes integer NOT NULL DEFAULT 2
    CHECK (first_response_sla_minutes >= 1 AND first_response_sla_minutes <= 10080),
  resolution_sla_minutes integer NOT NULL DEFAULT 60
    CHECK (resolution_sla_minutes >= 1 AND resolution_sla_minutes <= 43200),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO organization_settings (org_id)
SELECT id FROM organizations
ON CONFLICT (org_id) DO NOTHING;
