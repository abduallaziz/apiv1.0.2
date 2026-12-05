-- 342_booking_engine_functions.sql   (PENDING — dev/test only)
-- The single write path of the booking engine (design §3–§5). New functions only; no existing
-- function is replaced here. Every function: tenant/branch check, resources locked in id order
-- (no deadlocks), overlaps rejected by ex_booking_no_overlap, optional request_key idempotency,
-- an audit event, and SET LOCAL app.booking_engine='on' so guard triggers (343) let it through.
-- Errors are raised as 'CODE: message' (the API maps CODE).

-- ---------------------------------------------------------------- helpers
CREATE OR REPLACE FUNCTION fn_booking_effective_settings(p_tenant UUID, p_branch UUID)
RETURNS TABLE (no_show_minutes INT, call_response_minutes INT, cleaning_minutes INT,
               reservation_minutes INT, hold_minutes INT)
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(b.no_show_minutes,       t.no_show_minutes,       10),
         COALESCE(b.call_response_minutes, t.call_response_minutes, b.no_show_minutes, t.no_show_minutes, 10),
         COALESCE(b.cleaning_minutes,      t.cleaning_minutes,      5),
         COALESCE(b.reservation_minutes,   t.reservation_minutes,   90),
         COALESCE(b.hold_minutes,          t.hold_minutes,          5)
    FROM (SELECT 1) one
    LEFT JOIN booking_settings t ON t.tenant_id = p_tenant AND t.branch_id IS NULL
    LEFT JOIN booking_settings b ON b.tenant_id = p_tenant AND b.branch_id = p_branch
$$;

CREATE OR REPLACE FUNCTION fn_booking__engine_on() RETURNS void LANGUAGE sql AS $$
  SELECT set_config('app.booking_engine', 'on', true)
$$;

CREATE OR REPLACE FUNCTION fn_booking__event(p_tenant UUID, p_branch UUID, p_entity TEXT, p_entity_id UUID,
  p_action TEXT, p_actor UUID, p_data JSONB DEFAULT '{}'::jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO booking_events (tenant_id, branch_id, entity, entity_id, action, actor_id, data)
  VALUES (p_tenant, p_branch, p_entity, p_entity_id, p_action, p_actor, COALESCE(p_data, '{}'::jsonb))
$$;

CREATE OR REPLACE FUNCTION fn_booking__activated(p_tenant UUID) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM booking_tenant_flags WHERE tenant_id = p_tenant AND engine_activated_at IS NOT NULL)
$$;

-- idempotency: returns the stored result or NULL (and takes the per-key lock for this txn)
CREATE OR REPLACE FUNCTION fn_booking__idem_get(p_tenant UUID, p_key TEXT) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE r JSONB;
BEGIN
  IF p_key IS NULL THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text || ':' || p_key, 0));
  SELECT result INTO r FROM booking_requests WHERE tenant_id = p_tenant AND request_key = p_key;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION fn_booking__idem_put(p_tenant UUID, p_key TEXT, p_op TEXT, p_result JSONB)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO booking_requests (tenant_id, request_key, operation, result)
  SELECT p_tenant, p_key, p_op, p_result WHERE p_key IS NOT NULL
  ON CONFLICT DO NOTHING
$$;

-- lock + validate resources (id order). Enforces tenant, branch, activity, enabled.
CREATE OR REPLACE FUNCTION fn_booking__lock_resources(p_tenant UUID, p_branch UUID, p_activity TEXT, p_ids UUID[])
RETURNS SETOF booking_resources LANGUAGE plpgsql AS $$
DECLARE r booking_resources; n INT := 0;
BEGIN
  IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
    RAISE EXCEPTION 'RESOURCE_REQUIRED: at least one resource is required';
  END IF;
  FOR r IN SELECT * FROM booking_resources WHERE id = ANY(p_ids) AND tenant_id = p_tenant
           ORDER BY id FOR UPDATE LOOP
    n := n + 1;
    IF r.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'RESOURCE_NOT_FOUND: %', r.id; END IF;
    IF r.branch_id <> p_branch THEN RAISE EXCEPTION 'WRONG_BRANCH: resource % belongs to another branch', r.id; END IF;
    IF p_activity IS NOT NULL AND r.activity_code <> p_activity THEN
      RAISE EXCEPTION 'RESOURCE_WRONG_ACTIVITY: resource % is %, not %', r.id, r.activity_code, p_activity;
    END IF;
    IF NOT r.enabled THEN RAISE EXCEPTION 'RESOURCE_DISABLED: %', r.id; END IF;
    RETURN NEXT r;
  END LOOP;
  IF n <> (SELECT count(DISTINCT x) FROM unnest(p_ids) x) THEN
    RAISE EXCEPTION 'RESOURCE_NOT_FOUND: one or more resources do not exist in this tenant';
  END IF;
END $$;

-- insert one live assignment; overlap -> BOOKING_CONFLICT
CREATE OR REPLACE FUNCTION fn_booking__assign(p_tenant UUID, p_branch UUID, p_resource UUID, p_kind TEXT,
  p_period TSTZRANGE, p_session UUID, p_reservation UUID, p_waitlist UUID) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE v_id UUID;
BEGIN
  INSERT INTO booking_assignments (tenant_id, branch_id, resource_id, kind, period, session_id, reservation_id, waitlist_id)
  VALUES (p_tenant, p_branch, p_resource, p_kind, p_period, p_session, p_reservation, p_waitlist)
  RETURNING id INTO v_id;
  RETURN v_id;
EXCEPTION WHEN exclusion_violation THEN
  RAISE EXCEPTION 'BOOKING_CONFLICT: resource % is not free for %', p_resource, p_period;
END $$;

-- start of the next live booking on a resource after a time (or NULL)
CREATE OR REPLACE FUNCTION fn_booking__next_booking(p_resource UUID, p_after TIMESTAMPTZ) RETURNS TIMESTAMPTZ
LANGUAGE sql STABLE AS $$
  SELECT min(lower(period)) FROM booking_assignments
   WHERE resource_id = p_resource AND released_at IS NULL AND kind IN ('booked','hold') AND lower(period) > p_after
$$;

-- recompute the legacy tables.status of a table-linked resource from engine state
CREATE OR REPLACE FUNCTION fn_booking__sync_table(p_resource UUID) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_table UUID; v_status TEXT;
BEGIN
  SELECT table_id INTO v_table FROM booking_resources WHERE id = p_resource;
  IF v_table IS NULL THEN RETURN; END IF;
  SELECT CASE
     WHEN EXISTS (SELECT 1 FROM booking_assignments a JOIN booking_sessions s ON s.id = a.session_id
                   WHERE a.resource_id = p_resource AND a.released_at IS NULL AND a.kind = 'occupied' AND s.status = 'active')
       THEN 'occupied'
     WHEN EXISTS (SELECT 1 FROM booking_assignments a
                   WHERE a.resource_id = p_resource AND a.released_at IS NULL AND a.kind = 'cleaning' AND a.period @> now())
       THEN 'cleaning'
     ELSE 'available' END INTO v_status;
  PERFORM fn_booking__engine_on();
  UPDATE tables SET status = v_status, updated_at = now() WHERE id = v_table AND status IS DISTINCT FROM v_status;
