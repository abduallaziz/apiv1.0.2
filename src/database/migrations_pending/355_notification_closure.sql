-- 355_notification_closure.sql   (PENDING — dev/test only). Unified notifications closure (owner review 2026-11-29).
-- ADDITIVE on top of 353/354 (those files are not edited):
--   1. durable event recovery: persistent checkpoints + gap tracking (booking_events) and an overlap window
--      (wash_jobs.ready_at); starts at activation (no historical replay); recovery is separate from send
--      validity (validity counts from the business event time; stale events are recorded as expired).
--   2. in-app recipients: candidates by membership + branch only; the permission is decided at send time by
--      Sefay's own permission engine (TS PermissionsService / resolveUserPermission), never by a parallel one.
--   3. in-app idempotency: UNIQUE (tenant_id, data->>'dispatch_key') on notifications (atomic).
--   4. staff WhatsApp: only a member of the tenant may enable / target / cap it; the platform may only stop it.
--      The cap check and cap changes share one per-tenant lock.
-- Month policy for the staff cap (unchanged from 353, documented here): a reservation counts in the Asia/Riyadh
-- calendar month of its reserved_at, while it is reserved or settled; a released reservation never counts.

-- ---------------------------------------------------------------------------
-- 1. recovery state
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notification_recovery_state (
  source          TEXT PRIMARY KEY CHECK (source IN ('booking_events','wash_jobs')),
  checkpoint_id   BIGINT,          -- booking_events: highest id scanned
  checkpoint_ts   TIMESTAMPTZ,     -- wash_jobs: highest ready_at scanned
  activated_at    TIMESTAMPTZ NOT NULL,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- ids the scan passed over (a transaction still running, or rolled back). Re-checked every tick; a gap whose
-- row never appears within the grace period is closed as 'abandoned' (rolled-back sequence value). Kept.
CREATE TABLE IF NOT EXISTS notification_recovery_gaps (
  source         TEXT NOT NULL,
  missing_id     BIGINT NOT NULL,
  first_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','filled','abandoned')),
  closed_at      TIMESTAMPTZ,
  PRIMARY KEY (source, missing_id)
);
CREATE INDEX IF NOT EXISTS idx_notification_recovery_gaps_open ON notification_recovery_gaps (source, missing_id)
  WHERE status = 'open';

CREATE OR REPLACE FUNCTION fn_notify__recovery_activate()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_max BIGINT;
BEGIN
  IF to_regclass('public.booking_events') IS NOT NULL THEN
    EXECUTE 'SELECT coalesce(max(id), 0) FROM booking_events' INTO v_max;
  END IF;
  INSERT INTO notification_recovery_state (source, checkpoint_id, activated_at)
  VALUES ('booking_events', coalesce(v_max, 0), now())
  ON CONFLICT (source) DO UPDATE SET checkpoint_id = EXCLUDED.checkpoint_id, activated_at = now(), updated_at = now();
  INSERT INTO notification_recovery_state (source, checkpoint_ts, activated_at)
  VALUES ('wash_jobs', now(), now())
  ON CONFLICT (source) DO UPDATE SET checkpoint_ts = now(), activated_at = now(), updated_at = now();
  UPDATE notification_recovery_gaps SET status = 'abandoned', closed_at = now() WHERE status = 'open';
END $$;

-- ---------------------------------------------------------------------------
-- event builders: + occurred_at; no "current state" filter (recovery != validity)
-- ---------------------------------------------------------------------------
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
    IF rv.id IS NULL THEN RETURN 0; END IF;   -- current state is checked at SEND time (expired if no longer valid)
    v_time := to_char(rv.start_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI');
    IF rv.customer_phone IS NOT NULL THEN
      PERFORM fn_notify_emit(ev.tenant_id, rv.branch_id, 'notify.booking.reservation_confirmed', 'reservation', rv.id,
        'reservation:' || rv.id || ':start:' || extract(epoch FROM rv.start_at)::bigint,
        jsonb_build_object('activity', rv.activity_code, 'phone', rv.customer_phone, 'entity', 'reservation',
          'entity_id', rv.id, 'wa_event_key', CASE WHEN rv.activity_code = 'workshop' THEN 'appointment_confirmed' ELSE 'reservation_confirmed' END,
          'wa_occurrence_ref', 'start:' || extract(epoch FROM rv.start_at)::bigint,
          'vars', jsonb_build_object('business', biz, 'time', v_time),
          'validity', jsonb_build_object('kind', 'reservation', 'id', rv.id, 'start_epoch', extract(epoch FROM rv.start_at)::bigint),
          'valid_until', rv.start_at, 'source_event', ev.id, 'occurred_at', ev.created_at));
      n := n + 1;
    END IF;
    IF ev.action = 'reservation.create' THEN
      PERFORM fn_notify_emit(ev.tenant_id, rv.branch_id, 'notify.booking.reservation_created', 'reservation', rv.id,
        'booking_event:' || ev.id,
        jsonb_build_object('activity', rv.activity_code, 'entity', 'reservation', 'entity_id', rv.id,
          'wa_event_key', 'staff_new_booking', 'wa_occurrence_ref', 'event:' || ev.id,
          'vars', jsonb_build_object('business', biz, 'time', v_time),
          'validity', jsonb_build_object('kind', 'reservation_any', 'id', rv.id), 'source_event', ev.id,
          'occurred_at', ev.created_at));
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
          'validity', jsonb_build_object('kind', 'waitlist', 'id', wl.id), 'source_event', ev.id,
          'occurred_at', ev.created_at));
      n := n + 1;
    END IF;
  END IF;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION fn_notify_emit_car_ready(p_tenant UUID, p_job UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE j RECORD; biz TEXT; ph TEXT;
BEGIN
  IF to_regclass('public.wash_jobs') IS NULL THEN RETURN NULL; END IF;
  EXECUTE 'SELECT id, tenant_id, branch_id, plate, status, customer_id, ready_at FROM wash_jobs WHERE id = $1 AND tenant_id = $2'
    INTO j USING p_job, p_tenant;
  -- the event exists once the job became ready (ready_at); validity is checked at send time
  IF j.id IS NULL OR j.ready_at IS NULL THEN RETURN NULL; END IF;
  SELECT name INTO biz FROM tenants WHERE id = p_tenant;
  IF j.customer_id IS NOT NULL THEN
    SELECT phone INTO ph FROM customers WHERE id = j.customer_id AND tenant_id = p_tenant;
  END IF;
  RETURN fn_notify_emit(p_tenant, j.branch_id, 'notify.wash.car_ready', 'wash_job', j.id, 'wash_job:' || j.id || ':ready',
    jsonb_build_object('activity', 'car_wash', 'phone', ph, 'entity', 'wash_job', 'entity_id', j.id,
      'wa_event_key', 'car_ready', 'wa_occurrence_ref', 'ready',
      'vars', jsonb_build_object('business', coalesce(biz, ''), 'plate', j.plate),
      'validity', jsonb_build_object('kind', 'wash_job', 'id', j.id), 'occurred_at', j.ready_at));
END $$;

-- ---------------------------------------------------------------------------
-- durable recovery (replaces the 24 h window). Batched; never replays pre-activation events; idempotent.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_notify__recover_booking_event(p_event_id BIGINT, p_activated_at TIMESTAMPTZ)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE ev RECORD;
BEGIN
  EXECUTE 'SELECT id, tenant_id, action, created_at FROM booking_events WHERE id = $1' INTO ev USING p_event_id;
  IF ev.id IS NULL OR ev.created_at < p_activated_at
     OR ev.action NOT IN ('reservation.create','reservation.edit','waitlist.call') THEN RETURN 0; END IF;
  IF EXISTS (SELECT 1 FROM domain_events_outbox o WHERE o.tenant_id = ev.tenant_id
               AND o.event_type LIKE 'notify.booking.%' AND o.payload->>'source_event' = ev.id::text) THEN
    RETURN 0;
  END IF;
  RETURN fn_notify__emit_booking_event(ev.id);
END $$;

DROP FUNCTION IF EXISTS fn_notify_recover(TIMESTAMPTZ);
CREATE OR REPLACE FUNCTION fn_notify_recover(p_batch INT DEFAULT 500, p_gap_grace_seconds INT DEFAULT 3600,
  p_wash_overlap_seconds INT DEFAULT 600)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  st notification_recovery_state; x RECORD; v_prev BIGINT; v_last BIGINT; v_emitted INT := 0; v_scanned INT := 0;
  v_gaps INT := 0; v_filled INT := 0; v_ts TIMESTAMPTZ; v_wash INT := 0; v_exists BOOLEAN;
BEGIN
  IF NOT (SELECT emit_enabled FROM notification_platform WHERE id = 1) THEN
    RETURN jsonb_build_object('active', false);
  END IF;

  IF to_regclass('public.booking_events') IS NOT NULL THEN
    SELECT * INTO st FROM notification_recovery_state WHERE source = 'booking_events' FOR UPDATE SKIP LOCKED;
    IF FOUND THEN
      -- (a) re-check open gaps: filled => process; too old => abandoned
      FOR x IN SELECT missing_id, first_seen_at FROM notification_recovery_gaps
                WHERE source = 'booking_events' AND status = 'open' ORDER BY missing_id LIMIT p_batch LOOP
        EXECUTE 'SELECT EXISTS (SELECT 1 FROM booking_events WHERE id = $1)' INTO v_exists USING x.missing_id;
        IF v_exists THEN
          BEGIN
            v_emitted := v_emitted + fn_notify__recover_booking_event(x.missing_id, st.activated_at);
            UPDATE notification_recovery_gaps SET status = 'filled', closed_at = now()
             WHERE source = 'booking_events' AND missing_id = x.missing_id;
            v_filled := v_filled + 1;
          EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'notify recovery: booking event % still failing: %', x.missing_id, SQLERRM;  -- stays open
          END;
        ELSIF x.first_seen_at < now() - make_interval(secs => p_gap_grace_seconds) THEN
          UPDATE notification_recovery_gaps SET status = 'abandoned', closed_at = now()
           WHERE source = 'booking_events' AND missing_id = x.missing_id;
        END IF;
      END LOOP;
      -- (b) scan forward from the checkpoint, one batch
      v_prev := st.checkpoint_id;
      v_last := st.checkpoint_id;
      FOR x IN EXECUTE 'SELECT id FROM booking_events WHERE id > $1 ORDER BY id LIMIT $2' USING st.checkpoint_id, p_batch LOOP
        IF x.id > v_prev + 1 THEN
          INSERT INTO notification_recovery_gaps (source, missing_id)
          SELECT 'booking_events', g FROM generate_series(v_prev + 1, least(x.id - 1, v_prev + 1000)) g
          ON CONFLICT DO NOTHING;
          v_gaps := v_gaps + (least(x.id - 1, v_prev + 1000) - v_prev)::int;
        END IF;
        BEGIN
          v_emitted := v_emitted + fn_notify__recover_booking_event(x.id, st.activated_at);
        EXCEPTION WHEN OTHERS THEN
          -- kept as an open gap so it is retried; never silently skipped
          INSERT INTO notification_recovery_gaps (source, missing_id) VALUES ('booking_events', x.id)
          ON CONFLICT (source, missing_id) DO UPDATE SET status = 'open', closed_at = NULL;
          RAISE WARNING 'notify recovery: booking event % failed: %', x.id, SQLERRM;
        END;
        v_prev := x.id; v_last := x.id; v_scanned := v_scanned + 1;
      END LOOP;
      UPDATE notification_recovery_state SET checkpoint_id = v_last, updated_at = now() WHERE source = 'booking_events';
    END IF;
  END IF;

  IF to_regclass('public.wash_jobs') IS NOT NULL THEN
    SELECT * INTO st FROM notification_recovery_state WHERE source = 'wash_jobs' FOR UPDATE SKIP LOCKED;
    IF FOUND THEN
      v_ts := st.checkpoint_ts;
      -- overlap window catches late-committing transactions; emit is idempotent
      FOR x IN EXECUTE
        'SELECT tenant_id, id, ready_at FROM wash_jobs
          WHERE ready_at IS NOT NULL AND ready_at > $1 AND ready_at >= $2 AND deleted_at IS NULL
          ORDER BY ready_at, id LIMIT $3'
        USING st.checkpoint_ts - make_interval(secs => p_wash_overlap_seconds), st.activated_at, p_batch LOOP
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM domain_events_outbox o WHERE o.tenant_id = x.tenant_id
                           AND o.event_type = 'notify.wash.car_ready' AND o.payload->>'occurrence_key' = 'wash_job:' || x.id || ':ready') THEN
            IF fn_notify_emit_car_ready(x.tenant_id, x.id) IS NOT NULL THEN v_wash := v_wash + 1; END IF;
          END IF;
          v_ts := greatest(v_ts, x.ready_at);
        EXCEPTION WHEN OTHERS THEN
          RAISE WARNING 'notify recovery: wash job % failed: %', x.id, SQLERRM;
          EXIT;   -- never move the checkpoint past a failing job
        END;
      END LOOP;
      UPDATE notification_recovery_state SET checkpoint_ts = v_ts, updated_at = now() WHERE source = 'wash_jobs';
    END IF;
  END IF;

  RETURN jsonb_build_object('active', true, 'booking_scanned', v_scanned, 'booking_emitted', v_emitted,
    'gaps_opened', v_gaps, 'gaps_filled', v_filled, 'wash_emitted', v_wash);
