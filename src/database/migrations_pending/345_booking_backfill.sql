-- 345_booking_backfill.sql   (PENDING — dev/test only). Design §7, stage C of §9.
-- One atomic transaction. Creates rows / fills NEW columns only; no existing value is changed or deleted.
-- Occupancy (sessions for open orders, cleaning, booked assignments) is NOT created here: it is built
-- per tenant at activation (fn_booking_engine_activate), when legacy writes stop being the source of
-- truth — creating it now would go stale while non-activated tenants keep writing the legacy way.
-- Guard mode is set to 'warn' (log, never reject).

DO $$
DECLARE
  t RECORD;
  c_res_before BIGINT; c_wl_before BIGINT; c_tables BIGINT;
  c_res_after BIGINT; c_wl_after BIGINT; c_resources BIGINT; c_dupe BIGINT; c_changed BIGINT;
BEGIN
  SELECT count(*) INTO c_res_before FROM table_reservations;
  SELECT count(*) INTO c_wl_before FROM waitlist_entries;
  CREATE TEMP TABLE _bk_snapshot ON COMMIT DROP AS
    SELECT id, tenant_id, table_id, customer_name, party_size, reservation_time, status FROM table_reservations;

  FOR t IN SELECT id FROM tenants LOOP
    PERFORM fn_booking_backfill_tenant(t.id, false);
  END LOOP;
  UPDATE booking_tenant_flags SET guard_mode = 'warn' WHERE guard_mode = 'off';

  SELECT count(*) INTO c_res_after FROM table_reservations;
  SELECT count(*) INTO c_wl_after FROM waitlist_entries;
  SELECT count(*) INTO c_tables FROM tables WHERE deleted_at IS NULL;
  SELECT count(*) INTO c_resources FROM booking_resources r JOIN tables tb ON tb.id = r.table_id
   WHERE r.deleted_at IS NULL AND tb.deleted_at IS NULL;
  SELECT count(*) INTO c_dupe FROM (SELECT table_id FROM booking_resources WHERE deleted_at IS NULL AND table_id IS NOT NULL
                                     GROUP BY table_id HAVING count(*) > 1) d;
  SELECT count(*) INTO c_changed FROM _bk_snapshot s JOIN table_reservations r ON r.id = s.id
   WHERE (r.tenant_id, r.table_id, r.customer_name, r.party_size, r.reservation_time, r.status)
         IS DISTINCT FROM (s.tenant_id, s.table_id, s.customer_name, s.party_size, s.reservation_time, s.status);

  IF c_res_after <> c_res_before OR c_wl_after <> c_wl_before THEN
    RAISE EXCEPTION 'BACKFILL_VERIFY: row counts changed (reservations % -> %, waitlist % -> %)',
      c_res_before, c_res_after, c_wl_before, c_wl_after;
  END IF;
  IF c_resources <> c_tables OR c_dupe > 0 THEN
    RAISE EXCEPTION 'BACKFILL_VERIFY: tables % vs resources % (duplicates %)', c_tables, c_resources, c_dupe;
  END IF;
  IF c_changed > 0 THEN
    RAISE EXCEPTION 'BACKFILL_VERIFY: % existing reservations had original fields changed', c_changed;
  END IF;
  RAISE NOTICE 'booking backfill ok: tables=%, resources=%, reservations=%, waitlist=%', c_tables, c_resources, c_res_after, c_wl_after;
END $$;

-- ROLLBACK (down): DELETE FROM booking_resources; DELETE FROM booking_settings; DELETE FROM booking_tenant_flags;
--   UPDATE table_reservations SET branch_id=NULL, activity_code=NULL, start_at=NULL, end_at=NULL, legacy=false;
--   UPDATE waitlist_entries SET activity_code=NULL, number=NULL, queue_key=NULL;  (original columns untouched)