END $$;

-- -------------------------------------------------------------- sessions
-- Walk-in / direct seating. Atomic over all resources (multi-resource services, note 7).
-- Occupied period = [now, min(now+reservation_minutes, next booking)); the tick extends it.
CREATE OR REPLACE FUNCTION fn_booking_start_session(p_tenant UUID, p_branch UUID, p_activity TEXT,
  p_resource_ids UUID[], p_party INT, p_order_id UUID, p_actor UUID, p_request_key TEXT,
  p_source TEXT DEFAULT 'walk_in', p_reservation UUID DEFAULT NULL, p_waitlist UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE v_prev JSONB; v_set RECORD; v_sid UUID; r booking_resources; v_end TIMESTAMPTZ; v_next TIMESTAMPTZ; v_res JSONB;
BEGIN
  PERFORM fn_booking__engine_on();
  v_prev := fn_booking__idem_get(p_tenant, p_request_key);
  IF v_prev IS NOT NULL THEN RETURN v_prev; END IF;
  SELECT * INTO v_set FROM fn_booking_effective_settings(p_tenant, p_branch);

  INSERT INTO booking_sessions (tenant_id, branch_id, activity_code, source, order_id, reservation_id, waitlist_id, party_size)
  VALUES (p_tenant, p_branch, p_activity, p_source, p_order_id, p_reservation, p_waitlist, p_party)
  RETURNING id INTO v_sid;

  FOR r IN SELECT * FROM fn_booking__lock_resources(p_tenant, p_branch, p_activity, p_resource_ids) LOOP
    IF EXISTS (SELECT 1 FROM booking_assignments a JOIN booking_sessions s ON s.id = a.session_id
                WHERE a.resource_id = r.id AND a.released_at IS NULL AND a.kind = 'occupied' AND s.status = 'active') THEN
      RAISE EXCEPTION 'BOOKING_CONFLICT: resource % is occupied', r.id;
    END IF;
    v_next := fn_booking__next_booking(r.id, now());
    v_end := LEAST(now() + make_interval(mins => v_set.reservation_minutes), COALESCE(v_next, 'infinity'));
    IF v_end <= now() THEN RAISE EXCEPTION 'BOOKING_CONFLICT: resource % is booked now', r.id; END IF;
    PERFORM fn_booking__assign(p_tenant, p_branch, r.id, 'occupied', tstzrange(now(), v_end, '[)'), v_sid, NULL, NULL);
    PERFORM fn_booking__sync_table(r.id);
  END LOOP;

  PERFORM fn_booking__event(p_tenant, p_branch, 'session', v_sid, 'session.start', p_actor,
    jsonb_build_object('resources', p_resource_ids, 'source', p_source, 'order_id', p_order_id));
  v_res := jsonb_build_object('session_id', v_sid);
  PERFORM fn_booking__idem_put(p_tenant, p_request_key, 'session.start', v_res);
  RETURN v_res;
END $$;

-- Customer left. Payment is NOT this — ending a session with a still-open order needs p_force
-- (API grants it only with booking.override). Starts cleaning for each resource.
CREATE OR REPLACE FUNCTION fn_booking_end_session(p_tenant UUID, p_session UUID, p_actor UUID, p_force BOOLEAN DEFAULT false)
RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE s booking_sessions; v_set RECORD; a RECORD;
BEGIN
  PERFORM fn_booking__engine_on();
  SELECT * INTO s FROM booking_sessions WHERE id = p_session AND tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_FOUND: %', p_session; END IF;
  IF s.status <> 'active' THEN RETURN jsonb_build_object('session_id', s.id, 'already_ended', true); END IF;
  IF NOT p_force AND s.order_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM orders WHERE id = s.order_id AND status = 'pending') THEN
    RAISE EXCEPTION 'SESSION_HAS_OPEN_ORDER: the bill is still open';
  END IF;
  SELECT * INTO v_set FROM fn_booking_effective_settings(p_tenant, s.branch_id);

  UPDATE booking_sessions SET status = 'ended', ended_at = now(), ended_by = p_actor WHERE id = s.id;
  FOR a IN SELECT * FROM booking_assignments WHERE session_id = s.id AND released_at IS NULL AND kind = 'occupied'
           ORDER BY resource_id FOR UPDATE LOOP
    UPDATE booking_assignments SET released_at = now(), release_reason = 'session.end' WHERE id = a.id;
    IF v_set.cleaning_minutes > 0 THEN
      BEGIN
        PERFORM fn_booking__assign(p_tenant, s.branch_id, a.resource_id, 'cleaning',
          tstzrange(now(), now() + make_interval(mins => v_set.cleaning_minutes), '[)'), s.id, NULL, NULL);
      EXCEPTION WHEN OTHERS THEN
        -- a booking starts inside the cleaning window: skip cleaning rather than block the exit
        PERFORM fn_booking__event(p_tenant, s.branch_id, 'resource', a.resource_id, 'cleaning.skipped', p_actor, '{}');
      END;
    END IF;
    PERFORM fn_booking__sync_table(a.resource_id);
  END LOOP;
  UPDATE table_reservations SET status = 'completed', version = version + 1, updated_at = now()
   WHERE session_id = s.id AND status IN ('checked_in','seated');
  PERFORM fn_booking__event(p_tenant, s.branch_id, 'session', s.id, 'session.end', p_actor, jsonb_build_object('force', p_force));
  RETURN jsonb_build_object('session_id', s.id, 'ended', true);
END $$;

CREATE OR REPLACE FUNCTION fn_booking_finish_cleaning(p_tenant UUID, p_resource UUID, p_actor UUID)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_branch UUID;
BEGIN
  PERFORM fn_booking__engine_on();
  SELECT branch_id INTO v_branch FROM booking_resources WHERE id = p_resource AND tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'RESOURCE_NOT_FOUND: %', p_resource; END IF;
  UPDATE booking_assignments SET released_at = now(), release_reason = 'cleaning.done'
   WHERE resource_id = p_resource AND kind = 'cleaning' AND released_at IS NULL;
  PERFORM fn_booking__sync_table(p_resource);
  PERFORM fn_booking__event(p_tenant, v_branch, 'resource', p_resource, 'cleaning.done', p_actor, '{}');
END $$;

-- -------------------------------------------------------------- reservations
CREATE OR REPLACE FUNCTION fn_booking_reservation_create(p_tenant UUID, p_branch UUID, p_activity TEXT,
  p_resource_ids UUID[], p_customer TEXT, p_phone TEXT, p_party INT, p_start TIMESTAMPTZ, p_end TIMESTAMPTZ,
  p_notes TEXT, p_actor UUID, p_request_key TEXT)