END $$;

-- ---------------------------------------------------------------------------
-- 2. in-app: candidates by membership + branch; permission decided at send time by the permission engine
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_notify__staff_candidates(p_tenant UUID, p_branch UUID)
RETURNS TABLE (user_id UUID) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT u.id FROM users u
   WHERE u.tenant_id = p_tenant AND u.is_active AND u.deleted_at IS NULL AND u.role NOT IN ('none','superadmin')
     AND (u.branch_id IS NULL OR p_branch IS NULL OR u.branch_id = p_branch);
$$;

-- membership state AT SEND TIME (status, role, branch scope)
CREATE OR REPLACE FUNCTION fn_notify_member_state(p_tenant UUID, p_user UUID, p_branch UUID)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce((
    SELECT jsonb_build_object('member', true, 'active', u.is_active AND u.deleted_at IS NULL AND u.role <> 'none',
             'role', u.role, 'in_branch', (u.branch_id IS NULL OR p_branch IS NULL OR u.branch_id = p_branch),
             -- same role set the JWT carries (user_roles -> roles.name), for the permission engine
             'roles', coalesce((SELECT jsonb_agg(r.name) FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                                 WHERE ur.user_id = u.id), '[]'::jsonb))
      FROM users u WHERE u.id = p_user AND u.tenant_id = p_tenant), jsonb_build_object('member', false));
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
    -- validity counts from when the business event HAPPENED, not from when it was (re)recorded
    v_valid := coalesce((p->>'valid_until')::timestamptz,
                        CASE WHEN rt.validity_seconds IS NOT NULL
                             THEN coalesce((p->>'occurred_at')::timestamptz, o.created_at) + make_interval(secs => rt.validity_seconds) END);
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
      -- candidates = active members in the event's branch scope. The PERMISSION is decided right before the
      -- send by Sefay's own permission engine (PermissionsService via resolveUserPermission) — not here.
      FOR x IN SELECT user_id FROM fn_notify__staff_candidates(o.tenant_id, v_branch) LOOP
        v_id := fn_notify__claim(o.tenant_id, v_branch, o.id, o.event_type, v_occ, 'in_app', 'staff', 'user:' || x.user_id,
                  rt.mode, p || jsonb_build_object('required_permission', rt.required_permission), v_valid,
                  rt.max_attempts, 'orchestrator');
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
-- 3. in-app idempotency: atomic, enforced by the database (the existence check is now only a fast path)
-- ---------------------------------------------------------------------------
DROP INDEX IF EXISTS idx_notifications_dispatch_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_dispatch_key ON notifications (tenant_id, (data->>'dispatch_key'))
  WHERE data ? 'dispatch_key';

