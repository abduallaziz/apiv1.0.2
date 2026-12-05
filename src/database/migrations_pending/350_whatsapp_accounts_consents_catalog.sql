-- 350_whatsapp_accounts_consents_catalog.sql   (PENDING — dev/test only). DESIGN_WHATSAPP_PHASE5 v4.2, phase C.
-- Event catalog per activity (UTILITY only), tenant WhatsApp account (one per tenant), per-account
-- templates, per-tenant event switches and daily limits, recipient consent registry.
-- Additive: no existing table is touched. Writes only through the 351 SECURITY DEFINER functions.

-- ---------------------------------------------------------------------------
-- event catalog (platform). Activity codes = booking engine codes (restaurant, cafe, car_wash, workshop, services)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_event_catalog (
  event_key       TEXT PRIMARY KEY,
  activity_codes  TEXT[] NOT NULL CHECK (cardinality(activity_codes) > 0),
  template_key    TEXT NOT NULL,
  meta_category   TEXT NOT NULL DEFAULT 'UTILITY' CHECK (meta_category = 'UTILITY'),  -- no marketing (phase 1)
  default_enabled BOOLEAN NOT NULL DEFAULT true,
  body_ar         TEXT NOT NULL,      -- standard Sefay text submitted to Meta; {{n}} = variables
  body_en         TEXT NOT NULL,
  variables       TEXT[] NOT NULL DEFAULT '{}',
  is_active       BOOLEAN NOT NULL DEFAULT true,
  -- false = no real operational source emits this event yet: hidden from tenants and cannot be enabled
  has_source      BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO wa_event_catalog (event_key, activity_codes, template_key, body_ar, body_en, variables) VALUES
  ('reservation_confirmed', ARRAY['restaurant','cafe','car_wash','services'], 'sefay_reservation_confirmed',
   'تم تأكيد حجزك لدى {{1}} بتاريخ {{2}}.', 'Your booking at {{1}} is confirmed for {{2}}.', ARRAY['business','time']),
  ('reservation_reminder', ARRAY['restaurant','cafe'], 'sefay_reservation_reminder',
   'تذكير: حجزك لدى {{1}} الساعة {{2}}.', 'Reminder: your booking at {{1}} at {{2}}.', ARRAY['business','time']),
  ('appointment_confirmed', ARRAY['workshop'], 'sefay_appointment_confirmed',
   'تم تأكيد موعدك لدى {{1}} بتاريخ {{2}}.', 'Your appointment at {{1}} is confirmed for {{2}}.', ARRAY['business','time']),
  ('waitlist_called', ARRAY['restaurant','cafe','car_wash','workshop','services'], 'sefay_waitlist_called',
   'حان دورك لدى {{1}}، رقمك {{2}}.', 'It is your turn at {{1}}, number {{2}}.', ARRAY['business','number']),
  ('order_ready', ARRAY['restaurant','cafe'], 'sefay_order_ready',
   'طلبك رقم {{2}} جاهز لدى {{1}}.', 'Your order {{2}} is ready at {{1}}.', ARRAY['business','number']),
  ('wash_done', ARRAY['car_wash'], 'sefay_wash_done',
   'اكتمل غسيل سيارتك {{2}} لدى {{1}}.', 'Your car {{2}} wash is done at {{1}}.', ARRAY['business','plate']),
  ('car_ready', ARRAY['car_wash'], 'sefay_car_ready',
   'سيارتك {{2}} جاهزة للاستلام لدى {{1}}.', 'Your car {{2}} is ready for pickup at {{1}}.', ARRAY['business','plate']),
  ('job_done', ARRAY['workshop'], 'sefay_job_done',
   'اكتمل العمل على مركبتك {{2}} لدى {{1}}.', 'Work on your vehicle {{2}} is done at {{1}}.', ARRAY['business','plate']),
  ('vehicle_ready', ARRAY['workshop'], 'sefay_vehicle_ready',
   'مركبتك {{2}} جاهزة للاستلام لدى {{1}}.', 'Your vehicle {{2}} is ready at {{1}}.', ARRAY['business','plate'])
ON CONFLICT (event_key) DO NOTHING;
-- owner decision: events with no real source stay off (no fake engines / events) until their source exists
UPDATE wa_event_catalog SET has_source = false, default_enabled = false
 WHERE event_key IN ('order_ready','wash_done','job_done','vehicle_ready');

-- ---------------------------------------------------------------------------
-- tenant account (one per tenant). Raw facts only; the display state is derived (fn_wa_account_state).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_accounts (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id        UUID NOT NULL REFERENCES tenants(id),
  provider         TEXT NOT NULL DEFAULT 'fake' CHECK (provider IN ('fake','meta')),
  environment      TEXT NOT NULL DEFAULT 'test' CHECK (environment IN ('test','live')),
  onboarding_mode  TEXT CHECK (onboarding_mode IN ('coexistence','cloud_only')),
  link_status      TEXT NOT NULL DEFAULT 'not_connected'
    CHECK (link_status IN ('not_connected','connecting','connected','disconnected')),
  waba_id          TEXT,
  phone_number_id  TEXT,
  display_phone    TEXT,
  verified_name    TEXT,
  name_status      TEXT,               -- APPROVED | PENDING_REVIEW | DECLINED ...
  phone_status     TEXT,               -- CONNECTED | FLAGGED | RESTRICTED | BANNED ...
  quality          TEXT,               -- GREEN | YELLOW | RED
  messaging_limit  TEXT,
  token_enc        TEXT,               -- encrypted business token (never returned by any API)
  token_expires_at TIMESTAMPTZ,
  enabled          BOOLEAN NOT NULL DEFAULT false,        -- tenant switch
  admin_suspended  BOOLEAN NOT NULL DEFAULT false,        -- Sefay admin switch
  last_error       TEXT,
  connected_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at       TIMESTAMPTZ,
  CONSTRAINT wa_accounts_fake_only_test CHECK (provider <> 'fake' OR environment = 'test')
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_accounts_tenant ON wa_accounts (tenant_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_accounts_phone ON wa_accounts (phone_number_id)
  WHERE deleted_at IS NULL AND phone_number_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_accounts_waba ON wa_accounts (tenant_id, waba_id)
  WHERE deleted_at IS NULL AND waba_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS wa_onboarding_sessions (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id),
  state_hash  TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress','completed','abandoned','expired','failed')),
  expires_at  TIMESTAMPTZ NOT NULL,
  result      JSONB,
  error       TEXT,
  created_by  UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wa_templates (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id),
  account_id   UUID NOT NULL REFERENCES wa_accounts(id),
  template_key TEXT NOT NULL,
  language     TEXT NOT NULL CHECK (language IN ('ar','en')),
  meta_name    TEXT NOT NULL,
  category     TEXT NOT NULL,          -- as reported by Meta; anything but UTILITY is never sent
  status       TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','PAUSED','DISABLED')),
  rejected_reason TEXT,
  synced_at    TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_wa_templates UNIQUE (account_id, template_key, language)
);

CREATE TABLE IF NOT EXISTS wa_tenant_events (
  tenant_id  UUID NOT NULL REFERENCES tenants(id),
  event_key  TEXT NOT NULL REFERENCES wa_event_catalog(event_key),
  enabled    BOOLEAN NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, event_key)
);

CREATE TABLE IF NOT EXISTS wa_tenant_limits (
  tenant_id          UUID PRIMARY KEY REFERENCES tenants(id),
  daily_max_messages INT CHECK (daily_max_messages IS NULL OR daily_max_messages >= 0),
  daily_max_mr       BIGINT CHECK (daily_max_mr IS NULL OR daily_max_mr >= 0),
  updated_by         UUID,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- consent: entering a phone is NOT consent. One row per (tenant, phone); history in wa_consent_events.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_consents (
  tenant_id     UUID NOT NULL REFERENCES tenants(id),
  phone_e164    TEXT NOT NULL CHECK (phone_e164 ~ '^[1-9][0-9]{7,14}$'),
  status        TEXT NOT NULL CHECK (status IN ('granted','revoked')),
  scope         TEXT NOT NULL DEFAULT 'utility' CHECK (scope = 'utility'),
  source        TEXT NOT NULL CHECK (source IN ('booking_form','waitlist_form','wash_checkin','pos','staff_entry','customer_reply','api')),
  captured_by   UUID,
  captured_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at    TIMESTAMPTZ,
  revoke_source TEXT,
  PRIMARY KEY (tenant_id, phone_e164)
);
CREATE TABLE IF NOT EXISTS wa_consent_events (
  id         BIGSERIAL PRIMARY KEY,
  tenant_id  UUID NOT NULL,
  phone_e164 TEXT NOT NULL,
  action     TEXT NOT NULL CHECK (action IN ('granted','revoked')),
  source     TEXT NOT NULL,
  actor_id   UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS trg_wa_consent_events_append_only ON wa_consent_events;
CREATE TRIGGER trg_wa_consent_events_append_only BEFORE UPDATE OR DELETE ON wa_consent_events
  FOR EACH ROW EXECUTE FUNCTION fn_wa_append_only();

-- ---------------------------------------------------------------------------
-- grants: SELECT only for service_role, nothing for anon/authenticated; tenant RLS
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['wa_event_catalog','wa_accounts','wa_onboarding_sessions','wa_templates','wa_tenant_events',
    'wa_tenant_limits','wa_consents','wa_consent_events']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('REVOKE ALL ON %I FROM service_role', t);
      EXECUTE format('GRANT SELECT ON %I TO service_role', t);
    END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['wa_accounts','wa_onboarding_sessions','wa_templates','wa_tenant_events','wa_tenant_limits',
    'wa_consents','wa_consent_events']
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = 'tenant_session_isolation') THEN
      EXECUTE format($p$CREATE POLICY tenant_session_isolation ON %I FOR ALL
        USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
        WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid)$p$, t);
    END IF;
  END LOOP;
END $$;

-- ROLLBACK (down, before any message exists): DROP TABLE wa_consent_events, wa_consents, wa_tenant_limits,
--   wa_tenant_events, wa_templates, wa_onboarding_sessions, wa_accounts, wa_event_catalog CASCADE;
