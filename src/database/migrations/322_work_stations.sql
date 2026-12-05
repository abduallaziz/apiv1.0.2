-- 322. Wash queue v2 (3/4): work stations. One station = one fixed page on one device, showing the orders of
-- its stage(s) only. The device is bound to a station row at setup; it has no tabs and no switching.
-- Design: docs/DESIGN_WASH_QUEUE_STAGES_TRACKING.md (owner approval 2026-11-17).

CREATE TABLE IF NOT EXISTS work_stations (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  branch_id   UUID        NOT NULL REFERENCES branches(id),
  name        TEXT        NOT NULL CHECK (length(btrim(name)) > 0),
  stage_keys  TEXT[]      NOT NULL CHECK (cardinality(stage_keys) >= 1),
  is_active   BOOLEAN     NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at  TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_work_stations_name
  ON work_stations (tenant_id, branch_id, lower(name)) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_work_stations_branch
  ON work_stations (tenant_id, branch_id) WHERE deleted_at IS NULL;

ALTER TABLE work_stations ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_session_isolation ON work_stations
  FOR ALL USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
GRANT ALL PRIVILEGES ON public.work_stations TO service_role;
