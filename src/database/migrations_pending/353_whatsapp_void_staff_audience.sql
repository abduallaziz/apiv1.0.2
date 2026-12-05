-- 353_whatsapp_void_staff_audience.sql   (PENDING — dev/test only). DESIGN_UNIFIED_NOTIFICATIONS §6, §12.
-- ADDITIVE extension of the phase-C engine (351 is not edited):
--   * fn_wa_message_void        — cancel a message that has NOT started sending; releases its reservation once
--   * audience customer | staff — on messages + catalog; staff WhatsApp is OFF unless explicitly enabled
--   * staff settings / targets / self-verified consent bound to (tenant, user, current phone)
--   * staff monthly spend cap   — optional, atomic under concurrency, stops STAFF messages only
--   * re-validation inside the engine right before a send starts (validity, consent, settings, targeting)
-- Money still moves ONLY through the phase-B functions (fn_wa_reserve / fn_wa_release); the wallet equation,
-- ledger deltas and settlement rules are untouched.

-- ---------------------------------------------------------------------------
-- columns
-- ---------------------------------------------------------------------------
ALTER TABLE wa_event_catalog ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'customer'
  CHECK (audience IN ('customer','staff'));

ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'customer'
  CHECK (audience IN ('customer','staff'));
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS recipient_user_id UUID;
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS valid_until TIMESTAMPTZ;      -- stale after this: never sent
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS validity JSONB;              -- source-state check (see fn_wa__validity_ok)
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS void_reason TEXT;
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wa_messages_staff_needs_user') THEN
    ALTER TABLE wa_messages ADD CONSTRAINT wa_messages_staff_needs_user
      CHECK (audience <> 'staff' OR recipient_user_id IS NOT NULL);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_wa_messages_unsent ON wa_messages (tenant_id, audience, to_phone)
  WHERE delivery_status IN ('queued','reserved');
CREATE INDEX IF NOT EXISTS idx_wa_messages_staff_user ON wa_messages (tenant_id, recipient_user_id)
  WHERE audience = 'staff';

-- staff events (UTILITY only). Only events with a real operational source.
INSERT INTO wa_event_catalog (event_key, activity_codes, template_key, body_ar, body_en, variables, audience, default_enabled)
VALUES ('staff_new_booking', ARRAY['restaurant','cafe','car_wash','workshop','services'], 'sefay_staff_new_booking',
        'حجز جديد لدى {{1}} بتاريخ {{2}}.', 'New booking at {{1}} for {{2}}.', ARRAY['business','time'], 'staff', true)
