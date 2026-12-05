-- 354_notification_orchestrator.sql   (PENDING — dev/test only). DESIGN_UNIFIED_NOTIFICATIONS (approved 2026-11-29).
-- Unified multi-channel notifications ON TOP OF the existing pieces (nothing rebuilt):
--   event transport  = domain_events_outbox (018/022)  — event types 'notify.*'
--   in-app           = notifications table + core InAppChannel (001)
--   WhatsApp         = phase B/C engine + 353 (audience, void, staff)
--   Web Push         = tracking_push_subscriptions (323)
-- New: routes, tenant channel toggles, per-channel dispatch rows (status / dedupe / retry), push delivery
-- records (unknown handling), the shared atomic WhatsApp hand-off used by BOTH the legacy booking path and
-- the orchestrator, and recovery from the durable business sources (booking_events, wash_jobs).
--
-- Guarantee model (why "in the same transaction" and "never fails the business" do not conflict):
--   * the notification write happens INSIDE the business transaction but in its own SUBTRANSACTION
--     (BEGIN … EXCEPTION). Business rolls back  => the event rolls back with it (no notification for an
--     operation that did not happen). Notification write fails => only the subtransaction rolls back, the
--     business commits, and the event is RECOVERED later from the durable business record
--     (booking_events row / wash_jobs.ready_at) by fn_notify_recover. Nothing is lost silently.
--   * a failure of the business database itself aborts the whole operation: there is nothing to notify.
-- All switches are OFF by default (emit_enabled = false; legacy direct WhatsApp path stays as in 351).

-- ---------------------------------------------------------------------------
-- platform switches
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notification_platform (
  id                     INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  emit_enabled           BOOLEAN NOT NULL DEFAULT false,   -- write notify.* events (triggers / app emitters)
  legacy_booking_direct  BOOLEAN NOT NULL DEFAULT true,    -- 351 direct booking -> WhatsApp path still active
  recover_lookback_hours INT NOT NULL DEFAULT 24 CHECK (recover_lookback_hours BETWEEN 1 AND 168),
  updated_by             UUID,
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO notification_platform (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS notification_audit (
  id         BIGSERIAL PRIMARY KEY,
  tenant_id  UUID,
  area       TEXT NOT NULL,
  before     JSONB,
  after      JSONB,
  actor_id   UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- routes (platform): event x channel x audience. has_source=false => can never be enabled / fanned out.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notification_routes (
  event_type          TEXT NOT NULL CHECK (event_type LIKE 'notify.%'),
  channel             TEXT NOT NULL CHECK (channel ~ '^[a-z_]+$'),          -- whatsapp | web_push | in_app | sms (future)
  audience            TEXT NOT NULL CHECK (audience IN ('customer','staff')),
  activity_codes      TEXT[] NOT NULL CHECK (cardinality(activity_codes) > 0),
  has_source          BOOLEAN NOT NULL DEFAULT true,
  default_enabled     BOOLEAN NOT NULL DEFAULT true,
  mode                TEXT NOT NULL DEFAULT 'queued' CHECK (mode IN ('inline','queued')),
  validity_seconds    INT CHECK (validity_seconds IS NULL OR validity_seconds > 0),
  max_attempts        INT NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 50),
  required_permission TEXT,                                                  -- staff in-app: who may receive
  PRIMARY KEY (event_type, channel, audience)
);
INSERT INTO notification_routes (event_type, channel, audience, activity_codes, has_source, default_enabled, mode,
  validity_seconds, max_attempts, required_permission) VALUES
  ('notify.booking.reservation_confirmed', 'whatsapp', 'customer', ARRAY['restaurant','cafe','car_wash','workshop','services'], true, true,  'queued', NULL, 5, NULL),
  ('notify.booking.waitlist_called',       'whatsapp', 'customer', ARRAY['restaurant','cafe','car_wash','workshop','services'], true, true,  'queued', 1800, 5, NULL),
  ('notify.booking.reservation_created',   'in_app',   'staff',    ARRAY['restaurant','cafe','car_wash','workshop','services'], true, true,  'queued', 86400, 5, 'booking.view'),
  ('notify.booking.reservation_created',   'whatsapp', 'staff',    ARRAY['restaurant','cafe','car_wash','workshop','services'], true, true,  'queued', 86400, 5, NULL),
  ('notify.wash.car_ready',                'web_push', 'customer', ARRAY['car_wash'], true, true,  'inline', 1800, 3, NULL),
  ('notify.wash.car_ready',                'whatsapp', 'customer', ARRAY['car_wash'], true, true,  'queued', 1800, 5, NULL),
  -- no operational source yet: listed so the catalog is complete, but never offered / enabled / fanned out
  ('notify.order.ready',                   'whatsapp', 'customer', ARRAY['restaurant','cafe'], false, false, 'queued', 1800, 5, NULL),
  ('notify.workshop.vehicle_ready',        'whatsapp', 'customer', ARRAY['workshop'], false, false, 'queued', 1800, 5, NULL)
ON CONFLICT (event_type, channel, audience) DO NOTHING;

-- tenant (and optional branch) toggles. WhatsApp is NOT toggled here: its single source of truth stays in
-- wa_tenant_events / wa_staff_settings / wa_staff_targets (no duplicated settings).
CREATE TABLE IF NOT EXISTS tenant_notification_channels (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id),
  event_type  TEXT NOT NULL,
  channel     TEXT NOT NULL,
  audience    TEXT NOT NULL,
  branch_id   UUID,
  enabled     BOOLEAN NOT NULL,
  updated_by  UUID,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (event_type, channel, audience) REFERENCES notification_routes(event_type, channel, audience)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_notification_channels ON tenant_notification_channels
  (tenant_id, event_type, channel, audience, coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ---------------------------------------------------------------------------
-- event-level dedupe on the EXISTING outbox (notify.* only; other event types untouched)
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_outbox_notify_source ON domain_events_outbox ((payload->>'source_event'))
  WHERE event_type LIKE 'notify.%';
CREATE UNIQUE INDEX IF NOT EXISTS uq_outbox_notify_occurrence ON domain_events_outbox
  (tenant_id, event_type, (payload->>'occurrence_key'))
  WHERE event_type LIKE 'notify.%';

-- ---------------------------------------------------------------------------
-- dispatches: one row per (event occurrence x channel x audience x recipient). The UNIQUE dispatch_key is
-- the shared atomic claim for the legacy path AND the orchestrator. Rows are never deleted (no soft delete).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notification_dispatches (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id),
  branch_id       UUID,
  outbox_event_id UUID,
  event_type      TEXT NOT NULL,
  occurrence_key  TEXT NOT NULL,
  channel         TEXT NOT NULL,
  audience        TEXT NOT NULL CHECK (audience IN ('customer','staff')),
  recipient_key   TEXT NOT NULL,
  dispatch_key    TEXT NOT NULL,
  mode            TEXT NOT NULL DEFAULT 'queued' CHECK (mode IN ('inline','queued')),
  payload         JSONB NOT NULL DEFAULT '{}'::jsonb,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
                    'pending','sending','retry','sent','handed_off','skipped','failed','expired','unknown')),
  attempts        INT NOT NULL DEFAULT 0,
  max_attempts    INT NOT NULL DEFAULT 5,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_until     TIMESTAMPTZ,
  channel_ref     TEXT,            -- e.g. wa_messages.id (its own status lives there, not copied here)
  last_error      TEXT,
  created_by_path TEXT NOT NULL DEFAULT 'orchestrator' CHECK (created_by_path IN ('orchestrator','legacy')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at      TIMESTAMPTZ,
  finished_at     TIMESTAMPTZ,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_notification_dispatch UNIQUE (tenant_id, dispatch_key)
);
CREATE INDEX IF NOT EXISTS idx_notification_dispatch_due ON notification_dispatches (next_attempt_at)
  WHERE status IN ('pending','retry');
CREATE INDEX IF NOT EXISTS idx_notification_dispatch_sending ON notification_dispatches (started_at)
  WHERE status = 'sending';
CREATE INDEX IF NOT EXISTS idx_notification_dispatch_tenant ON notification_dispatches (tenant_id, branch_id, created_at DESC);

-- Web Push: one row per (dispatch, subscription) BEFORE the provider is called. A row left 'sending' by a
-- crashed worker becomes 'unknown' and is NEVER re-sent automatically (sent_at alone is not the guard).
CREATE TABLE IF NOT EXISTS notification_push_deliveries (
  dispatch_id     UUID NOT NULL REFERENCES notification_dispatches(id),
  subscription_id UUID NOT NULL,
  tenant_id       UUID NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('sending','sent','gone','failed','unknown')),
  attempts        INT NOT NULL DEFAULT 1,
  error           TEXT,
  started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at     TIMESTAMPTZ,
  PRIMARY KEY (dispatch_id, subscription_id)
);