RETURNS SETOF table_reservations LANGUAGE plpgsql AS $$
DECLARE v_prev JSONB; v_set RECORD; v_end TIMESTAMPTZ; v_table UUID; v_id UUID; r booking_resources;
BEGIN
  PERFORM fn_booking__engine_on();
  v_prev := fn_booking__idem_get(p_tenant, p_request_key);
  IF v_prev IS NOT NULL THEN
    RETURN QUERY SELECT * FROM table_reservations WHERE id = (v_prev->>'reservation_id')::uuid; RETURN;
  END IF;
  IF p_start IS NULL THEN RAISE EXCEPTION 'VALIDATION: start time is required'; END IF;
  SELECT * INTO v_set FROM fn_booking_effective_settings(p_tenant, p_branch);
  v_end := COALESCE(p_end, p_start + make_interval(mins => v_set.reservation_minutes));
  IF v_end <= p_start THEN RAISE EXCEPTION 'VALIDATION: end must be after start'; END IF;

  SELECT table_id INTO v_table FROM booking_resources
   WHERE id = ANY(p_resource_ids) AND tenant_id = p_tenant AND table_id IS NOT NULL ORDER BY id LIMIT 1;
  IF v_table IS NULL THEN RAISE EXCEPTION 'RESERVATION_NEEDS_TABLE: reservations need at least one table resource'; END IF;

  INSERT INTO table_reservations (tenant_id, table_id, customer_name, customer_phone, party_size, reservation_time,
    status, notes, branch_id, activity_code, start_at, end_at)
  VALUES (p_tenant, v_table, p_customer, p_phone, COALESCE(p_party, 1), p_start, 'confirmed', p_notes,
    p_branch, p_activity, p_start, v_end)
  RETURNING id INTO v_id;

  FOR r IN SELECT * FROM fn_booking__lock_resources(p_tenant, p_branch, p_activity, p_resource_ids) LOOP
    PERFORM fn_booking__assign(p_tenant, p_branch, r.id, 'booked', tstzrange(p_start, v_end, '[)'), NULL, v_id, NULL);
  END LOOP;

  PERFORM fn_booking__event(p_tenant, p_branch, 'reservation', v_id, 'reservation.create', p_actor,
    jsonb_build_object('resources', p_resource_ids, 'start', p_start, 'end', v_end));
  PERFORM fn_booking__idem_put(p_tenant, p_request_key, 'reservation.create', jsonb_build_object('reservation_id', v_id));
  RETURN QUERY SELECT * FROM table_reservations WHERE id = v_id;
END $$;

-- edit time/resources/fields atomically; optimistic version check
CREATE OR REPLACE FUNCTION fn_booking_reservation_edit(p_tenant UUID, p_id UUID, p_version INT,
  p_resource_ids UUID[], p_customer TEXT, p_phone TEXT, p_party INT, p_start TIMESTAMPTZ, p_end TIMESTAMPTZ,
  p_notes TEXT, p_actor UUID)
RETURNS SETOF table_reservations LANGUAGE plpgsql AS $$
DECLARE v table_reservations; v_set RECORD; v_start TIMESTAMPTZ; v_end TIMESTAMPTZ; v_ids UUID[]; r booking_resources; v_table UUID;
BEGIN
  PERFORM fn_booking__engine_on();
  SELECT * INTO v FROM table_reservations WHERE id = p_id AND tenant_id = p_tenant AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_NOT_FOUND: %', p_id; END IF;
  IF p_version IS NOT NULL AND p_version <> v.version THEN RAISE EXCEPTION 'STALE_VERSION: reservation changed, reload'; END IF;
  IF v.status <> 'confirmed' THEN RAISE EXCEPTION 'INVALID_TRANSITION: only confirmed reservations can be edited'; END IF;
  SELECT * INTO v_set FROM fn_booking_effective_settings(p_tenant, v.branch_id);
  v_start := COALESCE(p_start, v.start_at, v.reservation_time);
  v_end := COALESCE(p_end, CASE WHEN p_start IS NULL THEN v.end_at END, v_start + make_interval(mins => v_set.reservation_minutes));
  IF v_end <= v_start THEN RAISE EXCEPTION 'VALIDATION: end must be after start'; END IF;
  v_ids := COALESCE(p_resource_ids,
    (SELECT array_agg(resource_id) FROM booking_assignments WHERE reservation_id = v.id AND released_at IS NULL),
    (SELECT array_agg(id) FROM booking_resources WHERE table_id = v.table_id AND deleted_at IS NULL));

  UPDATE booking_assignments SET released_at = now(), release_reason = 'reservation.edit'
   WHERE reservation_id = v.id AND released_at IS NULL;
  FOR r IN SELECT * FROM fn_booking__lock_resources(p_tenant, v.branch_id, v.activity_code, v_ids) LOOP
    PERFORM fn_booking__assign(p_tenant, v.branch_id, r.id, 'booked', tstzrange(v_start, v_end, '[)'), NULL, v.id, NULL);
  END LOOP;
  SELECT table_id INTO v_table FROM booking_resources WHERE id = ANY(v_ids) AND table_id IS NOT NULL ORDER BY id LIMIT 1;

  UPDATE table_reservations SET
    customer_name = COALESCE(p_customer, customer_name), customer_phone = COALESCE(p_phone, customer_phone),
    party_size = COALESCE(p_party, party_size), notes = COALESCE(p_notes, notes),
    start_at = v_start, end_at = v_end, reservation_time = v_start, table_id = COALESCE(v_table, table_id),
    version = version + 1, updated_at = now()
  WHERE id = v.id;
  PERFORM fn_booking__event(p_tenant, v.branch_id, 'reservation', v.id, 'reservation.edit', p_actor,
    jsonb_build_object('resources', v_ids, 'start', v_start, 'end', v_end));
  RETURN QUERY SELECT * FROM table_reservations WHERE id = v.id;
END $$;

CREATE OR REPLACE FUNCTION fn_booking_reservation_cancel(p_tenant UUID, p_id UUID, p_actor UUID, p_soft_delete BOOLEAN DEFAULT false)
RETURNS SETOF table_reservations LANGUAGE plpgsql AS $$
DECLARE v table_reservations;
BEGIN
  PERFORM fn_booking__engine_on();
  SELECT * INTO v FROM table_reservations WHERE id = p_id AND tenant_id = p_tenant AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_NOT_FOUND: %', p_id; END IF;
  IF v.status IN ('checked_in','seated','completed') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: a seated reservation cannot be cancelled';
  END IF;
  UPDATE booking_assignments SET released_at = now(), release_reason = 'reservation.cancel'
   WHERE reservation_id = v.id AND released_at IS NULL;
  UPDATE table_reservations SET status = CASE WHEN status = 'no_show' THEN status ELSE 'cancelled' END,
         deleted_at = CASE WHEN p_soft_delete THEN now() END, version = version + 1, updated_at = now()
   WHERE id = v.id;
  PERFORM fn_booking__event(p_tenant, v.branch_id, 'reservation', v.id,
    CASE WHEN p_soft_delete THEN 'reservation.delete' ELSE 'reservation.cancel' END, p_actor, '{}');
  RETURN QUERY SELECT * FROM table_reservations WHERE id = v.id;
