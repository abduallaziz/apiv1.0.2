-- 320. Wash queue v2 (1/4): tenant queue settings + configurable work stages.
-- Owner approval: "Approved – Proceed with Implementation" (2026-11-17), design in
-- docs/DESIGN_WASH_QUEUE_STAGES_TRACKING.md.
--
--   queue_settings      one row per tenant. No row = the defaults below (fn_wash_queue_settings).
--   wash_stage_settings the tenant's work stages in order (car wash: wash, dry; restaurant: preparing).
--                       The system stages around them stay fixed: waiting first; ready, delivered, cancelled last.
--
-- New-table checklist: tenant_id, deleted_at, RLS policy, service_role GRANT.

CREATE TABLE IF NOT EXISTS queue_settings (
  tenant_id                    UUID        PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  queue_enabled                BOOLEAN     NOT NULL DEFAULT true,
  manual_assign_enabled        BOOLEAN     NOT NULL DEFAULT true,
  manual_assign_roles          TEXT[]      NOT NULL DEFAULT ARRAY['cashier','manager','owner'],
  auto_assign_enabled          BOOLEAN     NOT NULL DEFAULT true,
  auto_assign_present_only     BOOLEAN     NOT NULL DEFAULT true,
  auto_assign_least_load       BOOLEAN     NOT NULL DEFAULT true,
  work_screen_enabled          BOOLEAN     NOT NULL DEFAULT false,
  worker_required_before_start BOOLEAN     NOT NULL DEFAULT false,
  max_open_per_worker          INTEGER     NOT NULL DEFAULT 1 CHECK (max_open_per_worker >= 1),
  tracking_enabled             BOOLEAN     NOT NULL DEFAULT true,
  tracking_expiry_hours        INTEGER     NOT NULL DEFAULT 6 CHECK (tracking_expiry_hours BETWEEN 1 AND 72),
  created_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at                   TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS wash_stage_settings (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  key         TEXT        NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{1,30}$'
                                      AND key NOT IN ('waiting','ready','delivered','cancelled')),
  label_ar    TEXT        NOT NULL CHECK (length(btrim(label_ar)) > 0),
  label_en    TEXT        NOT NULL CHECK (length(btrim(label_en)) > 0),
  sort_order  INTEGER     NOT NULL DEFAULT 0,
  is_active   BOOLEAN     NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at  TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_wash_stage_settings_key
  ON wash_stage_settings (tenant_id, key) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_wash_stage_settings_order
  ON wash_stage_settings (tenant_id, sort_order) WHERE deleted_at IS NULL;

ALTER TABLE queue_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_session_isolation ON queue_settings
  FOR ALL USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);

ALTER TABLE wash_stage_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_session_isolation ON wash_stage_settings
  FOR ALL USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);

GRANT ALL PRIVILEGES ON public.queue_settings       TO service_role;
GRANT ALL PRIVILEGES ON public.wash_stage_settings  TO service_role;

-- The tenant's settings, or the defaults when it never saved any.
CREATE OR REPLACE FUNCTION fn_wash_queue_settings(p_tenant_id uuid)
RETURNS queue_settings
LANGUAGE plpgsql STABLE
AS $function$
DECLARE
  v queue_settings;
BEGIN
  SELECT * INTO v FROM queue_settings WHERE tenant_id = p_tenant_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    v.tenant_id := p_tenant_id;
    v.queue_enabled := true;
    v.manual_assign_enabled := true;
    v.manual_assign_roles := ARRAY['cashier','manager','owner'];
    v.auto_assign_enabled := true;
    v.auto_assign_present_only := true;
    v.auto_assign_least_load := true;
    v.work_screen_enabled := false;
    v.worker_required_before_start := false;
    v.max_open_per_worker := 1;
    v.tracking_enabled := true;
    v.tracking_expiry_hours := 6;
  END IF;
  RETURN v;
END;
$function$;

-- The work stage that follows p_after (NULL = the first one); NULL when there is none.
-- A tenant that configured no stage has one implicit stage called 'wash' (today's behaviour).
CREATE OR REPLACE FUNCTION fn_wash_stage_next(p_tenant_id uuid, p_after text)
RETURNS text
LANGUAGE plpgsql STABLE
AS $function$
DECLARE
  v_next  text;
  v_order integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM wash_stage_settings
                  WHERE tenant_id = p_tenant_id AND is_active AND deleted_at IS NULL) THEN
    RETURN CASE WHEN p_after IS NULL THEN 'wash' ELSE NULL END;
  END IF;

  IF p_after IS NULL THEN
    SELECT key INTO v_next FROM wash_stage_settings
     WHERE tenant_id = p_tenant_id AND is_active AND deleted_at IS NULL
     ORDER BY sort_order, key LIMIT 1;
    RETURN v_next;
  END IF;

  SELECT sort_order INTO v_order FROM wash_stage_settings
   WHERE tenant_id = p_tenant_id AND key = p_after AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT key INTO v_next FROM wash_stage_settings
   WHERE tenant_id = p_tenant_id AND is_active AND deleted_at IS NULL
     AND (sort_order > v_order OR (sort_order = v_order AND key > p_after))
   ORDER BY sort_order, key LIMIT 1;
  RETURN v_next;
END;
$function$;

GRANT EXECUTE ON FUNCTION fn_wash_queue_settings(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION fn_wash_stage_next(uuid, text) TO service_role;