ON CONFLICT (event_key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- staff tables. NO row = OFF (enforced in the functions, not in any UI)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_staff_settings (
  tenant_id       UUID PRIMARY KEY REFERENCES tenants(id),
  enabled         BOOLEAN NOT NULL DEFAULT false,
  monthly_cap_mr  BIGINT CHECK (monthly_cap_mr IS NULL OR monthly_cap_mr > 0),   -- NULL = no cap (default)
  updated_by      UUID,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wa_staff_targets (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id),
  event_key   TEXT NOT NULL REFERENCES wa_event_catalog(event_key),
  branch_id   UUID,                       -- NULL = every branch
  role        TEXT,
  user_id     UUID,
  created_by  UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT wa_staff_target_one_of CHECK ((role IS NULL) <> (user_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_staff_targets ON wa_staff_targets
  (tenant_id, event_key, coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(role, ''), coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- one row per (tenant, user). Bound to the phone it was verified on; a different current phone = invalid.
CREATE TABLE IF NOT EXISTS wa_staff_consents (
  tenant_id        UUID NOT NULL REFERENCES tenants(id),
  user_id          UUID NOT NULL,
  phone_e164       TEXT NOT NULL CHECK (phone_e164 ~ '^[1-9][0-9]{7,14}$'),
  status           TEXT NOT NULL CHECK (status IN ('pending','granted','revoked')),
  verify_hash      TEXT,
  verify_expires   TIMESTAMPTZ,
  verify_attempts  INT NOT NULL DEFAULT 0,
  verified_at      TIMESTAMPTZ,
  granted_at       TIMESTAMPTZ,
  revoked_at       TIMESTAMPTZ,
  revoke_source    TEXT,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id),
  CONSTRAINT wa_staff_consent_granted_verified CHECK (status <> 'granted' OR verified_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_wa_staff_consents_phone ON wa_staff_consents (tenant_id, phone_e164);
CREATE TABLE IF NOT EXISTS wa_staff_consent_events (
  id          BIGSERIAL PRIMARY KEY,
  tenant_id   UUID NOT NULL,
  user_id     UUID NOT NULL,
  phone_e164  TEXT,
  action      TEXT NOT NULL CHECK (action IN ('requested','granted','revoked','verify_failed')),
  source      TEXT NOT NULL,
  actor_id    UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------
-- current phone of an ACTIVE member of the tenant (NULL = not a member / no phone)
CREATE OR REPLACE FUNCTION fn_wa__member_phone(p_tenant UUID, p_user UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT fn_wa__normalize_phone(u.phone) FROM users u
   WHERE u.id = p_user AND u.tenant_id = p_tenant AND u.is_active AND u.deleted_at IS NULL;
$$;

-- the staff consent is usable only if granted, verified, and still on the member's CURRENT phone
CREATE OR REPLACE FUNCTION fn_wa__staff_consent_ok(p_tenant UUID, p_user UUID, p_phone TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM wa_staff_consents c
                  WHERE c.tenant_id = p_tenant AND c.user_id = p_user AND c.status = 'granted'
                    AND c.verified_at IS NOT NULL AND c.phone_e164 = p_phone
                    AND c.phone_e164 = fn_wa__member_phone(p_tenant, p_user));
$$;

CREATE OR REPLACE FUNCTION fn_wa__staff_enabled(p_tenant UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce((SELECT enabled FROM wa_staff_settings WHERE tenant_id = p_tenant), false);
$$;

CREATE OR REPLACE FUNCTION fn_wa__staff_targeted(p_tenant UUID, p_event TEXT, p_branch UUID, p_user UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM wa_staff_targets t JOIN users u ON u.id = p_user AND u.tenant_id = p_tenant
     WHERE t.tenant_id = p_tenant AND t.event_key = p_event
       AND (t.branch_id IS NULL OR t.branch_id = p_branch)
       AND (u.branch_id IS NULL OR p_branch IS NULL OR u.branch_id = p_branch)   -- branch isolation
       AND (t.user_id = p_user OR t.role = u.role));
$$;

-- is the business state that produced the message still true? (unknown kind / missing table = still valid)
--   {"kind":"reservation","id":..,"start_epoch":..}  confirmed + same start time
--   {"kind":"waitlist","id":..}                     still called
--   {"kind":"wash_job","id":..}                     still ready
CREATE OR REPLACE FUNCTION fn_wa__validity_ok(p_tenant UUID, p_validity JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE ok BOOLEAN;
BEGIN
  IF p_validity IS NULL OR NOT (p_validity ? 'kind') THEN RETURN true; END IF;
  CASE p_validity->>'kind'
    WHEN 'reservation' THEN
      IF to_regclass('public.table_reservations') IS NULL THEN RETURN true; END IF;
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM table_reservations WHERE id = $1 AND tenant_id = $2 AND status = ''confirmed''
                 AND deleted_at IS NULL AND ($3 IS NULL OR extract(epoch FROM start_at)::bigint = $3))'
        INTO ok USING (p_validity->>'id')::uuid, p_tenant, (p_validity->>'start_epoch')::bigint;
    WHEN 'reservation_any' THEN
      IF to_regclass('public.table_reservations') IS NULL THEN RETURN true; END IF;
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM table_reservations WHERE id = $1 AND tenant_id = $2
                 AND status IN (''confirmed'',''checked_in'',''seated'') AND deleted_at IS NULL)'
        INTO ok USING (p_validity->>'id')::uuid, p_tenant;
    WHEN 'waitlist' THEN
      IF to_regclass('public.waitlist_entries') IS NULL THEN RETURN true; END IF;
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM waitlist_entries WHERE id = $1 AND tenant_id = $2 AND status = ''called'')'
        INTO ok USING (p_validity->>'id')::uuid, p_tenant;
    WHEN 'wash_job' THEN
      IF to_regclass('public.wash_jobs') IS NULL THEN RETURN true; END IF;
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM wash_jobs WHERE id = $1 AND tenant_id = $2 AND status = ''ready''
                 AND deleted_at IS NULL)'
        INTO ok USING (p_validity->>'id')::uuid, p_tenant;
    ELSE RETURN true;
  END CASE;
  RETURN coalesce(ok, false);
END $$;

-- ---------------------------------------------------------------------------
-- fn_wa_message_void: cancel a message that has NOT started sending.
--   queued                          -> blocked (no money was reserved)
--   reserved, no open attempt       -> blocked + reservation released (once: fn_wa_release is idempotent)
--   sending / accepted / unknown / delivered / ... -> NOT voidable; money untouched
-- Same row lock as fn_wa_message_attempt_start => a void and a send start can never both win.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_wa_message_void(p_message UUID, p_reason TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE m wa_messages;
BEGIN
  IF coalesce(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'WA_VALIDATION: reason is required'; END IF;
  SELECT * INTO m FROM wa_messages WHERE id = p_message FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: message'; END IF;
  IF m.delivery_status = 'blocked' THEN RETURN 'already_blocked'; END IF;
  IF m.delivery_status = 'queued' THEN
    UPDATE wa_messages SET delivery_status = 'blocked', block_reason = 'voided:' || p_reason,
           void_reason = p_reason, voided_at = now(), updated_at = now() WHERE id = m.id;
    RETURN 'voided';
  END IF;
  IF m.delivery_status = 'reserved' AND m.open_attempt_id IS NULL THEN
    PERFORM fn_wa_release(m.id, 'void:' || p_reason);
    UPDATE wa_messages SET delivery_status = 'blocked', block_reason = 'voided:' || p_reason,
           void_reason = p_reason, voided_at = now(), updated_at = now() WHERE id = m.id;
    PERFORM fn_wa__msg_sync_billing(m.id);
    RETURN 'voided_released';
  END IF;
  RETURN 'not_voidable:' || m.delivery_status;
END $$;

-- void every unsent message matching a filter (used by consent revoke / staff disable / state change)
CREATE OR REPLACE FUNCTION fn_wa__void_unsent(p_tenant UUID, p_audience TEXT, p_user UUID, p_phone TEXT, p_reason TEXT)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE x RECORD; n INT := 0;
BEGIN
  FOR x IN SELECT id FROM wa_messages
            WHERE tenant_id = p_tenant AND delivery_status IN ('queued','reserved') AND open_attempt_id IS NULL
              AND (p_audience IS NULL OR audience = p_audience)
              AND (p_user IS NULL OR recipient_user_id = p_user)
              AND (p_phone IS NULL OR to_phone = p_phone) LOOP
    IF fn_wa_message_void(x.id, p_reason) LIKE 'voided%' THEN n := n + 1; END IF;
  END LOOP;
  RETURN n;
END $$;

-- ---------------------------------------------------------------------------
-- staff settings / targets (owner or holder of whatsapp.staff.manage — checked by the API guard). Audited.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_wa_staff_settings_set(p_tenant UUID, p_enabled BOOLEAN, p_cap_mr BIGINT, p_clear_cap BOOLEAN,
  p_actor UUID)
RETURNS wa_staff_settings LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE b wa_staff_settings; a wa_staff_settings;
BEGIN
  IF p_actor IS NULL THEN RAISE EXCEPTION 'WA_VALIDATION: actor is required'; END IF;
  IF p_cap_mr IS NOT NULL AND p_cap_mr <= 0 THEN RAISE EXCEPTION 'WA_VALIDATION: cap must be positive'; END IF;
  SELECT * INTO b FROM wa_staff_settings WHERE tenant_id = p_tenant FOR UPDATE;
  INSERT INTO wa_staff_settings (tenant_id, enabled, monthly_cap_mr, updated_by)
  VALUES (p_tenant, coalesce(p_enabled, false), CASE WHEN p_clear_cap THEN NULL ELSE p_cap_mr END, p_actor)
  ON CONFLICT (tenant_id) DO UPDATE SET
    enabled = coalesce(p_enabled, wa_staff_settings.enabled),
    monthly_cap_mr = CASE WHEN p_clear_cap THEN NULL ELSE coalesce(p_cap_mr, wa_staff_settings.monthly_cap_mr) END,
    updated_by = p_actor, updated_at = now()
  RETURNING * INTO a;
  PERFORM fn_wa__audit('staff_settings', p_tenant::text, to_jsonb(b), to_jsonb(a), p_actor, 'staff whatsapp settings', NULL);
  IF NOT a.enabled THEN
    PERFORM fn_wa__void_unsent(p_tenant, 'staff', NULL, NULL, 'staff_disabled');
  END IF;
  RETURN a;
END $$;

CREATE OR REPLACE FUNCTION fn_wa_staff_target_set(p_tenant UUID, p_event_key TEXT, p_branch UUID, p_role TEXT,
  p_user UUID, p_enabled BOOLEAN, p_actor UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE e wa_event_catalog;
BEGIN
  IF p_actor IS NULL THEN RAISE EXCEPTION 'WA_VALIDATION: actor is required'; END IF;
  SELECT * INTO e FROM wa_event_catalog WHERE event_key = p_event_key AND is_active;
  IF NOT FOUND OR e.audience <> 'staff' THEN RAISE EXCEPTION 'WA_VALIDATION: % is not a staff event', p_event_key; END IF;
  IF p_enabled AND NOT e.has_source THEN RAISE EXCEPTION 'WA_EVENT_NO_SOURCE: %', p_event_key; END IF;
  IF p_enabled AND NOT (e.activity_codes && fn_wa__tenant_activities(p_tenant)) THEN
    RAISE EXCEPTION 'WA_EVENT_NOT_FOR_ACTIVITY: %', p_event_key;
  END IF;
  IF (p_role IS NULL) = (p_user IS NULL) THEN RAISE EXCEPTION 'WA_VALIDATION: give a role OR a user'; END IF;
  IF p_user IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE id = p_user AND tenant_id = p_tenant) THEN
    RAISE EXCEPTION 'WA_NOT_FOUND: user';
  END IF;
  IF p_branch IS NOT NULL AND NOT EXISTS (SELECT 1 FROM branches WHERE id = p_branch AND tenant_id = p_tenant) THEN
    RAISE EXCEPTION 'WA_NOT_FOUND: branch';
  END IF;
  IF p_enabled THEN
    INSERT INTO wa_staff_targets (tenant_id, event_key, branch_id, role, user_id, created_by)
    VALUES (p_tenant, p_event_key, p_branch, p_role, p_user, p_actor) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM wa_staff_targets WHERE tenant_id = p_tenant AND event_key = p_event_key
       AND branch_id IS NOT DISTINCT FROM p_branch AND role IS NOT DISTINCT FROM p_role
       AND user_id IS NOT DISTINCT FROM p_user;
  END IF;
  PERFORM fn_wa__audit('staff_target', p_tenant::text, NULL,
    jsonb_build_object('event', p_event_key, 'branch', p_branch, 'role', p_role, 'user', p_user, 'enabled', p_enabled),
    p_actor, 'staff whatsapp targeting', NULL);
END $$;

-- ---------------------------------------------------------------------------
-- staff consent: ONLY the employee, for themselves, on their CURRENT phone, proven by a one-time code.
-- Nobody can consent on someone else's behalf (actor must equal the user).
-- In the test environment the code is returned to the caller (no real channel exists yet); a live
-- delivery channel for the code is a later, separately approved step.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_wa_staff_consent_request(p_tenant UUID, p_user UUID, p_actor UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE ph TEXT; code TEXT; env TEXT;
BEGIN
  IF p_actor IS NULL OR p_actor <> p_user THEN
    RAISE EXCEPTION 'WA_FORBIDDEN: only the employee can give their own consent';
  END IF;
  ph := fn_wa__member_phone(p_tenant, p_user);
  IF ph IS NULL THEN RAISE EXCEPTION 'WA_VALIDATION: no valid phone on the employee profile'; END IF;
  SELECT environment INTO env FROM wa_accounts WHERE tenant_id = p_tenant AND deleted_at IS NULL;
  IF env IS DISTINCT FROM 'test' THEN
    RAISE EXCEPTION 'WA_NOT_AVAILABLE: phone verification for live accounts is not enabled yet';
  END IF;
  code := lpad((floor(random() * 1000000))::int::text, 6, '0');
  INSERT INTO wa_staff_consents (tenant_id, user_id, phone_e164, status, verify_hash, verify_expires, verify_attempts)
  VALUES (p_tenant, p_user, ph, 'pending', encode(sha256(convert_to(p_tenant::text || p_user::text || ph || code, 'UTF8')), 'hex'),
          now() + interval '10 minutes', 0)
  ON CONFLICT (tenant_id, user_id) DO UPDATE SET
    phone_e164 = EXCLUDED.phone_e164, status = CASE WHEN wa_staff_consents.status = 'granted'
      AND wa_staff_consents.phone_e164 = EXCLUDED.phone_e164 THEN 'granted' ELSE 'pending' END,
    verify_hash = EXCLUDED.verify_hash, verify_expires = EXCLUDED.verify_expires, verify_attempts = 0,
    updated_at = now();
  INSERT INTO wa_staff_consent_events (tenant_id, user_id, phone_e164, action, source, actor_id)
  VALUES (p_tenant, p_user, ph, 'requested', 'staff_self', p_actor);
  RETURN jsonb_build_object('phone_last3', right(ph, 3), 'expires_in_seconds', 600, 'test_code', code);
END $$;

CREATE OR REPLACE FUNCTION fn_wa_staff_consent_confirm(p_tenant UUID, p_user UUID, p_actor UUID, p_code TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE c wa_staff_consents; ph TEXT;
BEGIN
  IF p_actor IS NULL OR p_actor <> p_user THEN
    RAISE EXCEPTION 'WA_FORBIDDEN: only the employee can give their own consent';
  END IF;
  SELECT * INTO c FROM wa_staff_consents WHERE tenant_id = p_tenant AND user_id = p_user FOR UPDATE;
  IF NOT FOUND OR c.verify_hash IS NULL THEN RAISE EXCEPTION 'WA_NOT_FOUND: no pending verification'; END IF;
  ph := fn_wa__member_phone(p_tenant, p_user);
  IF ph IS DISTINCT FROM c.phone_e164 THEN RAISE EXCEPTION 'WA_VALIDATION: phone changed, request a new code'; END IF;
  IF c.verify_expires < now() OR c.verify_attempts >= 5 THEN RAISE EXCEPTION 'WA_VALIDATION: code expired'; END IF;
  IF encode(sha256(convert_to(p_tenant::text || p_user::text || ph || coalesce(p_code, ''), 'UTF8')), 'hex') <> c.verify_hash THEN
    UPDATE wa_staff_consents SET verify_attempts = verify_attempts + 1, updated_at = now()
     WHERE tenant_id = p_tenant AND user_id = p_user;
    INSERT INTO wa_staff_consent_events (tenant_id, user_id, phone_e164, action, source, actor_id)
    VALUES (p_tenant, p_user, ph, 'verify_failed', 'staff_self', p_actor);
    RETURN 'invalid_code';
  END IF;
  UPDATE wa_staff_consents SET status = 'granted', verified_at = now(), granted_at = now(), verify_hash = NULL,
         verify_expires = NULL, revoked_at = NULL, revoke_source = NULL, updated_at = now()
   WHERE tenant_id = p_tenant AND user_id = p_user;
  INSERT INTO wa_staff_consent_events (tenant_id, user_id, phone_e164, action, source, actor_id)
  VALUES (p_tenant, p_user, ph, 'granted', 'staff_self', p_actor);
  RETURN 'granted';
END $$;

-- revoke: by the employee (actor = user), or by the system (actor NULL) for STOP / removal / phone change
CREATE OR REPLACE FUNCTION fn_wa_staff_consent_revoke(p_tenant UUID, p_user UUID, p_actor UUID, p_source TEXT)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE c wa_staff_consents;
BEGIN
  IF p_actor IS NOT NULL AND p_actor <> p_user THEN
    RAISE EXCEPTION 'WA_FORBIDDEN: only the employee can withdraw their own consent here';
  END IF;
  IF p_actor IS NULL AND coalesce(p_source, '') NOT IN ('stop_reply','member_removed','phone_changed') THEN
    RAISE EXCEPTION 'WA_VALIDATION: system revoke source';
  END IF;
  UPDATE wa_staff_consents SET status = 'revoked', revoked_at = now(), revoke_source = coalesce(p_source, 'staff_self'),
         verify_hash = NULL, updated_at = now()
   WHERE tenant_id = p_tenant AND user_id = p_user AND status <> 'revoked'
  RETURNING * INTO c;
  IF FOUND THEN
    INSERT INTO wa_staff_consent_events (tenant_id, user_id, phone_e164, action, source, actor_id)
    VALUES (p_tenant, p_user, c.phone_e164, 'revoked', coalesce(p_source, 'staff_self'), p_actor);
  END IF;
  RETURN fn_wa__void_unsent(p_tenant, 'staff', p_user, NULL, 'staff_consent_revoked');
END $$;

-- STOP / customer consent withdrawal: stop the phone for EVERY audience. When a number is both a customer and
-- an employee, a STOP whose audience cannot be determined must not leave either consent standing.
CREATE OR REPLACE FUNCTION fn_wa__on_consent_revoked()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE x RECORD;
BEGIN
  IF NEW.action <> 'revoked' THEN RETURN NULL; END IF;
  PERFORM fn_wa__void_unsent(NEW.tenant_id, 'customer', NULL, NEW.phone_e164, 'consent_revoked');
  IF NEW.source = 'customer_reply' THEN
    FOR x IN SELECT user_id FROM wa_staff_consents
              WHERE tenant_id = NEW.tenant_id AND phone_e164 = NEW.phone_e164 AND status <> 'revoked' LOOP
      PERFORM fn_wa_staff_consent_revoke(NEW.tenant_id, x.user_id, NULL, 'stop_reply');
    END LOOP;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_wa_on_consent_revoked ON wa_consent_events;
CREATE TRIGGER trg_wa_on_consent_revoked AFTER INSERT ON wa_consent_events
  FOR EACH ROW EXECUTE FUNCTION fn_wa__on_consent_revoked();

-- ---------------------------------------------------------------------------
-- message_create: + audience / recipient user / validity. Old 10-arg signature dropped first (a second
-- overload would break PostgREST); all old positional callers still resolve thanks to the defaults.
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS fn_wa_message_create(UUID, UUID, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, JSONB, TEXT);
CREATE OR REPLACE FUNCTION fn_wa_message_create(p_tenant UUID, p_branch UUID, p_activity TEXT, p_event_key TEXT,
  p_entity TEXT, p_entity_id UUID, p_occurrence_ref TEXT, p_phone TEXT, p_vars JSONB, p_language TEXT DEFAULT 'ar',
  p_audience TEXT DEFAULT 'customer', p_recipient_user UUID DEFAULT NULL, p_valid_until TIMESTAMPTZ DEFAULT NULL,
  p_validity JSONB DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  a wa_accounts; ev wa_event_catalog; v_key TEXT; v_id UUID; ph TEXT; v_cd INT; v_status TEXT := 'queued'; v_reason TEXT;
  v_aud TEXT := coalesce(p_audience, 'customer');
BEGIN
  IF coalesce(trim(p_occurrence_ref), '') = '' THEN RAISE EXCEPTION 'WA_VALIDATION: occurrence_ref is required'; END IF;
  IF v_aud NOT IN ('customer','staff') THEN RAISE EXCEPTION 'WA_VALIDATION: audience'; END IF;
  SELECT * INTO a FROM wa_accounts WHERE tenant_id = p_tenant AND deleted_at IS NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('created', false, 'skipped', 'not_subscribed'); END IF;
  SELECT * INTO ev FROM wa_event_catalog WHERE event_key = p_event_key AND has_source;
  IF NOT FOUND THEN RETURN jsonb_build_object('created', false, 'skipped', 'no_source'); END IF;
  IF ev.audience <> v_aud THEN RAISE EXCEPTION 'WA_VALIDATION: event % is for audience %', p_event_key, ev.audience; END IF;
  IF v_aud = 'staff' THEN
    IF p_recipient_user IS NULL THEN RAISE EXCEPTION 'WA_VALIDATION: staff message needs a user'; END IF;
    -- OFF by default: no work at all while the tenant has not enabled staff WhatsApp
    IF NOT fn_wa__staff_enabled(p_tenant) THEN RETURN jsonb_build_object('created', false, 'skipped', 'staff_disabled'); END IF;
    ph := fn_wa__member_phone(p_tenant, p_recipient_user);   -- never a phone supplied by the caller
    v_key := p_event_key || ':' || p_entity || ':' || coalesce(p_entity_id::text, '-') || ':' || p_occurrence_ref
             || ':staff:' || p_recipient_user;
  ELSE
    ph := fn_wa__normalize_phone(p_phone);
    v_key := p_event_key || ':' || p_entity || ':' || coalesce(p_entity_id::text, '-') || ':' || p_occurrence_ref;
  END IF;
  SELECT id INTO v_id FROM wa_messages WHERE tenant_id = p_tenant AND occurrence_key = v_key;
  IF FOUND THEN RETURN jsonb_build_object('created', false, 'duplicate', true, 'id', v_id); END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text || p_event_key || coalesce(p_entity_id::text, '') || coalesce(ph, ''), 0));
  SELECT id INTO v_id FROM wa_messages WHERE tenant_id = p_tenant AND occurrence_key = v_key;
  IF FOUND THEN RETURN jsonb_build_object('created', false, 'duplicate', true, 'id', v_id); END IF;
  SELECT cooldown_seconds INTO v_cd FROM wa_platform WHERE id = 1;
  IF ph IS NOT NULL AND v_cd > 0 AND EXISTS (
       SELECT 1 FROM wa_messages m WHERE m.tenant_id = p_tenant AND m.event_key = p_event_key
          AND m.entity_id IS NOT DISTINCT FROM p_entity_id AND m.to_phone = ph
          AND m.created_at > now() - make_interval(secs => v_cd)
          AND NOT (m.delivery_status = 'blocked' AND m.block_reason = 'cooldown')) THEN
    v_status := 'blocked'; v_reason := 'cooldown';
  END IF;

  INSERT INTO wa_messages (tenant_id, branch_id, activity_code, event_key, entity, entity_id, occurrence_key,
     recipient_raw, to_phone, country, language, vars, environment, provider, delivery_status, block_reason,
     audience, recipient_user_id, valid_until, validity)
  VALUES (p_tenant, p_branch, p_activity, p_event_key, p_entity, p_entity_id, v_key,
     CASE WHEN v_aud = 'staff' THEN NULL ELSE p_phone END, ph, fn_wa__country(ph),
     coalesce(p_language, 'ar'), coalesce(p_vars, '{}'::jsonb), a.environment, a.provider, v_status, v_reason,
     v_aud, p_recipient_user, p_valid_until, p_validity)
  ON CONFLICT (tenant_id, occurrence_key) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM wa_messages WHERE tenant_id = p_tenant AND occurrence_key = v_key;
    RETURN jsonb_build_object('created', false, 'duplicate', true, 'id', v_id);
  END IF;
  RETURN jsonb_build_object('created', true, 'id', v_id, 'status', v_status, 'reason', v_reason);
END $$;

-- recipient gate shared by prepare and attempt_start (NULL = sendable, else the block reason)
CREATE OR REPLACE FUNCTION fn_wa__recipient_gate(m wa_messages)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF m.valid_until IS NOT NULL AND m.valid_until < now() THEN RETURN 'expired'; END IF;
  IF NOT fn_wa__validity_ok(m.tenant_id, m.validity) THEN RETURN 'event_invalid'; END IF;
  IF m.audience = 'staff' THEN
    IF NOT fn_wa__staff_enabled(m.tenant_id) THEN RETURN 'staff_disabled'; END IF;
    IF NOT fn_wa__staff_targeted(m.tenant_id, m.event_key, m.branch_id, m.recipient_user_id) THEN
      RETURN 'staff_not_targeted';
    END IF;
    IF m.to_phone IS NULL OR NOT fn_wa__staff_consent_ok(m.tenant_id, m.recipient_user_id, m.to_phone) THEN
      RETURN 'staff_no_consent';
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM wa_consents c WHERE c.tenant_id = m.tenant_id AND c.phone_e164 = m.to_phone
                     AND c.status = 'granted') THEN
      RETURN 'no_consent';
    END IF;
  END IF;
  RETURN NULL;
END $$;

-- ---------------------------------------------------------------------------
-- prepare: identical to 351 plus: validity/expiry, audience-specific recipient gate, staff monthly cap.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_wa_message_prepare(p_message UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  m wa_messages; a wa_accounts; pl wa_platform; ev wa_event_catalog; t wa_templates; lim wa_tenant_limits;
  r JSONB; v_enabled BOOLEAN; n_today INT; mr_today BIGINT; v_gate TEXT; v_cap BIGINT; v_used BIGINT; rt wa_rates;
BEGIN
  SELECT * INTO m FROM wa_messages WHERE id = p_message FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: message'; END IF;
  IF m.delivery_status = 'reserved' AND m.open_attempt_id IS NULL THEN
    NULL;  -- resume after a restart (already reserved, never sent); re-checked in attempt_start
  ELSIF m.delivery_status <> 'queued' THEN
    RETURN jsonb_build_object('proceed', false, 'status', m.delivery_status);
  ELSE
    SELECT * INTO pl FROM wa_platform WHERE id = 1;
    SELECT * INTO a FROM wa_accounts WHERE tenant_id = m.tenant_id AND deleted_at IS NULL;
    IF NOT FOUND OR a.link_status <> 'connected' THEN RETURN fn_wa__block(m.id, 'not_connected'); END IF;
    IF a.admin_suspended THEN RETURN fn_wa__block(m.id, 'suspended'); END IF;
    IF NOT a.enabled THEN RETURN fn_wa__block(m.id, 'disabled'); END IF;
    IF a.phone_status IS DISTINCT FROM 'CONNECTED' OR a.name_status IS DISTINCT FROM 'APPROVED' THEN
      RETURN fn_wa__block(m.id, 'phone_not_ready');
    END IF;
    IF a.environment <> m.environment THEN RETURN fn_wa__block(m.id, 'environment_mismatch'); END IF;
    IF m.environment = 'live' AND NOT (pl.live_sending_enabled AND pl.central_billing_status = 'approved'
                                       AND pl.meta_app_status = 'live') THEN
      RETURN fn_wa__block(m.id, 'platform_not_live');
    END IF;
    IF m.to_phone IS NULL THEN RETURN fn_wa__block(m.id, 'invalid_phone'); END IF;
    IF NOT m.country = ANY(pl.allowed_countries) THEN RETURN fn_wa__block(m.id, 'country_not_allowed'); END IF;
    v_gate := fn_wa__recipient_gate(m);
    IF v_gate IS NOT NULL THEN RETURN fn_wa__block(m.id, v_gate); END IF;
    SELECT * INTO ev FROM wa_event_catalog WHERE event_key = m.event_key AND is_active;
    IF NOT FOUND OR m.activity_code IS NULL OR NOT m.activity_code = ANY(ev.activity_codes)
       OR NOT m.activity_code = ANY(fn_wa__tenant_activities(m.tenant_id)) THEN
      RETURN fn_wa__block(m.id, 'event_not_allowed');
    END IF;
    SELECT coalesce((SELECT enabled FROM wa_tenant_events WHERE tenant_id = m.tenant_id AND event_key = m.event_key),
                    ev.default_enabled) INTO v_enabled;
    IF NOT v_enabled THEN RETURN fn_wa__block(m.id, 'event_disabled'); END IF;
    SELECT * INTO t FROM wa_templates WHERE account_id = a.id AND template_key = ev.template_key AND language = m.language;
    IF NOT FOUND OR t.status <> 'APPROVED' OR t.category <> 'UTILITY' THEN
      RETURN fn_wa__block(m.id, 'template_not_approved');
    END IF;
    SELECT * INTO lim FROM wa_tenant_limits WHERE tenant_id = m.tenant_id;
    IF FOUND AND (lim.daily_max_messages IS NOT NULL OR lim.daily_max_mr IS NOT NULL) THEN
      SELECT count(*), coalesce(sum(amount_mr), 0) INTO n_today, mr_today FROM wa_reservations
       WHERE tenant_id = m.tenant_id AND reserved_at >= date_trunc('day', now());
      IF n_today >= coalesce(lim.daily_max_messages, 2147483647)
         OR mr_today >= coalesce(lim.daily_max_mr, 9223372036854775807) THEN
        RETURN fn_wa__block(m.id, 'daily_limit');
      END IF;
    END IF;
    -- optional staff monthly cap: serialised per tenant (lock held to commit, together with the reservation)
    IF m.audience = 'staff' THEN
      SELECT monthly_cap_mr INTO v_cap FROM wa_staff_settings WHERE tenant_id = m.tenant_id;
      IF v_cap IS NOT NULL THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('wa_staff_cap:' || m.tenant_id::text, 0));
        SELECT coalesce(sum(r2.amount_mr), 0) INTO v_used FROM wa_reservations r2 JOIN wa_messages m2 ON m2.id = r2.message_id
         WHERE r2.tenant_id = m.tenant_id AND m2.audience = 'staff' AND r2.status IN ('reserved','settled')
           AND r2.reserved_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh';
        SELECT * INTO rt FROM fn_wa_rate_effective(m.environment, m.country, ev.meta_category, now());
        IF rt.id IS NOT NULL AND v_used + rt.sell_price_mr > v_cap THEN
          RETURN fn_wa__block(m.id, 'staff_monthly_cap');
        END IF;
      END IF;
    END IF;
    r := fn_wa_reserve(m.tenant_id, m.branch_id, m.id, m.country, ev.meta_category, m.environment);
    IF NOT (r->>'ok')::boolean THEN RETURN fn_wa__block(m.id, r->>'code'); END IF;
    UPDATE wa_messages SET delivery_status = 'reserved', billing_status = 'pending', reserved_at = now(),
           updated_at = now() WHERE id = m.id RETURNING * INTO m;
  END IF;

  SELECT * INTO a FROM wa_accounts WHERE tenant_id = m.tenant_id AND deleted_at IS NULL;
  SELECT * INTO ev FROM wa_event_catalog WHERE event_key = m.event_key;
  RETURN jsonb_build_object('proceed', true, 'status', 'reserved', 'message_id', m.id, 'to', m.to_phone,
    'template', ev.template_key, 'language', m.language, 'vars', m.vars, 'phone_number_id', a.phone_number_id,
    'provider', m.provider, 'environment', m.environment);
END $$;

-- attempt_start: the LAST check inside the engine before the provider is called. If the event, consent,
-- settings or targeting is no longer valid, the message is voided (reservation released once) and nothing
-- is sent. Same row lock as fn_wa_message_void.
CREATE OR REPLACE FUNCTION fn_wa_message_attempt_start(p_message UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE m wa_messages; v_id UUID; v_gate TEXT;
BEGIN
  SELECT * INTO m FROM wa_messages WHERE id = p_message FOR UPDATE;
  IF NOT FOUND OR m.delivery_status <> 'reserved' OR m.open_attempt_id IS NOT NULL THEN RETURN NULL; END IF;
  v_gate := fn_wa__recipient_gate(m);
  IF v_gate IS NOT NULL THEN
    PERFORM fn_wa_message_void(m.id, v_gate);
    RETURN NULL;
  END IF;
  INSERT INTO wa_message_attempts (message_id, tenant_id) VALUES (m.id, m.tenant_id) RETURNING id INTO v_id;
  UPDATE wa_messages SET delivery_status = 'sending', open_attempt_id = v_id, attempts = attempts + 1,
         updated_at = now() WHERE id = m.id;
  RETURN v_id;
END $$;

-- usage report: customers vs staff, per branch and event (amounts in milli-riyal)
CREATE OR REPLACE FUNCTION fn_wa_usage_report(p_tenant UUID, p_from TIMESTAMPTZ, p_to TIMESTAMPTZ)
RETURNS TABLE (audience TEXT, branch_id UUID, event_key TEXT, messages BIGINT, reserved_mr BIGINT, settled_mr BIGINT,
               released_mr BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT m.audience, m.branch_id, m.event_key, count(*),
         coalesce(sum(r.amount_mr) FILTER (WHERE r.status = 'reserved'), 0)::bigint,
         coalesce(sum(r.amount_mr) FILTER (WHERE r.status = 'settled'), 0)::bigint,
         coalesce(sum(r.amount_mr) FILTER (WHERE r.status = 'released'), 0)::bigint
    FROM wa_messages m JOIN wa_reservations r ON r.message_id = m.id
   WHERE m.tenant_id = p_tenant AND r.reserved_at >= p_from AND r.reserved_at < p_to
   GROUP BY m.audience, m.branch_id, m.event_key;
$$;

-- ---------------------------------------------------------------------------
-- permission: managing staff WhatsApp (owner by default; owner can grant it on)
-- ---------------------------------------------------------------------------
INSERT INTO permissions (name, resource, action, description) VALUES
  ('whatsapp.staff.manage', 'whatsapp', 'staff', 'Enable / target / cap WhatsApp notifications to employees')
ON CONFLICT (name) DO NOTHING;
INSERT INTO role_permissions (role, permission_key, is_granted) VALUES
  ('superadmin', 'whatsapp.staff.manage', true),
  ('owner',      'whatsapp.staff.manage', true)
ON CONFLICT (role, permission_key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- grants (same rules as 349/351)
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT; f RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY['wa_staff_settings','wa_staff_targets','wa_staff_consents','wa_staff_consent_events'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('REVOKE ALL ON %I FROM service_role', t);
      EXECUTE format('GRANT SELECT ON %I TO service_role', t);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = 'tenant_session_isolation') THEN
      EXECUTE format($p$CREATE POLICY tenant_session_isolation ON %I FOR ALL
        USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
        WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid)$p$, t);
    END IF;
  END LOOP;
  -- the verification hash is never readable by the API
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    REVOKE SELECT ON wa_staff_consents FROM service_role;
    GRANT SELECT (tenant_id, user_id, phone_e164, status, verified_at, granted_at, revoked_at, revoke_source, updated_at)
      ON wa_staff_consents TO service_role;
  END IF;

  FOR f IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname LIKE 'fn\_wa\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f.sig);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', f.sig); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', f.sig); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      IF f.proname LIKE 'fn\_wa\_\_%' OR f.proname IN ('fn_wa_append_only','fn_wa_rates_guard','fn_wa_ledger_guard','fn_wa_on_booking_event') THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM service_role', f.sig);
      ELSE
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
      END IF;
    END IF;
  END LOOP;
END $$;

-- ROLLBACK (down, dev only, before any staff message exists): DROP TRIGGER trg_wa_on_consent_revoked ON wa_consent_events;
--   DROP TABLE wa_staff_consent_events, wa_staff_consents, wa_staff_targets, wa_staff_settings;
--   re-run the 351 definitions of fn_wa_message_create / _prepare / _attempt_start (after dropping the 14-arg create);
--   messages keep their audience column (all 'customer' for pre-existing rows). Nothing already sent is touched.