END $$;

-- Opens the dine-in bill for a table in the same transaction as the seating (same INSERT as
-- fn_open_dine_in_table / 235, without its "table must be available" precondition, because the
-- engine has just made the table occupied). The order trigger (343) links it to the active session.
CREATE OR REPLACE FUNCTION fn_booking__open_order(p_tenant UUID, p_branch UUID, p_table UUID, p_cashier UUID)
RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE v_id UUID;
BEGIN
  IF p_table IS NULL THEN RETURN NULL; END IF;
  SELECT id INTO v_id FROM orders WHERE table_id = p_table AND status = 'pending';
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  INSERT INTO orders (tenant_id, branch_id, cashier_id, table_id, status, subtotal, discount, tax, total, sale_attempt_id)
  VALUES (p_tenant, p_branch, p_cashier, p_table, 'pending', 0, 0, 0, 0, uuid_generate_v4())
  RETURNING id INTO v_id;
  UPDATE booking_sessions s SET order_id = v_id
    FROM booking_assignments a JOIN booking_resources r ON r.id = a.resource_id
   WHERE a.session_id = s.id AND r.table_id = p_table AND s.status = 'active' AND s.order_id IS NULL AND a.released_at IS NULL;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION fn_booking_reservation_mark_no_show(p_tenant UUID, p_id UUID, p_actor UUID)
RETURNS SETOF table_reservations LANGUAGE plpgsql AS $$
DECLARE v table_reservations;
BEGIN
  PERFORM fn_booking__engine_on();
  SELECT * INTO v FROM table_reservations WHERE id = p_id AND tenant_id = p_tenant AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_NOT_FOUND: %', p_id; END IF;
  IF v.status <> 'confirmed' THEN RAISE EXCEPTION 'INVALID_TRANSITION: reservation is %', v.status; END IF;
  UPDATE booking_assignments SET released_at = now(), release_reason = 'no_show' WHERE reservation_id = v.id AND released_at IS NULL;
  UPDATE table_reservations SET status = 'no_show', version = version + 1, updated_at = now() WHERE id = v.id;
  PERFORM fn_booking__event(p_tenant, v.branch_id, 'reservation', v.id, 'reservation.no_show', p_actor, '{}');
  RETURN QUERY SELECT * FROM table_reservations WHERE id = v.id;
END $$;

-- cancelled -> confirmed again (legacy "reconfirm"); the slot must still be free. no_show is NOT
-- reopened here: accepting after a no-show is the sensitive check-in override.
CREATE OR REPLACE FUNCTION fn_booking_reservation_reopen(p_tenant UUID, p_id UUID, p_actor UUID)
RETURNS SETOF table_reservations LANGUAGE plpgsql AS $$
DECLARE v table_reservations; v_ids UUID[]; r booking_resources;
BEGIN
  PERFORM fn_booking__engine_on();
  SELECT * INTO v FROM table_reservations WHERE id = p_id AND tenant_id = p_tenant AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_NOT_FOUND: %', p_id; END IF;
  IF v.status = 'no_show' THEN RAISE EXCEPTION 'NO_SHOW_OVERRIDE_REQUIRED: use check-in with accept_late'; END IF;
  IF v.status <> 'cancelled' THEN RAISE EXCEPTION 'INVALID_TRANSITION: reservation is %', v.status; END IF;
  IF v.start_at < now() - interval '5 minutes' THEN RAISE EXCEPTION 'VALIDATION: reservation time is in the past'; END IF;
  v_ids := (SELECT array_agg(id) FROM booking_resources WHERE table_id = v.table_id AND deleted_at IS NULL);
  FOR r IN SELECT * FROM fn_booking__lock_resources(p_tenant, v.branch_id, v.activity_code, v_ids) LOOP
    PERFORM fn_booking__assign(p_tenant, v.branch_id, r.id, 'booked', tstzrange(v.start_at, v.end_at, '[)'), NULL, v.id, NULL);
  END LOOP;
  UPDATE table_reservations SET status = 'confirmed', version = version + 1, updated_at = now() WHERE id = v.id;
  PERFORM fn_booking__event(p_tenant, v.branch_id, 'reservation', v.id, 'reservation.reopen', p_actor, '{}');
  RETURN QUERY SELECT * FROM table_reservations WHERE id = v.id;
END $$;

-- Arrival: booked -> occupied session. After no_show it needs p_override (booking.override_no_show).
CREATE OR REPLACE FUNCTION fn_booking_reservation_check_in(p_tenant UUID, p_id UUID, p_actor UUID,
  p_override BOOLEAN DEFAULT false, p_resource_ids UUID[] DEFAULT NULL, p_order_id UUID DEFAULT NULL,
  p_open_order BOOLEAN DEFAULT false)
RETURNS SETOF table_reservations LANGUAGE plpgsql AS $$
DECLARE v table_reservations; v_ids UUID[]; v_sess JSONB; v_table UUID;
BEGIN
  PERFORM fn_booking__engine_on();
  SELECT * INTO v FROM table_reservations WHERE id = p_id AND tenant_id = p_tenant AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_NOT_FOUND: %', p_id; END IF;
  IF v.status = 'no_show' AND NOT p_override THEN
    RAISE EXCEPTION 'NO_SHOW_OVERRIDE_REQUIRED: accepting after no-show needs permission';
  END IF;
  IF v.status NOT IN ('confirmed','no_show') THEN RAISE EXCEPTION 'INVALID_TRANSITION: reservation is %', v.status; END IF;
  v_ids := COALESCE(p_resource_ids,
    (SELECT array_agg(resource_id) FROM booking_assignments WHERE reservation_id = v.id AND released_at IS NULL),
    (SELECT array_agg(id) FROM booking_resources WHERE table_id = v.table_id AND deleted_at IS NULL));
  UPDATE booking_assignments SET released_at = now(), release_reason = 'reservation.check_in'
   WHERE reservation_id = v.id AND released_at IS NULL;
  v_sess := fn_booking_start_session(p_tenant, v.branch_id, v.activity_code, v_ids, v.party_size, p_order_id,
    p_actor, NULL, 'reservation', v.id, NULL);
  UPDATE table_reservations SET status = 'seated', checked_in_at = now(), session_id = (v_sess->>'session_id')::uuid,
         late_accepted_by = CASE WHEN v.status = 'no_show' THEN p_actor END, version = version + 1, updated_at = now()
   WHERE id = v.id;
  IF p_open_order AND p_order_id IS NULL THEN
    SELECT table_id INTO v_table FROM booking_resources WHERE id = ANY(v_ids) AND table_id IS NOT NULL ORDER BY id LIMIT 1;
    PERFORM fn_booking__open_order(p_tenant, v.branch_id, v_table, p_actor);
  END IF;
  PERFORM fn_booking__event(p_tenant, v.branch_id, 'reservation', v.id,
    CASE WHEN v.status = 'no_show' THEN 'reservation.accept_late' ELSE 'reservation.check_in' END, p_actor, v_sess);
  RETURN QUERY SELECT * FROM table_reservations WHERE id = v.id;