-- ---------------------------------------------------------------------------
-- emit (event level). Idempotent on (tenant, event_type, occurrence_key).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_notify_emit(p_tenant UUID, p_branch UUID, p_event_type TEXT, p_aggregate_type TEXT,
  p_aggregate_id UUID, p_occurrence_key TEXT, p_payload JSONB)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_id UUID; v_payload JSONB;
BEGIN
  IF p_event_type NOT LIKE 'notify.%' THEN RAISE EXCEPTION 'NOTIFY_VALIDATION: event type'; END IF;
  IF coalesce(trim(p_occurrence_key), '') = '' THEN RAISE EXCEPTION 'NOTIFY_VALIDATION: occurrence_key is required'; END IF;
  IF NOT (SELECT emit_enabled FROM notification_platform WHERE id = 1) THEN RETURN NULL; END IF;
  v_payload := coalesce(p_payload, '{}'::jsonb) || jsonb_build_object('occurrence_key', p_occurrence_key, 'branch_id', p_branch);
  INSERT INTO domain_events_outbox (tenant_id, event_type, aggregate_type, aggregate_id, payload)
  VALUES (p_tenant, p_event_type, p_aggregate_type, p_aggregate_id, v_payload)
  ON CONFLICT (tenant_id, event_type, (payload->>'occurrence_key')) WHERE event_type LIKE 'notify.%' DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM domain_events_outbox
     WHERE tenant_id = p_tenant AND event_type = p_event_type AND payload->>'occurrence_key' = p_occurrence_key;
  END IF;
  RETURN v_id;
END $$;

