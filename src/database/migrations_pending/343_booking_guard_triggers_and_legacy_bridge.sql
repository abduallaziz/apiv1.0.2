-- 343_booking_guard_triggers_and_legacy_bridge.sql   (PENDING — dev/test only)
-- Design §5, §9, §9.1. Does NOT replace fn_open_dine_in_table / fn_checkout_dine_in_table(_v2):
-- it bridges their writes at the trigger level, so the existing sale/table functions keep working
-- unchanged for every tenant, and for ACTIVATED tenants (engine_activated_at set — permanent)
--   * paying never frees the table (both checkout orderings: 072 frees then completes; 259 completes then frees);
--   * a legacy "release" of a table = the customer left -> session ends -> cleaning;
--   * opening a dine-in order on a table creates/links the engine session.
-- Non-activated tenants: every trigger is a no-op (legacy behaviour byte-for-byte).
-- Guard triggers on reservations/waitlist: mode per tenant: off (no-op), warn (log 'guard.bypass'),
-- enforce (reject). Engine functions set app.booking_engine='on' and always pass.

-- -------------------------------------------------------------- guards
CREATE OR REPLACE FUNCTION fn_booking_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_tenant UUID; v_mode TEXT;
BEGIN
  IF current_setting('app.booking_engine', true) = 'on' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  v_tenant := CASE WHEN TG_OP = 'DELETE' THEN OLD.tenant_id ELSE NEW.tenant_id END;
  SELECT guard_mode INTO v_mode FROM booking_tenant_flags WHERE tenant_id = v_tenant;
  IF v_mode = 'enforce' THEN
    RAISE EXCEPTION 'BOOKING_GUARD: direct % on % is not allowed; use the booking engine', TG_OP, TG_TABLE_NAME;
  ELSIF v_mode = 'warn' THEN
    INSERT INTO booking_events (tenant_id, entity, entity_id, action, data)
    VALUES (v_tenant, TG_TABLE_NAME, CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END, 'guard.bypass',
            jsonb_build_object('op', TG_OP));
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

DROP TRIGGER IF EXISTS trg_booking_guard ON table_reservations;
CREATE TRIGGER trg_booking_guard BEFORE INSERT OR UPDATE OR DELETE ON table_reservations
  FOR EACH ROW EXECUTE FUNCTION fn_booking_guard();
DROP TRIGGER IF EXISTS trg_booking_guard ON waitlist_entries;
CREATE TRIGGER trg_booking_guard BEFORE INSERT OR UPDATE OR DELETE ON waitlist_entries
  FOR EACH ROW EXECUTE FUNCTION fn_booking_guard();
-- booking_sessions/booking_assignments are engine-internal (no API writes them directly); not guarded so
-- FK cascades (e.g. an empty order deleted on release -> order_id SET NULL) keep working.

-- ------------------------------------------------ tables -> booking_resources sync
CREATE OR REPLACE FUNCTION fn_booking_sync_table_resource() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM booking_tenant_flags WHERE tenant_id = NEW.tenant_id) THEN
    RETURN NEW;   -- tenant not backfilled yet (345 creates its resources)
  END IF;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO booking_resources (tenant_id, branch_id, activity_code, type_code, name, capacity, table_id)
    SELECT NEW.tenant_id, NEW.branch_id, fn_booking__tenant_activity(NEW.tenant_id), 'table', NEW.name, NEW.capacity, NEW.id
     WHERE NEW.deleted_at IS NULL;
  ELSIF NEW.name IS DISTINCT FROM OLD.name OR NEW.capacity IS DISTINCT FROM OLD.capacity
     OR NEW.branch_id IS DISTINCT FROM OLD.branch_id OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
    UPDATE booking_resources SET name = NEW.name, capacity = NEW.capacity, branch_id = NEW.branch_id,
           deleted_at = NEW.deleted_at, updated_at = now()
     WHERE table_id = NEW.id AND (deleted_at IS NULL OR NEW.deleted_at IS NULL);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_booking_sync_table_resource ON tables;
CREATE TRIGGER trg_booking_sync_table_resource AFTER INSERT OR UPDATE ON tables
  FOR EACH ROW EXECUTE FUNCTION fn_booking_sync_table_resource();

-- -------------------------------------------- checkout never frees an activated tenant's table
-- helper: comma list GUCs scoped to the transaction
CREATE OR REPLACE FUNCTION fn_booking__mark(p_key TEXT, p_id UUID) RETURNS void LANGUAGE sql AS $$
  SELECT set_config(p_key, COALESCE(current_setting(p_key, true), '') || ',' || p_id::text, true)
$$;
CREATE OR REPLACE FUNCTION fn_booking__marked(p_key TEXT, p_id UUID) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT position(',' || p_id::text IN COALESCE(current_setting(p_key, true), '')) > 0
$$;