END $$;

-- ------------------------------------------------------------------ waitlist
CREATE OR REPLACE FUNCTION fn_booking_waitlist_add(p_tenant UUID, p_branch UUID, p_activity TEXT, p_customer TEXT,
  p_phone TEXT, p_party INT, p_preferred_kind TEXT, p_quoted INT, p_actor UUID, p_request_key TEXT)
RETURNS SETOF waitlist_entries LANGUAGE plpgsql AS $$
DECLARE v_prev JSONB; v_id UUID; v_no INT;
BEGIN
  PERFORM fn_booking__engine_on();
  v_prev := fn_booking__idem_get(p_tenant, p_request_key);
  IF v_prev IS NOT NULL THEN
    RETURN QUERY SELECT * FROM waitlist_entries WHERE id = (v_prev->>'waitlist_id')::uuid; RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('wl:' || p_tenant::text || p_branch::text, 0));
  SELECT COALESCE(max(number), 0) + 1 INTO v_no FROM waitlist_entries
   WHERE tenant_id = p_tenant AND branch_id = p_branch AND created_at >= date_trunc('day', now());
  INSERT INTO waitlist_entries (tenant_id, branch_id, customer_name, customer_phone, party_size, quoted_wait_minutes,
    status, activity_code, number, queue_key, preferred_kind, updated_at)
  VALUES (p_tenant, p_branch, p_customer, p_phone, COALESCE(p_party, 1), p_quoted, 'waiting', p_activity, v_no, now(),
    p_preferred_kind, now())
  RETURNING id INTO v_id;
  PERFORM fn_booking__event(p_tenant, p_branch, 'waitlist', v_id, 'waitlist.add', p_actor, jsonb_build_object('number', v_no));
  PERFORM fn_booking__idem_put(p_tenant, p_request_key, 'waitlist.add', jsonb_build_object('waitlist_id', v_id));
  RETURN QUERY SELECT * FROM waitlist_entries WHERE id = v_id;
END $$;

CREATE OR REPLACE FUNCTION fn_booking_waitlist_call(p_tenant UUID, p_id UUID, p_actor UUID)
RETURNS SETOF waitlist_entries LANGUAGE plpgsql AS $$
DECLARE w waitlist_entries; v_set RECORD;
BEGIN
  PERFORM fn_booking__engine_on();
  SELECT * INTO w FROM waitlist_entries WHERE id = p_id AND tenant_id = p_tenant AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WAITLIST_NOT_FOUND: %', p_id; END IF;
  IF w.status NOT IN ('waiting','called') THEN RAISE EXCEPTION 'INVALID_TRANSITION: entry is %', w.status; END IF;
  SELECT * INTO v_set FROM fn_booking_effective_settings(p_tenant, w.branch_id);
  UPDATE waitlist_entries SET status = 'called', called_at = now(),
         call_deadline = now() + make_interval(mins => v_set.call_response_minutes), version = version + 1, updated_at = now()
   WHERE id = w.id;
  PERFORM fn_booking__event(p_tenant, w.branch_id, 'waitlist', w.id, 'waitlist.call', p_actor, '{}');
  RETURN QUERY SELECT * FROM waitlist_entries WHERE id = w.id;
END $$;

-- seat a waiting/called entry on resource(s): one transaction, session + assignment + status
CREATE OR REPLACE FUNCTION fn_booking_waitlist_assign(p_tenant UUID, p_id UUID, p_resource_ids UUID[], p_actor UUID,
  p_override BOOLEAN DEFAULT false, p_order_id UUID DEFAULT NULL, p_open_order BOOLEAN DEFAULT false)
RETURNS SETOF waitlist_entries LANGUAGE plpgsql AS $$
DECLARE w waitlist_entries; v_sess JSONB; v_table UUID;
BEGIN
  PERFORM fn_booking__engine_on();
  SELECT * INTO w FROM waitlist_entries WHERE id = p_id AND tenant_id = p_tenant AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WAITLIST_NOT_FOUND: %', p_id; END IF;
  IF w.status = 'no_show' AND NOT p_override THEN
    RAISE EXCEPTION 'NO_SHOW_OVERRIDE_REQUIRED: accepting after no-show needs permission';
  END IF;
  IF w.status NOT IN ('waiting','called','no_show') THEN RAISE EXCEPTION 'INVALID_TRANSITION: entry is %', w.status; END IF;
  v_sess := fn_booking_start_session(p_tenant, w.branch_id, COALESCE(w.activity_code,
     (SELECT activity_code FROM booking_resources WHERE id = p_resource_ids[1])), p_resource_ids, w.party_size,
     p_order_id, p_actor, NULL, 'waitlist', NULL, w.id);
  SELECT table_id INTO v_table FROM booking_resources WHERE id = ANY(p_resource_ids) AND table_id IS NOT NULL ORDER BY id LIMIT 1;
  UPDATE waitlist_entries SET status = 'seated', seated_at = now(), table_id = COALESCE(v_table, table_id),
         session_id = (v_sess->>'session_id')::uuid, version = version + 1, updated_at = now()
   WHERE id = w.id;
  IF p_open_order AND p_order_id IS NULL THEN
    PERFORM fn_booking__open_order(p_tenant, w.branch_id, v_table, p_actor);
  END IF;
  PERFORM fn_booking__event(p_tenant, w.branch_id, 'waitlist', w.id, 'waitlist.assign', p_actor, v_sess);
  RETURN QUERY SELECT * FROM waitlist_entries WHERE id = w.id;
END $$;

CREATE OR REPLACE FUNCTION fn_booking_waitlist_cancel(p_tenant UUID, p_id UUID, p_actor UUID)
RETURNS SETOF waitlist_entries LANGUAGE plpgsql AS $$
DECLARE w waitlist_entries;
BEGIN
  PERFORM fn_booking__engine_on();
  SELECT * INTO w FROM waitlist_entries WHERE id = p_id AND tenant_id = p_tenant AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WAITLIST_NOT_FOUND: %', p_id; END IF;
  IF w.status NOT IN ('waiting','called','no_show') THEN RAISE EXCEPTION 'INVALID_TRANSITION: entry is %', w.status; END IF;
  UPDATE waitlist_entries SET status = 'cancelled', ended_reason = 'cancelled', version = version + 1, updated_at = now()
   WHERE id = w.id;
  PERFORM fn_booking__event(p_tenant, w.branch_id, 'waitlist', w.id, 'waitlist.cancel', p_actor, '{}');
  RETURN QUERY SELECT * FROM waitlist_entries WHERE id = w.id;
END $$;

