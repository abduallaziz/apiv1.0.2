-- 356: notification closure II — wash "car ready" recovery without a time window.
-- Replaces the 10-minute overlap scan of 355 with a state-based scan of cars CURRENTLY waiting ('ready').
-- Same signature as 355 (no new overload). Adds one partial index (index only, no change to wash behaviour).
-- NOT applied to sefay_test / staging / production.

CREATE INDEX IF NOT EXISTS idx_wash_jobs_notify_ready ON wash_jobs (ready_at)
  WHERE status = 'ready' AND deleted_at IS NULL;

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
      -- STATE-based, no time window: every job that is CURRENTLY ready (the only state in which a "car ready"
      -- notice is still valid), became ready after activation, and has no notify event yet. A transaction that
      -- commits late is seen whenever it commits; a rolled-back one never exists; a car already delivered is
      -- no longer 'ready' and is never notified. Bounded by the partial index (only waiting cars).
      -- p_wash_overlap_seconds is kept in the signature (no overload) and ignored.
      FOR x IN EXECUTE
        'SELECT j.tenant_id, j.id, j.ready_at FROM wash_jobs j
          WHERE j.status = ''ready'' AND j.deleted_at IS NULL AND j.ready_at IS NOT NULL AND j.ready_at >= $1
            AND NOT EXISTS (SELECT 1 FROM domain_events_outbox o WHERE o.tenant_id = j.tenant_id
                  AND o.event_type = ''notify.wash.car_ready''
                  AND o.payload->>''occurrence_key'' = ''wash_job:'' || j.id || '':ready'')
          ORDER BY j.ready_at, j.id LIMIT $2'
        USING st.activated_at, p_batch LOOP
        BEGIN
          IF fn_notify_emit_car_ready(x.tenant_id, x.id) IS NOT NULL THEN v_wash := v_wash + 1; END IF;
        EXCEPTION WHEN OTHERS THEN
          RAISE WARNING 'notify recovery: wash job % failed: %', x.id, SQLERRM;  -- retried next pass
        END;
      END LOOP;
      UPDATE notification_recovery_state SET checkpoint_ts = now(), updated_at = now() WHERE source = 'wash_jobs';
    END IF;
  END IF;

  RETURN jsonb_build_object('active', true, 'booking_scanned', v_scanned, 'booking_emitted', v_emitted,
    'gaps_opened', v_gaps, 'gaps_filled', v_filled, 'wash_emitted', v_wash);
END $$;

REVOKE ALL ON FUNCTION fn_notify_recover(INT, INT, INT) FROM PUBLIC;