-- ---------------------------------------------------------------------------
-- 4. staff WhatsApp: decided by the business; the platform may only stop it
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_wa__is_member(p_tenant UUID, p_user UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM users WHERE id = p_user AND tenant_id = p_tenant AND is_active AND deleted_at IS NULL
                   AND role NOT IN ('none','superadmin'));
$$;

CREATE OR REPLACE FUNCTION fn_wa_staff_settings_set(p_tenant UUID, p_enabled BOOLEAN, p_cap_mr BIGINT, p_clear_cap BOOLEAN,
  p_actor UUID)
RETURNS wa_staff_settings LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE b wa_staff_settings; a wa_staff_settings;
BEGIN
  IF p_actor IS NULL THEN RAISE EXCEPTION 'WA_VALIDATION: actor is required'; END IF;
  IF p_cap_mr IS NOT NULL AND p_cap_mr <= 0 THEN RAISE EXCEPTION 'WA_VALIDATION: cap must be positive'; END IF;
  -- a paid service is decided by the TENANT: only an active member of this tenant (owner, or someone the owner
  -- delegated whatsapp.staff.manage to — checked by the API permission guard) may change it. Platform staff
  -- can only STOP it (fn_wa_staff_platform_stop).
  IF NOT fn_wa__is_member(p_tenant, p_actor) THEN
    RAISE EXCEPTION 'WA_FORBIDDEN: only the business (owner or delegate) can change staff WhatsApp';
  END IF;
  -- same lock as the staff-cap check in prepare: a cap change and a reservation never interleave
  PERFORM pg_advisory_xact_lock(hashtextextended('wa_staff_cap:' || p_tenant::text, 0));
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
  IF NOT fn_wa__is_member(p_tenant, p_actor) THEN
    RAISE EXCEPTION 'WA_FORBIDDEN: only the business (owner or delegate) can change staff WhatsApp';
  END IF;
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