-- payload builders for the booking source (used by the trigger AND by recovery => identical keys)
CREATE OR REPLACE FUNCTION fn_notify__emit_booking_event(p_event_id BIGINT)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE ev RECORD; rv RECORD; wl RECORD; biz TEXT; n INT := 0; v_time TEXT;
BEGIN
  SELECT * INTO ev FROM booking_events WHERE id = p_event_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  SELECT name INTO biz FROM tenants WHERE id = ev.tenant_id;
  IF ev.action IN ('reservation.create','reservation.edit') THEN
    EXECUTE 'SELECT id, branch_id, activity_code, customer_phone, start_at, status FROM table_reservations WHERE id = $1'
      INTO rv USING ev.entity_id;
    IF rv.id IS NULL OR rv.status <> 'confirmed' THEN RETURN 0; END IF;
    v_time := to_char(rv.start_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI');
    IF rv.customer_phone IS NOT NULL THEN
      PERFORM fn_notify_emit(ev.tenant_id, rv.branch_id, 'notify.booking.reservation_confirmed', 'reservation', rv.id,
        'reservation:' || rv.id || ':start:' || extract(epoch FROM rv.start_at)::bigint,
        jsonb_build_object('activity', rv.activity_code, 'phone', rv.customer_phone, 'entity', 'reservation',
          'entity_id', rv.id, 'wa_event_key', CASE WHEN rv.activity_code = 'workshop' THEN 'appointment_confirmed' ELSE 'reservation_confirmed' END,
          'wa_occurrence_ref', 'start:' || extract(epoch FROM rv.start_at)::bigint,
          'vars', jsonb_build_object('business', biz, 'time', v_time),
          'validity', jsonb_build_object('kind', 'reservation', 'id', rv.id, 'start_epoch', extract(epoch FROM rv.start_at)::bigint),
          'valid_until', rv.start_at, 'source_event', ev.id));
      n := n + 1;
    END IF;
    IF ev.action = 'reservation.create' THEN
      PERFORM fn_notify_emit(ev.tenant_id, rv.branch_id, 'notify.booking.reservation_created', 'reservation', rv.id,
        'booking_event:' || ev.id,
        jsonb_build_object('activity', rv.activity_code, 'entity', 'reservation', 'entity_id', rv.id,
          'wa_event_key', 'staff_new_booking', 'wa_occurrence_ref', 'event:' || ev.id,
          'vars', jsonb_build_object('business', biz, 'time', v_time),
          'validity', jsonb_build_object('kind', 'reservation_any', 'id', rv.id), 'source_event', ev.id));
      n := n + 1;
    END IF;
  ELSIF ev.action = 'waitlist.call' THEN
    EXECUTE 'SELECT id, branch_id, activity_code, customer_phone, number FROM waitlist_entries WHERE id = $1'
      INTO wl USING ev.entity_id;
    IF wl.id IS NOT NULL AND wl.customer_phone IS NOT NULL THEN
      PERFORM fn_notify_emit(ev.tenant_id, wl.branch_id, 'notify.booking.waitlist_called', 'waitlist', wl.id,
        'booking_event:' || ev.id,
        jsonb_build_object('activity', wl.activity_code, 'phone', wl.customer_phone, 'entity', 'waitlist',
          'entity_id', wl.id, 'wa_event_key', 'waitlist_called', 'wa_occurrence_ref', 'event:' || ev.id,
          'vars', jsonb_build_object('business', biz, 'number', wl.number),
          'validity', jsonb_build_object('kind', 'waitlist', 'id', wl.id), 'source_event', ev.id));
      n := n + 1;
    END IF;
  END IF;
  RETURN n;
END $$;

-- trigger on booking_events: subtransaction => never fails the booking; a failure is recovered from
-- booking_events itself (durable) by fn_notify_recover.
CREATE OR REPLACE FUNCTION fn_notify_on_booking_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NOT (SELECT emit_enabled FROM notification_platform WHERE id = 1) THEN RETURN NULL; END IF;
  BEGIN
    PERFORM fn_notify__emit_booking_event(NEW.id);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'notify emit deferred to recovery for booking event %: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END $$;

DO $$
BEGIN
  IF to_regclass('public.booking_events') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_notify_on_booking_event ON booking_events;
    CREATE TRIGGER trg_notify_on_booking_event AFTER INSERT ON booking_events
      FOR EACH ROW WHEN (NEW.action IN ('reservation.create','reservation.edit','waitlist.call'))
      EXECUTE FUNCTION fn_notify_on_booking_event();
  END IF;
END $$;

-- wash "car ready" (app-side emitter after the status change; recovery reads wash_jobs.ready_at)
CREATE OR REPLACE FUNCTION fn_notify_emit_car_ready(p_tenant UUID, p_job UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE j RECORD; biz TEXT; ph TEXT;
BEGIN
  IF to_regclass('public.wash_jobs') IS NULL THEN RETURN NULL; END IF;
  EXECUTE 'SELECT id, tenant_id, branch_id, plate, status, customer_id FROM wash_jobs WHERE id = $1 AND tenant_id = $2'
    INTO j USING p_job, p_tenant;
  IF j.id IS NULL OR j.status <> 'ready' THEN RETURN NULL; END IF;
  SELECT name INTO biz FROM tenants WHERE id = p_tenant;
  IF j.customer_id IS NOT NULL THEN
    SELECT phone INTO ph FROM customers WHERE id = j.customer_id AND tenant_id = p_tenant;
  END IF;
  RETURN fn_notify_emit(p_tenant, j.branch_id, 'notify.wash.car_ready', 'wash_job', j.id, 'wash_job:' || j.id || ':ready',
    jsonb_build_object('activity', 'car_wash', 'phone', ph, 'entity', 'wash_job', 'entity_id', j.id,
      'wa_event_key', 'car_ready', 'wa_occurrence_ref', 'ready',
      'vars', jsonb_build_object('business', coalesce(biz, ''), 'plate', j.plate),
      'validity', jsonb_build_object('kind', 'wash_job', 'id', j.id)));
END $$;

-- ---------------------------------------------------------------------------
-- dispatch claim (shared, atomic) + WhatsApp hand-off (shared by legacy path and orchestrator)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_notify__claim(p_tenant UUID, p_branch UUID, p_outbox UUID, p_event_type TEXT,
  p_occurrence TEXT, p_channel TEXT, p_audience TEXT, p_recipient TEXT, p_mode TEXT, p_payload JSONB,
  p_valid_until TIMESTAMPTZ, p_max_attempts INT, p_path TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_key TEXT := p_event_type || ':' || p_occurrence || ':' || p_channel || ':' || p_audience || ':' || p_recipient;
        v_id UUID;
BEGIN
  INSERT INTO notification_dispatches (tenant_id, branch_id, outbox_event_id, event_type, occurrence_key, channel, audience,
    recipient_key, dispatch_key, mode, payload, valid_until, max_attempts, created_by_path)
  VALUES (p_tenant, p_branch, p_outbox, p_event_type, p_occurrence, p_channel, p_audience, p_recipient, v_key,
    coalesce(p_mode, 'queued'), coalesce(p_payload, '{}'::jsonb), p_valid_until, coalesce(p_max_attempts, 5), p_path)
  ON CONFLICT (tenant_id, dispatch_key) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM notification_dispatches WHERE tenant_id = p_tenant AND dispatch_key = v_key;
  END IF;
  RETURN v_id;
END $$;

-- WhatsApp hand-off: under the dispatch row lock, create the engine message exactly once and record its id.
-- Everything after this (consent, money, retries, unknown) belongs to the WhatsApp engine.
CREATE OR REPLACE FUNCTION fn_notify_wa_handoff(p_dispatch UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE d notification_dispatches; p JSONB; r JSONB;
BEGIN
  SELECT * INTO d FROM notification_dispatches WHERE id = p_dispatch FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOTIFY_NOT_FOUND: dispatch'; END IF;
  IF d.channel <> 'whatsapp' THEN RAISE EXCEPTION 'NOTIFY_VALIDATION: not a whatsapp dispatch'; END IF;
  IF d.channel_ref IS NOT NULL OR d.status IN ('handed_off','skipped','expired','failed') THEN
    RETURN jsonb_build_object('status', d.status, 'ref', d.channel_ref, 'duplicate', true);
  END IF;
  p := d.payload;
  IF d.valid_until IS NOT NULL AND d.valid_until < now() OR NOT fn_wa__validity_ok(d.tenant_id, p->'validity') THEN
    UPDATE notification_dispatches SET status = 'expired', finished_at = now(), updated_at = now() WHERE id = d.id;
    RETURN jsonb_build_object('status', 'expired');
  END IF;
  r := fn_wa_message_create(d.tenant_id, d.branch_id, p->>'activity', p->>'wa_event_key', p->>'entity',
         (p->>'entity_id')::uuid, p->>'wa_occurrence_ref', p->>'phone', p->'vars', coalesce(p->>'language', 'ar'),
         d.audience, CASE WHEN d.audience = 'staff' THEN substr(d.recipient_key, 6)::uuid END,
         d.valid_until, p->'validity');
  IF r ? 'id' AND r->>'id' IS NOT NULL THEN
    UPDATE notification_dispatches SET status = 'handed_off', channel_ref = r->>'id', attempts = attempts + 1,
           finished_at = now(), updated_at = now() WHERE id = d.id;
    RETURN jsonb_build_object('status', 'handed_off', 'ref', r->>'id', 'engine', r);
  END IF;
  UPDATE notification_dispatches SET status = 'skipped', last_error = r->>'skipped', attempts = attempts + 1,
         finished_at = now(), updated_at = now() WHERE id = d.id;
  RETURN jsonb_build_object('status', 'skipped', 'reason', r->>'skipped');
END $$;

-- legacy 351 path re-routed through the SAME claim + hand-off (replaces the body of fn_wa__process_booking_event;
-- the trigger and its failure journal from 351 are unchanged). Switch: notification_platform.legacy_booking_direct.
CREATE OR REPLACE FUNCTION fn_wa__process_booking_event(p_event_id BIGINT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE ev RECORD; rv RECORD; wl RECORD; biz TEXT; v_d UUID; ph TEXT;
BEGIN
  IF NOT (SELECT legacy_booking_direct FROM notification_platform WHERE id = 1) THEN RETURN; END IF;
  SELECT * INTO ev FROM booking_events WHERE id = p_event_id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT name INTO biz FROM tenants WHERE id = ev.tenant_id;
  IF ev.action IN ('reservation.create','reservation.edit') THEN
    SELECT id, branch_id, activity_code, customer_phone, start_at, status INTO rv FROM table_reservations WHERE id = ev.entity_id;
    IF rv.customer_phone IS NOT NULL THEN
      ph := coalesce(fn_wa__normalize_phone(rv.customer_phone), 'raw:' || rv.customer_phone);
      v_d := fn_notify__claim(ev.tenant_id, rv.branch_id, NULL, 'notify.booking.reservation_confirmed',
        'reservation:' || rv.id || ':start:' || extract(epoch FROM rv.start_at)::bigint, 'whatsapp', 'customer', 'phone:' || ph,
        'queued', jsonb_build_object('activity', rv.activity_code, 'phone', rv.customer_phone, 'entity', 'reservation',
          'entity_id', rv.id, 'wa_event_key', CASE WHEN rv.activity_code = 'workshop' THEN 'appointment_confirmed' ELSE 'reservation_confirmed' END,
          'wa_occurrence_ref', 'start:' || extract(epoch FROM rv.start_at)::bigint,
          'vars', jsonb_build_object('business', biz, 'time', to_char(rv.start_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI')),
          'validity', jsonb_build_object('kind', 'reservation', 'id', rv.id, 'start_epoch', extract(epoch FROM rv.start_at)::bigint)),
        rv.start_at, 5, 'legacy');
      PERFORM fn_notify_wa_handoff(v_d);
    END IF;
  ELSIF ev.action = 'waitlist.call' THEN
    SELECT id, branch_id, activity_code, customer_phone, number INTO wl FROM waitlist_entries WHERE id = ev.entity_id;
    IF wl.customer_phone IS NOT NULL THEN
      ph := coalesce(fn_wa__normalize_phone(wl.customer_phone), 'raw:' || wl.customer_phone);
      v_d := fn_notify__claim(ev.tenant_id, wl.branch_id, NULL, 'notify.booking.waitlist_called', 'booking_event:' || ev.id,
        'whatsapp', 'customer', 'phone:' || ph, 'queued',
        jsonb_build_object('activity', wl.activity_code, 'phone', wl.customer_phone, 'entity', 'waitlist', 'entity_id', wl.id,
          'wa_event_key', 'waitlist_called', 'wa_occurrence_ref', 'event:' || ev.id,
          'vars', jsonb_build_object('business', biz, 'number', wl.number),
          'validity', jsonb_build_object('kind', 'waitlist', 'id', wl.id)),
        now() + interval '1800 seconds', 5, 'legacy');
      PERFORM fn_notify_wa_handoff(v_d);
    END IF;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- fan-out: outbox event -> dispatch rows (routing by activity, tenant/branch toggles, recipients). Idempotent.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_notify__route_enabled(p_tenant UUID, p_branch UUID, rt notification_routes)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(
    (SELECT enabled FROM tenant_notification_channels c WHERE c.tenant_id = p_tenant AND c.event_type = rt.event_type
        AND c.channel = rt.channel AND c.audience = rt.audience AND c.branch_id = p_branch),
    (SELECT enabled FROM tenant_notification_channels c WHERE c.tenant_id = p_tenant AND c.event_type = rt.event_type
        AND c.channel = rt.channel AND c.audience = rt.audience AND c.branch_id IS NULL),
    rt.default_enabled);
$$;

-- staff recipients for in-app: active members with the route permission, scoped to the event's branch
CREATE OR REPLACE FUNCTION fn_notify__staff_by_permission(p_tenant UUID, p_branch UUID, p_permission TEXT)
RETURNS TABLE (user_id UUID) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT u.id FROM users u
   WHERE u.tenant_id = p_tenant AND u.is_active AND u.deleted_at IS NULL
     AND (u.branch_id IS NULL OR p_branch IS NULL OR u.branch_id = p_branch)
     AND EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role = u.role AND rp.permission_key = p_permission
                   AND rp.is_granted);
$$;

CREATE OR REPLACE FUNCTION fn_notify_fanout(p_outbox UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  o domain_events_outbox; p JSONB; rt notification_routes; v_branch UUID; v_occ TEXT; v_valid TIMESTAMPTZ;
  v_ids UUID[] := '{}'; v_id UUID; x RECORD; ph TEXT; acts TEXT[];
BEGIN
  SELECT * INTO o FROM domain_events_outbox WHERE id = p_outbox;
  IF NOT FOUND OR o.event_type NOT LIKE 'notify.%' THEN RETURN jsonb_build_object('dispatches', '[]'::jsonb); END IF;
  p := o.payload;
  v_branch := (p->>'branch_id')::uuid;
  v_occ := p->>'occurrence_key';
  acts := fn_wa__tenant_activities(o.tenant_id);
  FOR rt IN SELECT * FROM notification_routes WHERE event_type = o.event_type AND has_source LOOP
    CONTINUE WHEN NOT (p->>'activity') = ANY(rt.activity_codes) OR NOT (p->>'activity') = ANY(acts);
    v_valid := coalesce((p->>'valid_until')::timestamptz,
                        CASE WHEN rt.validity_seconds IS NOT NULL THEN o.created_at + make_interval(secs => rt.validity_seconds) END);
    IF rt.channel = 'whatsapp' THEN
      -- WhatsApp decides its own enablement; no account = zero work
      CONTINUE WHEN NOT EXISTS (SELECT 1 FROM wa_accounts WHERE tenant_id = o.tenant_id AND deleted_at IS NULL);
      IF rt.audience = 'customer' THEN
        CONTINUE WHEN p->>'phone' IS NULL;
        ph := coalesce(fn_wa__normalize_phone(p->>'phone'), 'raw:' || (p->>'phone'));
        v_id := fn_notify__claim(o.tenant_id, v_branch, o.id, o.event_type, v_occ, 'whatsapp', 'customer', 'phone:' || ph,
                  rt.mode, p, v_valid, rt.max_attempts, 'orchestrator');
        v_ids := v_ids || v_id;
      ELSE
        CONTINUE WHEN NOT fn_wa__staff_enabled(o.tenant_id);    -- OFF by default
        FOR x IN SELECT DISTINCT u.id FROM users u
                  WHERE u.tenant_id = o.tenant_id AND u.is_active AND u.deleted_at IS NULL
                    AND fn_wa__staff_targeted(o.tenant_id, p->>'wa_event_key', v_branch, u.id) LOOP
          v_id := fn_notify__claim(o.tenant_id, v_branch, o.id, o.event_type, v_occ, 'whatsapp', 'staff', 'user:' || x.id,
                    rt.mode, p, v_valid, rt.max_attempts, 'orchestrator');
          v_ids := v_ids || v_id;
        END LOOP;
      END IF;
    ELSIF rt.channel = 'in_app' AND rt.audience = 'staff' THEN
      CONTINUE WHEN NOT fn_notify__route_enabled(o.tenant_id, v_branch, rt) OR rt.required_permission IS NULL;
      FOR x IN SELECT user_id FROM fn_notify__staff_by_permission(o.tenant_id, v_branch, rt.required_permission) LOOP
        v_id := fn_notify__claim(o.tenant_id, v_branch, o.id, o.event_type, v_occ, 'in_app', 'staff', 'user:' || x.user_id,
                  rt.mode, p, v_valid, rt.max_attempts, 'orchestrator');
        v_ids := v_ids || v_id;
      END LOOP;
    ELSIF rt.channel = 'web_push' AND rt.audience = 'customer' THEN
      -- customer tracking-page subscribers of this job (resolved at send time); never staff
      CONTINUE WHEN NOT fn_notify__route_enabled(o.tenant_id, v_branch, rt);
      v_id := fn_notify__claim(o.tenant_id, v_branch, o.id, o.event_type, v_occ, 'web_push', 'customer',
                (p->>'entity') || ':' || (p->>'entity_id'), rt.mode, p, v_valid, rt.max_attempts, 'orchestrator');
      v_ids := v_ids || v_id;
    ELSE
      -- a channel with a route but no adapter yet (e.g. sms): recorded, never sent
      CONTINUE WHEN NOT fn_notify__route_enabled(o.tenant_id, v_branch, rt);
      v_id := fn_notify__claim(o.tenant_id, v_branch, o.id, o.event_type, v_occ, rt.channel, rt.audience, 'route',
                rt.mode, p, v_valid, rt.max_attempts, 'orchestrator');
      v_ids := v_ids || v_id;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('dispatches', to_jsonb(v_ids));
END $$;

-- ---------------------------------------------------------------------------
-- dispatch life cycle (per channel, independent)
-- ---------------------------------------------------------------------------
-- begin: pending/retry -> sending (exclusive). Stale/invalid => expired, nothing sent.
CREATE OR REPLACE FUNCTION fn_notify_dispatch_begin(p_dispatch UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE d notification_dispatches;
BEGIN
  SELECT * INTO d FROM notification_dispatches WHERE id = p_dispatch FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN jsonb_build_object('proceed', false, 'status', 'busy'); END IF;
  IF d.status NOT IN ('pending','retry') OR d.next_attempt_at > now() THEN
    RETURN jsonb_build_object('proceed', false, 'status', d.status);
  END IF;
  IF (d.valid_until IS NOT NULL AND d.valid_until < now()) OR NOT fn_wa__validity_ok(d.tenant_id, d.payload->'validity') THEN
    UPDATE notification_dispatches SET status = 'expired', finished_at = now(), updated_at = now() WHERE id = d.id;
    RETURN jsonb_build_object('proceed', false, 'status', 'expired');
  END IF;
  UPDATE notification_dispatches SET status = 'sending', attempts = attempts + 1, started_at = now(), updated_at = now()
   WHERE id = d.id RETURNING * INTO d;
  RETURN jsonb_build_object('proceed', true, 'dispatch', to_jsonb(d));
END $$;

-- finish: sending -> sent | skipped | failed | retry (backoff; max attempts -> failed) | unknown
CREATE OR REPLACE FUNCTION fn_notify_dispatch_finish(p_dispatch UUID, p_status TEXT, p_ref TEXT, p_error TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE d notification_dispatches; v TEXT := p_status;
BEGIN
  IF p_status NOT IN ('sent','skipped','failed','retry','unknown') THEN RAISE EXCEPTION 'NOTIFY_VALIDATION: status'; END IF;
  SELECT * INTO d FROM notification_dispatches WHERE id = p_dispatch FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOTIFY_NOT_FOUND: dispatch'; END IF;
  IF d.status <> 'sending' THEN RETURN 'ignored:' || d.status; END IF;
  IF v = 'retry' AND d.attempts >= d.max_attempts THEN v := 'failed'; END IF;
  UPDATE notification_dispatches SET status = v, channel_ref = coalesce(p_ref, channel_ref), last_error = p_error,
         next_attempt_at = CASE WHEN v = 'retry' THEN now() + make_interval(secs => least(3600, 5 * power(2, attempts)::int)) ELSE next_attempt_at END,
         finished_at = CASE WHEN v = 'retry' THEN NULL ELSE now() END, updated_at = now()
   WHERE id = d.id;
  RETURN v;
END $$;

-- Web Push per subscription: begin returns false when this subscription must not be (re)sent
CREATE OR REPLACE FUNCTION fn_notify_push_begin(p_dispatch UUID, p_subscription UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE d notification_dispatches; pd notification_push_deliveries;
BEGIN
  SELECT * INTO d FROM notification_dispatches WHERE id = p_dispatch;
  IF NOT FOUND OR d.status <> 'sending' THEN RETURN false; END IF;
  INSERT INTO notification_push_deliveries (dispatch_id, subscription_id, tenant_id, status)
  VALUES (p_dispatch, p_subscription, d.tenant_id, 'sending')
  ON CONFLICT (dispatch_id, subscription_id) DO NOTHING;
  IF FOUND THEN RETURN true; END IF;
  -- only a definite transient failure may be retried; sending/sent/gone/unknown never
  UPDATE notification_push_deliveries SET status = 'sending', attempts = attempts + 1, started_at = now(), error = NULL
   WHERE dispatch_id = p_dispatch AND subscription_id = p_subscription AND status = 'failed'
  RETURNING * INTO pd;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION fn_notify_push_finish(p_dispatch UUID, p_subscription UUID, p_status TEXT, p_error TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF p_status NOT IN ('sent','gone','failed') THEN RAISE EXCEPTION 'NOTIFY_VALIDATION: push status'; END IF;
  UPDATE notification_push_deliveries SET status = p_status, error = p_error, finished_at = now()
   WHERE dispatch_id = p_dispatch AND subscription_id = p_subscription AND status = 'sending';
  -- same stamp as before (sent / dropped subscriptions are done)
  IF p_status IN ('sent','gone') AND to_regclass('public.tracking_push_subscriptions') IS NOT NULL THEN
    EXECUTE 'UPDATE tracking_push_subscriptions SET sent_at = now() WHERE id = $1' USING p_subscription;
  END IF;
END $$;

-- subscriptions of a wash job's customer tracking page (exactly the current notifier's recipients)
CREATE OR REPLACE FUNCTION fn_notify_push_targets(p_tenant UUID, p_job UUID)
RETURNS TABLE (id UUID, endpoint TEXT, p256dh TEXT, auth TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF to_regclass('public.tracking_push_subscriptions') IS NULL THEN RETURN; END IF;
  RETURN QUERY EXECUTE
    'SELECT s.id, s.endpoint, s.p256dh, s.auth FROM tracking_push_subscriptions s
       JOIN order_tracking_tokens t ON t.id = s.token_id
      WHERE s.tenant_id = $1 AND t.job_id = $2 AND s.sent_at IS NULL AND s.deleted_at IS NULL
        AND t.deleted_at IS NULL AND t.revoked_at IS NULL'
    USING p_tenant, p_job;
END $$;

-- in-app: has this dispatch already produced its notification row? (crash between insert and finish)
CREATE OR REPLACE FUNCTION fn_notify_inapp_exists(p_tenant UUID, p_dispatch_key TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM notifications WHERE tenant_id = p_tenant AND data->>'dispatch_key' = p_dispatch_key);
$$;
CREATE INDEX IF NOT EXISTS idx_notifications_dispatch_key ON notifications ((data->>'dispatch_key'))
  WHERE data ? 'dispatch_key';

-- ---------------------------------------------------------------------------
-- recovery + tick (DB-driven: works while Redis is down)
-- ---------------------------------------------------------------------------
-- events whose emit failed: rebuilt from the durable business records (same keys => no duplicates)
CREATE OR REPLACE FUNCTION fn_notify_recover(p_now TIMESTAMPTZ DEFAULT now())
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE x RECORD; n INT := 0; v_h INT; v_since TIMESTAMPTZ;
BEGIN
  IF NOT (SELECT emit_enabled FROM notification_platform WHERE id = 1) THEN RETURN 0; END IF;
  SELECT recover_lookback_hours INTO v_h FROM notification_platform WHERE id = 1;
  v_since := p_now - make_interval(hours => v_h);
  IF to_regclass('public.booking_events') IS NOT NULL THEN
    -- every notify event built from a booking event carries 'source_event'; events with none were never
    -- recorded (or produced nothing: emit is idempotent, so re-running them is harmless)
    FOR x IN EXECUTE
      'SELECT e.id FROM booking_events e
        WHERE e.created_at >= $1 AND e.created_at < $2
          AND e.action IN (''reservation.create'',''reservation.edit'',''waitlist.call'')
          AND NOT EXISTS (SELECT 1 FROM domain_events_outbox o WHERE o.tenant_id = e.tenant_id
                AND o.event_type LIKE ''notify.booking.%'' AND o.payload->>''source_event'' = e.id::text)
        ORDER BY e.id' USING v_since, p_now - interval '30 seconds' LOOP
      BEGIN
        n := n + fn_notify__emit_booking_event(x.id);
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'notify recovery still failing for booking event %: %', x.id, SQLERRM;
      END;
    END LOOP;
  END IF;
  IF to_regclass('public.wash_jobs') IS NOT NULL THEN
    FOR x IN EXECUTE
      'SELECT j.tenant_id, j.id FROM wash_jobs j
        WHERE j.status = ''ready'' AND j.ready_at >= $1 AND j.deleted_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM domain_events_outbox o WHERE o.tenant_id = j.tenant_id
                AND o.event_type = ''notify.wash.car_ready'' AND o.payload->>''occurrence_key'' = ''wash_job:'' || j.id || '':ready'')'
      USING v_since LOOP
      BEGIN
        IF fn_notify_emit_car_ready(x.tenant_id, x.id) IS NOT NULL THEN n := n + 1; END IF;
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'notify recovery still failing for wash job %: %', x.id, SQLERRM;
      END;
    END LOOP;
  END IF;
  RETURN n;
END $$;

-- claim notify.* outbox events straight from the DB (independent of the Redis relay). No retry cap for
-- notify events: a failing event stays visible and keeps being retried, never silently dropped.
CREATE OR REPLACE FUNCTION fn_notify_claim_outbox(p_limit INT, p_stuck_seconds INT DEFAULT 300)
RETURNS SETOF domain_events_outbox LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  -- a notify event left 'processing' by a dead relay worker goes back to the queue (fan-out is idempotent)
  UPDATE domain_events_outbox SET status = 'failed', last_error = 'stuck_processing'
   WHERE event_type LIKE 'notify.%' AND status = 'processing'
     AND coalesce(processed_at, created_at) < now() - make_interval(secs => p_stuck_seconds);
  RETURN QUERY
  WITH c AS (
    SELECT id FROM domain_events_outbox
     WHERE event_type LIKE 'notify.%' AND status IN ('pending','failed')
     ORDER BY created_at LIMIT p_limit FOR UPDATE SKIP LOCKED)
  UPDATE domain_events_outbox o SET status = 'processing', processed_at = now()
    FROM c WHERE o.id = c.id RETURNING o.*;
END $$;

CREATE OR REPLACE FUNCTION fn_notify_outbox_done(p_outbox UUID, p_error TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  UPDATE domain_events_outbox SET
    status = CASE WHEN p_error IS NULL THEN 'processed' ELSE 'failed' END,
    retry_count = retry_count + CASE WHEN p_error IS NULL THEN 0 ELSE 1 END,
    last_error = p_error, processed_at = now()
   WHERE id = p_outbox AND event_type LIKE 'notify.%';
$$;

-- tick: reap stuck dispatches (per-channel unknown rules), return due dispatch ids
CREATE OR REPLACE FUNCTION fn_notify_tick(p_now TIMESTAMPTZ DEFAULT now(), p_stuck_seconds INT DEFAULT 120,
  p_limit INT DEFAULT 500)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE n_unknown INT := 0; n_retry INT := 0; due UUID[];
BEGIN
  -- Web Push: provider may have accepted before we recorded it => unknown, never auto re-sent
  UPDATE notification_push_deliveries SET status = 'unknown', finished_at = p_now, error = 'worker_lost'
   WHERE status = 'sending' AND started_at < p_now - make_interval(secs => p_stuck_seconds);
  WITH u AS (
    UPDATE notification_dispatches SET status = 'unknown', last_error = 'worker_lost', finished_at = p_now, updated_at = p_now
     WHERE status = 'sending' AND channel = 'web_push' AND started_at < p_now - make_interval(secs => p_stuck_seconds)
    RETURNING 1) SELECT count(*) INTO n_unknown FROM u;
  -- in-app is idempotent through fn_notify_inapp_exists => safe to retry
  WITH r AS (
    UPDATE notification_dispatches SET status = 'retry', last_error = 'worker_lost', next_attempt_at = p_now, updated_at = p_now
     WHERE status = 'sending' AND channel <> 'web_push' AND started_at < p_now - make_interval(secs => p_stuck_seconds)
    RETURNING 1) SELECT count(*) INTO n_retry FROM r;
  SELECT coalesce(array_agg(id), '{}') INTO due FROM (
    SELECT id FROM notification_dispatches WHERE status IN ('pending','retry') AND next_attempt_at <= p_now
     ORDER BY next_attempt_at LIMIT p_limit) q;
  RETURN jsonb_build_object('unknown', n_unknown, 'retry', n_retry, 'due', to_jsonb(due));
END $$;

-- ---------------------------------------------------------------------------
-- settings (audited). WhatsApp channels are managed by the WhatsApp engine, not here.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_notify_channel_set(p_tenant UUID, p_event_type TEXT, p_channel TEXT, p_audience TEXT,
  p_branch UUID, p_enabled BOOLEAN, p_actor UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE rt notification_routes;
BEGIN
  IF p_actor IS NULL THEN RAISE EXCEPTION 'NOTIFY_VALIDATION: actor is required'; END IF;
  SELECT * INTO rt FROM notification_routes WHERE event_type = p_event_type AND channel = p_channel AND audience = p_audience;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOTIFY_NOT_FOUND: route'; END IF;
  IF p_channel = 'whatsapp' THEN RAISE EXCEPTION 'NOTIFY_VALIDATION: WhatsApp is configured in the WhatsApp settings'; END IF;
  IF p_enabled AND NOT rt.has_source THEN RAISE EXCEPTION 'NOTIFY_EVENT_NO_SOURCE: %', p_event_type; END IF;
  IF p_enabled AND NOT (rt.activity_codes && fn_wa__tenant_activities(p_tenant)) THEN
    RAISE EXCEPTION 'NOTIFY_EVENT_NOT_FOR_ACTIVITY: %', p_event_type;
  END IF;
  IF p_branch IS NOT NULL AND NOT EXISTS (SELECT 1 FROM branches WHERE id = p_branch AND tenant_id = p_tenant) THEN
    RAISE EXCEPTION 'NOTIFY_NOT_FOUND: branch';
  END IF;
  INSERT INTO tenant_notification_channels (tenant_id, event_type, channel, audience, branch_id, enabled, updated_by)
  VALUES (p_tenant, p_event_type, p_channel, p_audience, p_branch, p_enabled, p_actor)
  ON CONFLICT (tenant_id, event_type, channel, audience, coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid))
  DO UPDATE SET enabled = EXCLUDED.enabled, updated_by = EXCLUDED.updated_by, updated_at = now();
  INSERT INTO notification_audit (tenant_id, area, after, actor_id)
  VALUES (p_tenant, 'channel', jsonb_build_object('event', p_event_type, 'channel', p_channel, 'audience', p_audience,
          'branch', p_branch, 'enabled', p_enabled), p_actor);
END $$;

CREATE OR REPLACE FUNCTION fn_notify_platform_set(p_emit BOOLEAN, p_legacy_direct BOOLEAN, p_actor UUID)
RETURNS notification_platform LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE b notification_platform; a notification_platform;
BEGIN
  IF p_actor IS NULL THEN RAISE EXCEPTION 'NOTIFY_VALIDATION: actor is required'; END IF;
  SELECT * INTO b FROM notification_platform WHERE id = 1 FOR UPDATE;
  UPDATE notification_platform SET emit_enabled = coalesce(p_emit, emit_enabled),
         legacy_booking_direct = coalesce(p_legacy_direct, legacy_booking_direct), updated_by = p_actor, updated_at = now()
   WHERE id = 1 RETURNING * INTO a;
  INSERT INTO notification_audit (area, before, after, actor_id) VALUES ('platform', to_jsonb(b), to_jsonb(a), p_actor);
  RETURN a;
END $$;

-- ---------------------------------------------------------------------------
-- grants: tables SELECT-only for service_role (+ RLS on tenant tables); internal helpers callable by nobody
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT; f RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY['notification_platform','notification_audit','notification_routes','tenant_notification_channels',
                           'notification_dispatches','notification_push_deliveries'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('REVOKE ALL ON %I FROM service_role', t);
      EXECUTE format('GRANT SELECT ON %I TO service_role', t);
    END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['tenant_notification_channels','notification_dispatches','notification_push_deliveries'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = 'tenant_session_isolation') THEN
      EXECUTE format($p$CREATE POLICY tenant_session_isolation ON %I FOR ALL
        USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
        WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid)$p$, t);
    END IF;
  END LOOP;
  FOR f IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND (p.proname LIKE 'fn\_notify\_%' OR p.proname = 'fn_wa__process_booking_event') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f.sig);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', f.sig); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', f.sig); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      IF f.proname LIKE 'fn\_notify\_\_%' OR f.proname IN ('fn_notify_on_booking_event','fn_wa__process_booking_event') THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM service_role', f.sig);
      ELSE
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
      END IF;
    END IF;
  END LOOP;
END $$;

-- ROLLBACK (dev): fn_notify_platform_set(false, true, actor) is the runtime rollback (no re-sends: dispatch rows
-- and wa_messages keep their keys). Schema down: DROP TRIGGER trg_notify_on_booking_event ON booking_events;
-- restore the 351 body of fn_wa__process_booking_event; DROP INDEX uq_outbox_notify_occurrence; DROP TABLE
-- notification_push_deliveries, notification_dispatches, tenant_notification_channels, notification_routes,
-- notification_audit, notification_platform. Rows are never deleted while the system is live.