-- move entry to just before p_before (or to the end when NULL). Permission booking.reorder at the API.
CREATE OR REPLACE FUNCTION fn_booking_waitlist_reorder(p_tenant UUID, p_id UUID, p_before UUID, p_actor UUID)
RETURNS SETOF waitlist_entries LANGUAGE plpgsql AS $$
DECLARE w waitlist_entries; v_before TIMESTAMPTZ; v_prev TIMESTAMPTZ; v_key TIMESTAMPTZ;
BEGIN
  PERFORM fn_booking__engine_on();
  SELECT * INTO w FROM waitlist_entries WHERE id = p_id AND tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND OR w.status NOT IN ('waiting','called') THEN RAISE EXCEPTION 'WAITLIST_NOT_FOUND: %', p_id; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('wl:' || p_tenant::text || w.branch_id::text, 0));
  IF p_before IS NULL THEN
    v_key := now();
  ELSE
    SELECT queue_key INTO v_before FROM waitlist_entries WHERE id = p_before AND tenant_id = p_tenant AND branch_id = w.branch_id;
    IF v_before IS NULL THEN RAISE EXCEPTION 'WAITLIST_NOT_FOUND: %', p_before; END IF;
    SELECT max(queue_key) INTO v_prev FROM waitlist_entries
     WHERE tenant_id = p_tenant AND branch_id = w.branch_id AND status IN ('waiting','called') AND queue_key < v_before AND id <> w.id;
    v_key := COALESCE(v_prev + (v_before - v_prev) / 2, v_before - interval '1 second');
  END IF;
  UPDATE waitlist_entries SET queue_key = v_key, version = version + 1, updated_at = now() WHERE id = w.id;
  PERFORM fn_booking__event(p_tenant, w.branch_id, 'waitlist', w.id, 'waitlist.reorder', p_actor, jsonb_build_object('before', p_before));
  RETURN QUERY SELECT * FROM waitlist_entries WHERE id = w.id;
END $$;

-- ---------------------------------------------------------------------- tick
-- One tenant per call (the job calls it per tenant => one transaction per tenant, a failure is isolated).
CREATE OR REPLACE FUNCTION fn_booking_tick(p_tenant UUID) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE n_call INT := 0; n_res INT := 0; n_clean INT := 0; n_ext INT := 0; n_over INT := 0; x RECORD;
BEGIN
  PERFORM fn_booking__engine_on();
  -- called waitlist entries past their deadline -> no_show
  FOR x IN SELECT id, branch_id FROM waitlist_entries
            WHERE tenant_id = p_tenant AND status = 'called' AND call_deadline < now() FOR UPDATE SKIP LOCKED LOOP
    UPDATE waitlist_entries SET status = 'no_show', ended_reason = 'no_show', version = version + 1, updated_at = now() WHERE id = x.id;
    PERFORM fn_booking__event(p_tenant, x.branch_id, 'waitlist', x.id, 'waitlist.no_show', NULL, '{}');
    n_call := n_call + 1;
  END LOOP;
  -- confirmed reservations past start + no_show_minutes -> no_show, booking released
  FOR x IN SELECT r.id, r.branch_id FROM table_reservations r
            CROSS JOIN LATERAL fn_booking_effective_settings(r.tenant_id, r.branch_id) s
            WHERE r.tenant_id = p_tenant AND r.status = 'confirmed' AND r.deleted_at IS NULL AND r.start_at IS NOT NULL
              AND r.start_at + make_interval(mins => s.no_show_minutes) < now()
            FOR UPDATE OF r SKIP LOCKED LOOP
    UPDATE booking_assignments SET released_at = now(), release_reason = 'no_show' WHERE reservation_id = x.id AND released_at IS NULL;
    UPDATE table_reservations SET status = 'no_show', version = version + 1, updated_at = now() WHERE id = x.id;
    PERFORM fn_booking__event(p_tenant, x.branch_id, 'reservation', x.id, 'reservation.no_show', NULL, '{}');
    n_res := n_res + 1;
  END LOOP;
  -- finished cleaning -> release + table available
  FOR x IN SELECT id, resource_id FROM booking_assignments
            WHERE tenant_id = p_tenant AND kind = 'cleaning' AND released_at IS NULL AND upper(period) <= now()
            FOR UPDATE SKIP LOCKED LOOP
    UPDATE booking_assignments SET released_at = now(), release_reason = 'cleaning.done' WHERE id = x.id;
    PERFORM fn_booking__sync_table(x.resource_id);
    n_clean := n_clean + 1;
  END LOOP;
  -- expired holds
  UPDATE booking_assignments SET released_at = now(), release_reason = 'hold.expired'
   WHERE tenant_id = p_tenant AND kind = 'hold' AND released_at IS NULL AND upper(period) <= now();
  -- active sessions about to run past their occupied window: extend 15 min, or flag overrun
  FOR x IN SELECT a.id, a.resource_id, a.branch_id, a.session_id FROM booking_assignments a
             JOIN booking_sessions s ON s.id = a.session_id AND s.status = 'active'
            WHERE a.tenant_id = p_tenant AND a.kind = 'occupied' AND a.released_at IS NULL
              AND upper(period) < now() + interval '15 minutes' FOR UPDATE OF a SKIP LOCKED LOOP
    BEGIN
      UPDATE booking_assignments SET period = tstzrange(lower(period), GREATEST(upper(period), now()) + interval '15 minutes', '[)')
       WHERE id = x.id;
      n_ext := n_ext + 1;
    EXCEPTION WHEN exclusion_violation THEN
      PERFORM fn_booking__event(p_tenant, x.branch_id, 'session', x.session_id, 'session.overrun', NULL,
        jsonb_build_object('resource_id', x.resource_id));
      n_over := n_over + 1;
    END;
  END LOOP;
  RETURN jsonb_build_object('calls_expired', n_call, 'reservations_no_show', n_res, 'cleaning_done', n_clean,
                            'extended', n_ext, 'overrun', n_over);
END $$;

-- ------------------------------------------------------------- tenant backfill
-- Idempotent. Always: legacy columns, resources for tables, tenant settings row, flags row.
-- With p_occupancy (only at activation, when legacy writes stop being the truth): sessions for open
-- orders, cleaning, and future confirmed reservations -> booked (conflicts logged, never deleted).
CREATE OR REPLACE FUNCTION fn_booking__tenant_activity(p_tenant UUID) RETURNS TEXT LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN business_type = 'cafe' THEN 'cafe' ELSE 'restaurant' END FROM tenants WHERE id = p_tenant
$$;

CREATE OR REPLACE FUNCTION fn_booking_backfill_tenant(p_tenant UUID, p_occupancy BOOLEAN DEFAULT false)
RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE v_act TEXT := fn_booking__tenant_activity(p_tenant); v_set RECORD; x RECORD; v_rid UUID; v_sid UUID;
        n_res INT := 0; n_sess INT := 0; n_book INT := 0; n_conf INT := 0; n_orphan INT := 0; n_clean INT := 0;