-- platform (security / operational) stop: can only switch OFF — never on, never raise spending. Audited.
CREATE OR REPLACE FUNCTION fn_wa_staff_platform_stop(p_tenant UUID, p_actor UUID, p_reason TEXT)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE b wa_staff_settings;
BEGIN
  IF p_actor IS NULL OR coalesce(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'WA_VALIDATION: actor and reason are required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('wa_staff_cap:' || p_tenant::text, 0));
  SELECT * INTO b FROM wa_staff_settings WHERE tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND OR NOT b.enabled THEN RETURN 0; END IF;
  UPDATE wa_staff_settings SET enabled = false, updated_by = p_actor, updated_at = now() WHERE tenant_id = p_tenant;
  PERFORM fn_wa__audit('staff_settings', p_tenant::text, to_jsonb(b),
    jsonb_build_object('enabled', false, 'platform_stop', true), p_actor, p_reason, NULL);
  RETURN fn_wa__void_unsent(p_tenant, 'staff', NULL, NULL, 'staff_platform_stop');
END $$;

-- the platform role no longer holds the tenant's staff-WhatsApp key (the business decides; the platform may stop)
DELETE FROM role_permissions WHERE role = 'superadmin' AND permission_key = 'whatsapp.staff.manage';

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
  -- (re)activation starts recovery at THIS moment: events from before activation (or from while the service
  -- was switched off) are never replayed into sends
  IF a.emit_enabled AND NOT b.emit_enabled THEN PERFORM fn_notify__recovery_activate(); END IF;
  RETURN a;
END $$;

-- services already switched on before this migration: start recovery from now (never replay history)
DO $$ BEGIN
  IF (SELECT emit_enabled FROM notification_platform WHERE id = 1) THEN PERFORM fn_notify__recovery_activate(); END IF;
END $$;

-- ---------------------------------------------------------------------------
-- grants
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT; f RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY['notification_recovery_state','notification_recovery_gaps'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('REVOKE ALL ON %I FROM service_role', t);
      EXECUTE format('GRANT SELECT ON %I TO service_role', t);
    END IF;
  END LOOP;
  FOR f IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND (p.proname LIKE 'fn\_notify\_%' OR p.proname LIKE 'fn\_wa\_%') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f.sig);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', f.sig); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', f.sig); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      IF f.proname LIKE 'fn\_notify\_\_%' OR f.proname LIKE 'fn\_wa\_\_%'
         OR f.proname IN ('fn_notify_on_booking_event','fn_wa_append_only','fn_wa_rates_guard','fn_wa_ledger_guard','fn_wa_on_booking_event') THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM service_role', f.sig);
      ELSE
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
      END IF;
    END IF;
  END LOOP;
END $$;

-- ROLLBACK (dev): DROP INDEX uq_notifications_dispatch_key; DROP TABLE notification_recovery_gaps,
-- notification_recovery_state; re-run the 353/354 definitions of the functions redefined here (and the
-- 354 fn_notify_recover(timestamptz)); re-insert the superadmin whatsapp.staff.manage row if wanted.