-- orders: a dine-in order leaving 'pending' (= checkout). Mark the table and keep it occupied.
CREATE OR REPLACE FUNCTION fn_booking_on_order_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_rid UUID; v_sid UUID;
BEGIN
  IF NEW.table_id IS NULL OR NOT fn_booking__activated(NEW.tenant_id) THEN RETURN NEW; END IF;
  SELECT id INTO v_rid FROM booking_resources WHERE table_id = NEW.table_id AND deleted_at IS NULL;
  IF v_rid IS NULL THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' AND NEW.status = 'pending' THEN
    -- legacy open of a table: link to the active session, or start one (walk-in)
    SELECT s.id INTO v_sid FROM booking_assignments a JOIN booking_sessions s ON s.id = a.session_id
     WHERE a.resource_id = v_rid AND a.released_at IS NULL AND a.kind = 'occupied' AND s.status = 'active' LIMIT 1;
    PERFORM fn_booking__engine_on();
    IF v_sid IS NOT NULL THEN
      UPDATE booking_sessions SET order_id = NEW.id WHERE id = v_sid AND order_id IS NULL;
    ELSE
      PERFORM fn_booking_start_session(NEW.tenant_id, NEW.branch_id, fn_booking__tenant_activity(NEW.tenant_id),
        ARRAY[v_rid], NULL, NEW.id, NEW.cashier_id, NULL, 'legacy');
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status = 'completed' THEN
    -- (a cancelled order = opened by mistake, not a payment: the table release then ends the session)
    PERFORM fn_booking__mark('booking.checkout_tables', NEW.table_id);
    -- 072 ordering freed the table before completing the order: restore it while the session lives
    PERFORM fn_booking__sync_table(v_rid);
    PERFORM fn_booking__event(NEW.tenant_id, NEW.branch_id, 'session', NULL, 'checkout.table_kept', NEW.cashier_id,
      jsonb_build_object('order_id', NEW.id, 'table_id', NEW.table_id));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_booking_on_order_change ON orders;
CREATE TRIGGER trg_booking_on_order_change AFTER INSERT OR UPDATE OF status ON orders
  FOR EACH ROW EXECUTE FUNCTION fn_booking_on_order_change();

-- tables: occupied -> available on an activated tenant while a session is still active on that table.
-- (Engine writes never hit this: the engine ends the session before it syncs the table to available.
--  Deciding on "active session exists" rather than on the transaction-wide engine flag keeps this
--  correct when engine and legacy writes share one transaction, e.g. checkout via the order trigger.)
CREATE OR REPLACE FUNCTION fn_booking_on_table_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT (OLD.status = 'occupied' AND NEW.status = 'available') OR NOT fn_booking__activated(NEW.tenant_id) THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM booking_resources r
                   JOIN booking_assignments a ON a.resource_id = r.id AND a.released_at IS NULL AND a.kind = 'occupied'
                   JOIN booking_sessions s ON s.id = a.session_id AND s.status = 'active'
                  WHERE r.table_id = NEW.id AND r.deleted_at IS NULL) THEN
    RETURN NEW;
  END IF;
  IF fn_booking__marked('booking.checkout_tables', NEW.id) THEN
    NEW.status := 'occupied';          -- 259 ordering: payment does not free the table
  ELSE
    PERFORM fn_booking__mark('booking.legacy_release', NEW.id);   -- decided at commit (see below)
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_booking_on_table_status ON tables;
CREATE TRIGGER trg_booking_on_table_status BEFORE UPDATE OF status ON tables
  FOR EACH ROW EXECUTE FUNCTION fn_booking_on_table_status();

-- at commit: a legacy release that was not part of a checkout = the customer left -> end session (+cleaning)
CREATE OR REPLACE FUNCTION fn_booking_on_table_release_commit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_rid UUID; v_sid UUID;
BEGIN
  IF NOT fn_booking__marked('booking.legacy_release', NEW.id) OR fn_booking__marked('booking.checkout_tables', NEW.id)
     OR fn_booking__marked('booking.release_done', NEW.id) THEN
    RETURN NULL;
  END IF;
  PERFORM fn_booking__mark('booking.release_done', NEW.id);
  SELECT id INTO v_rid FROM booking_resources WHERE table_id = NEW.id AND deleted_at IS NULL;
  SELECT s.id INTO v_sid FROM booking_assignments a JOIN booking_sessions s ON s.id = a.session_id
   WHERE a.resource_id = v_rid AND a.released_at IS NULL AND a.kind = 'occupied' AND s.status = 'active' LIMIT 1;
  IF v_sid IS NOT NULL THEN
    PERFORM fn_booking_end_session(NEW.tenant_id, v_sid, NULL, true);
  ELSIF v_rid IS NOT NULL THEN
    PERFORM fn_booking__sync_table(v_rid);
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_booking_on_table_release_commit ON tables;
CREATE CONSTRAINT TRIGGER trg_booking_on_table_release_commit AFTER UPDATE OF status ON tables
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_booking_on_table_release_commit();

-- ROLLBACK (down): DROP the 7 triggers and their functions above. Data is untouched; the sale
-- functions were never replaced, so behaviour returns to the pre-343 state immediately.