BEGIN
  PERFORM fn_booking__engine_on();
  INSERT INTO booking_tenant_flags (tenant_id) VALUES (p_tenant) ON CONFLICT DO NOTHING;
  INSERT INTO booking_settings (tenant_id, no_show_minutes) SELECT p_tenant, 10
   WHERE NOT EXISTS (SELECT 1 FROM booking_settings WHERE tenant_id = p_tenant AND branch_id IS NULL);

  INSERT INTO booking_resources (tenant_id, branch_id, activity_code, type_code, name, capacity, table_id)
  SELECT t.tenant_id, t.branch_id, v_act, 'table', t.name, t.capacity, t.id FROM tables t
   WHERE t.tenant_id = p_tenant AND t.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM booking_resources r WHERE r.table_id = t.id AND r.deleted_at IS NULL);
  GET DIAGNOSTICS n_res = ROW_COUNT;

  UPDATE table_reservations r SET branch_id = t.branch_id, activity_code = v_act,
         start_at = COALESCE(r.start_at, r.reservation_time),
         end_at = COALESCE(r.end_at, r.reservation_time + make_interval(mins => (SELECT reservation_minutes FROM fn_booking_effective_settings(p_tenant, t.branch_id)))),
         legacy = true
    FROM tables t WHERE t.id = r.table_id AND r.tenant_id = p_tenant AND r.start_at IS NULL;
  UPDATE waitlist_entries SET activity_code = COALESCE(activity_code, v_act), queue_key = COALESCE(queue_key, created_at)
   WHERE tenant_id = p_tenant AND (queue_key IS NULL OR activity_code IS NULL);
  UPDATE waitlist_entries w SET number = n.rn FROM (
      SELECT id, row_number() OVER (PARTITION BY branch_id, date_trunc('day', created_at) ORDER BY created_at, id) rn
        FROM waitlist_entries WHERE tenant_id = p_tenant) n
   WHERE w.id = n.id AND w.number IS NULL;

  IF p_occupancy THEN
    -- open orders on a table -> active session
    FOR x IN SELECT o.id order_id, o.created_at, o.branch_id, r.id rid FROM orders o
               JOIN booking_resources r ON r.table_id = o.table_id AND r.deleted_at IS NULL
              WHERE o.tenant_id = p_tenant AND o.status = 'pending' AND o.table_id IS NOT NULL
                AND NOT EXISTS (SELECT 1 FROM booking_sessions s WHERE s.order_id = o.id AND s.status = 'active') LOOP
      INSERT INTO booking_sessions (tenant_id, branch_id, activity_code, source, order_id, started_at)
      VALUES (p_tenant, x.branch_id, v_act, 'migration', x.order_id, x.created_at) RETURNING id INTO v_sid;
      INSERT INTO booking_assignments (tenant_id, branch_id, resource_id, kind, period, session_id)
      VALUES (p_tenant, x.branch_id, x.rid, 'occupied', tstzrange(x.created_at, GREATEST(now(), x.created_at) + interval '30 minutes', '[)'), v_sid);
      n_sess := n_sess + 1;
    END LOOP;
    -- occupied tables with no open order -> session without order (reported)
    FOR x IN SELECT t.id, t.branch_id, t.updated_at, r.id rid FROM tables t JOIN booking_resources r ON r.table_id = t.id AND r.deleted_at IS NULL
              WHERE t.tenant_id = p_tenant AND t.deleted_at IS NULL AND t.status = 'occupied'
                AND NOT EXISTS (SELECT 1 FROM booking_assignments a JOIN booking_sessions s ON s.id = a.session_id
                                 WHERE a.resource_id = r.id AND a.released_at IS NULL AND s.status = 'active') LOOP
      INSERT INTO booking_sessions (tenant_id, branch_id, activity_code, source, started_at)
      VALUES (p_tenant, x.branch_id, v_act, 'migration', LEAST(x.updated_at, now())) RETURNING id INTO v_sid;
      INSERT INTO booking_assignments (tenant_id, branch_id, resource_id, kind, period, session_id)
      VALUES (p_tenant, x.branch_id, x.rid, 'occupied', tstzrange(LEAST(x.updated_at, now()), now() + interval '30 minutes', '[)'), v_sid);
      PERFORM fn_booking__event(p_tenant, x.branch_id, 'session', v_sid, 'migration.session_without_order', NULL, jsonb_build_object('table_id', x.id));
      n_orphan := n_orphan + 1;
    END LOOP;
    -- cleaning tables -> cleaning window
    FOR x IN SELECT t.branch_id, r.id rid FROM tables t JOIN booking_resources r ON r.table_id = t.id AND r.deleted_at IS NULL
              WHERE t.tenant_id = p_tenant AND t.deleted_at IS NULL AND t.status = 'cleaning'
                AND NOT EXISTS (SELECT 1 FROM booking_assignments a WHERE a.resource_id = r.id AND a.kind = 'cleaning' AND a.released_at IS NULL) LOOP
      SELECT * INTO v_set FROM fn_booking_effective_settings(p_tenant, x.branch_id);
      INSERT INTO booking_assignments (tenant_id, branch_id, resource_id, kind, period)
      VALUES (p_tenant, x.branch_id, x.rid, 'cleaning', tstzrange(now(), now() + make_interval(mins => GREATEST(v_set.cleaning_minutes, 1)), '[)'));
      n_clean := n_clean + 1;
    END LOOP;
    -- future confirmed reservations -> booked; oldest wins, conflicts logged (never deleted)
    FOR x IN SELECT rv.id, rv.branch_id, rv.start_at, rv.end_at, r.id rid FROM table_reservations rv
               JOIN booking_resources r ON r.table_id = rv.table_id AND r.deleted_at IS NULL
              WHERE rv.tenant_id = p_tenant AND rv.status = 'confirmed' AND rv.deleted_at IS NULL AND rv.end_at > now()
                AND NOT EXISTS (SELECT 1 FROM booking_assignments a WHERE a.reservation_id = rv.id AND a.released_at IS NULL)
              ORDER BY rv.created_at, rv.id LOOP
      BEGIN
        INSERT INTO booking_assignments (tenant_id, branch_id, resource_id, kind, period, reservation_id)
        VALUES (p_tenant, x.branch_id, x.rid, 'booked', tstzrange(x.start_at, x.end_at, '[)'), x.id);
        n_book := n_book + 1;
      EXCEPTION WHEN exclusion_violation THEN
        PERFORM fn_booking__event(p_tenant, x.branch_id, 'reservation', x.id, 'migration.conflict', NULL,
          jsonb_build_object('resource_id', x.rid, 'start', x.start_at, 'end', x.end_at));
        n_conf := n_conf + 1;
      END;
    END LOOP;
  END IF;
  RETURN jsonb_build_object('resources', n_res, 'sessions', n_sess, 'sessions_without_order', n_orphan,
                            'cleaning', n_clean, 'booked', n_book, 'conflicts', n_conf);
END $$;

-- ------------------------------------------- health / reconcile / activation / rollback (§9.1)
CREATE OR REPLACE FUNCTION fn_booking_health(p_tenant UUID) RETURNS JSONB LANGUAGE sql STABLE AS $$
  SELECT COALESCE(jsonb_agg(i), '[]'::jsonb) FROM (
    SELECT jsonb_build_object('issue','session_without_assignment','session_id', s.id) i
      FROM booking_sessions s WHERE s.tenant_id = p_tenant AND s.status = 'active'
       AND NOT EXISTS (SELECT 1 FROM booking_assignments a WHERE a.session_id = s.id AND a.released_at IS NULL AND a.kind = 'occupied')
    UNION ALL
    SELECT jsonb_build_object('issue','assignment_of_ended_session','assignment_id', a.id)
      FROM booking_assignments a JOIN booking_sessions s ON s.id = a.session_id
     WHERE a.tenant_id = p_tenant AND a.released_at IS NULL AND a.kind = 'occupied' AND s.status <> 'active'
    UNION ALL
    SELECT jsonb_build_object('issue','open_order_without_session','order_id', o.id)
      FROM orders o WHERE o.tenant_id = p_tenant AND o.status = 'pending' AND o.table_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM booking_sessions s WHERE s.order_id = o.id AND s.status = 'active')
    UNION ALL
    SELECT jsonb_build_object('issue','table_status_mismatch','table_id', t.id, 'status', t.status)
      FROM tables t JOIN booking_resources r ON r.table_id = t.id AND r.deleted_at IS NULL
     WHERE t.tenant_id = p_tenant AND t.deleted_at IS NULL
       AND ((t.status = 'occupied') <> EXISTS (SELECT 1 FROM booking_assignments a JOIN booking_sessions s ON s.id = a.session_id
                 WHERE a.resource_id = r.id AND a.released_at IS NULL AND a.kind = 'occupied' AND s.status = 'active'))
  ) q
$$;

-- safe restore: never deletes; re-attaches/creates what is missing and recomputes tables.status
CREATE OR REPLACE FUNCTION fn_booking_engine_reconcile(p_tenant UUID, p_actor UUID DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql AS $$
DECLARE v_before JSONB := fn_booking_health(p_tenant); x RECORD; v_after JSONB;
BEGIN
  PERFORM fn_booking__engine_on();
  -- live occupied assignment of an ended session -> release
  UPDATE booking_assignments a SET released_at = now(), release_reason = 'reconcile'
    FROM booking_sessions s WHERE s.id = a.session_id AND a.tenant_id = p_tenant
     AND a.released_at IS NULL AND a.kind = 'occupied' AND s.status <> 'active';
  -- active session that lost its assignment: re-create it from the order's table if free, else end it (logged)
  FOR x IN SELECT s.id, s.branch_id, r.id rid FROM booking_sessions s
             LEFT JOIN orders o ON o.id = s.order_id
             LEFT JOIN booking_resources r ON r.table_id = o.table_id AND r.deleted_at IS NULL
            WHERE s.tenant_id = p_tenant AND s.status = 'active'
              AND NOT EXISTS (SELECT 1 FROM booking_assignments a WHERE a.session_id = s.id AND a.released_at IS NULL AND a.kind = 'occupied') LOOP
    BEGIN
      IF x.rid IS NULL THEN RAISE exclusion_violation; END IF;
      INSERT INTO booking_assignments (tenant_id, branch_id, resource_id, kind, period, session_id)
      VALUES (p_tenant, x.branch_id, x.rid, 'occupied', tstzrange(now(), now() + interval '30 minutes', '[)'), x.id);
    EXCEPTION WHEN exclusion_violation THEN
      UPDATE booking_sessions SET status = 'ended', ended_at = now(), ended_by = p_actor WHERE id = x.id;
      PERFORM fn_booking__event(p_tenant, x.branch_id, 'session', x.id, 'reconcile.session_ended', p_actor, '{}');
    END;
  END LOOP;
  PERFORM fn_booking_backfill_tenant(p_tenant, true);   -- open orders without session -> session
  FOR x IN SELECT id FROM booking_resources WHERE tenant_id = p_tenant AND table_id IS NOT NULL AND deleted_at IS NULL LOOP
    PERFORM fn_booking__sync_table(x.id);
  END LOOP;
  v_after := fn_booking_health(p_tenant);
  PERFORM fn_booking__event(p_tenant, NULL, 'tenant', p_tenant, 'engine.reconcile', p_actor,
    jsonb_build_object('before', v_before, 'after', v_after));
  RETURN jsonb_build_object('before', v_before, 'after', v_after);
END $$;

CREATE OR REPLACE FUNCTION fn_booking_engine_activate(p_tenant UUID, p_actor UUID DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql AS $$
DECLARE v_report JSONB; v_health JSONB;
BEGIN
  PERFORM fn_booking__engine_on();
  PERFORM pg_advisory_xact_lock(hashtextextended('activate:' || p_tenant::text, 0));
  v_report := fn_booking_backfill_tenant(p_tenant, true);
  UPDATE booking_tenant_flags SET legacy_release_on_checkout = false,
         engine_activated_at = COALESCE(engine_activated_at, now()), booking_engine_enabled = true
   WHERE tenant_id = p_tenant;
  v_health := fn_booking_health(p_tenant);
  IF jsonb_array_length(v_health) > 0 THEN
    PERFORM fn_booking_engine_reconcile(p_tenant, p_actor);
    v_health := fn_booking_health(p_tenant);
  END IF;
  PERFORM fn_booking__event(p_tenant, NULL, 'tenant', p_tenant, 'engine.activate', p_actor,
    jsonb_build_object('backfill', v_report, 'health', v_health));
  RETURN jsonb_build_object('backfill', v_report, 'health', v_health);
END $$;

-- Rollback = fallback mode only: legacy API code paths again, but the payment/release separation,
-- sessions, reservations and assignments all stay. Refused (not executed) when state is unhealthy.
CREATE OR REPLACE FUNCTION fn_booking_engine_rollback(p_tenant UUID, p_actor UUID DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql AS $$
DECLARE v_health JSONB := fn_booking_health(p_tenant);
BEGIN
  IF jsonb_array_length(v_health) > 0 THEN
    PERFORM fn_booking__event(p_tenant, NULL, 'tenant', p_tenant, 'engine.rollback_refused', p_actor, jsonb_build_object('issues', v_health));
    RETURN jsonb_build_object('ok', false, 'issues', v_health, 'next', 'run fn_booking_engine_reconcile, then retry');
  END IF;
  UPDATE booking_tenant_flags SET booking_engine_enabled = false WHERE tenant_id = p_tenant;
  PERFORM fn_booking__event(p_tenant, NULL, 'tenant', p_tenant, 'engine.rollback', p_actor, '{}');
  RETURN jsonb_build_object('ok', true, 'mode', 'fallback');
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    PERFORM 1;
    EXECUTE (SELECT string_agg(format('GRANT EXECUTE ON FUNCTION %s TO service_role', p.oid::regprocedure), '; ')
               FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.proname LIKE 'fn\_booking%');
  END IF;
  -- not callable by browser roles (Supabase grants public functions to anon by default)
  EXECUTE (SELECT string_agg(format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', p.oid::regprocedure), '; ')
             FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname LIKE 'fn\_booking%');
  IF false THEN
  END IF;
END $$;

-- ROLLBACK (down): DROP FUNCTION each fn_booking_* above (no data is created by this file).
