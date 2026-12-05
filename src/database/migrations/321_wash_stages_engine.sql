-- 321. Wash queue v2 (2/4): stages engine, single stage owner, automatic assignment.
-- Design: docs/DESIGN_WASH_QUEUE_STAGES_TRACKING.md (owner approval 2026-11-17).
--
-- wash_jobs.status keeps its 5 values; 'washing' now means "in a work stage", the stage being stage_key.
-- wash_jobs.assigned_worker_id = the owner of the current stage (or of the first stage while waiting).
-- wash_stage_runs = one row per job per stage (owner, claimed, finished, duration): the history for reports.
--
-- Rules enforced here (the database is the authority):
--   * one owner per job per stage; a station claim never takes an order owned by someone else
--   * a worker never owns more open orders than queue_settings.max_open_per_worker (auto / station claims)
--   * a free worker = role 'worker', active, present (open attendance record) when asked, under the load cap
--   * no free worker: the order waits unassigned; fn_wash_auto_assign gives it to the first worker who frees up
--   * starting with no worker when worker_required_before_start: WASH_WORKER_REQUIRED

ALTER TABLE wash_jobs
  ADD COLUMN IF NOT EXISTS stage_key        TEXT,
  ADD COLUMN IF NOT EXISTS stage_started_at TIMESTAMPTZ;

-- Jobs already washing keep working: they sit in the implicit first stage.
UPDATE wash_jobs SET stage_key = 'wash', stage_started_at = COALESCE(washing_at, created_at)
 WHERE status = 'washing' AND stage_key IS NULL;

ALTER TABLE wash_job_events DROP CONSTRAINT IF EXISTS wash_job_events_event_type_check;
ALTER TABLE wash_job_events ADD CONSTRAINT wash_job_events_event_type_check
  CHECK (event_type IN ('created','status_changed','worker_assigned','stage_claimed','stage_finished'));

CREATE TABLE IF NOT EXISTS wash_stage_runs (
  id               UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id        UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  job_id           UUID        NOT NULL REFERENCES wash_jobs(id) ON DELETE CASCADE,
  stage_key        TEXT        NOT NULL,
  worker_id        UUID        REFERENCES users(id),
  claimed_via      TEXT        CHECK (claimed_via IN ('manual','auto','station')),
  claimed_by       UUID        REFERENCES users(id),
  claimed_at       TIMESTAMPTZ,
  started_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at      TIMESTAMPTZ,
  duration_seconds INTEGER,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at       TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_wash_stage_runs_open
  ON wash_stage_runs (job_id, stage_key) WHERE finished_at IS NULL AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_wash_stage_runs_job
  ON wash_stage_runs (tenant_id, job_id, started_at);
CREATE INDEX IF NOT EXISTS idx_wash_stage_runs_worker
  ON wash_stage_runs (tenant_id, worker_id, finished_at) WHERE deleted_at IS NULL;

ALTER TABLE wash_stage_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_session_isolation ON wash_stage_runs
  FOR ALL USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
GRANT ALL PRIVILEGES ON public.wash_stage_runs TO service_role;

-- Live board: stage runs are not subscribed (the board reads wash_jobs, which already is).

-- ---------------------------------------------------------------------
-- A free worker of a branch, or NULL. Order: fewest open orders, then longest idle, then random.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_wash_pick_free_worker(
  p_tenant_id   uuid,
  p_branch_id   uuid,
  p_exclude_job uuid DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
AS $function$
DECLARE
  s   queue_settings := fn_wash_queue_settings(p_tenant_id);
  v_w uuid;
BEGIN
  SELECT u.id INTO v_w
    FROM users u
   WHERE u.tenant_id = p_tenant_id
     AND u.role = 'worker'
     AND u.is_active
     AND (NOT s.auto_assign_present_only OR EXISTS (
            SELECT 1 FROM attendance_records a
             WHERE a.tenant_id = u.tenant_id AND a.user_id = u.id AND a.check_out_at IS NULL
               AND (a.branch_id IS NULL OR a.branch_id = p_branch_id)))
     AND (SELECT count(*) FROM wash_jobs j
           WHERE j.tenant_id = u.tenant_id AND j.assigned_worker_id = u.id
             AND j.status IN ('waiting','washing') AND j.deleted_at IS NULL
             AND (p_exclude_job IS NULL OR j.id <> p_exclude_job)) < s.max_open_per_worker
   ORDER BY
     CASE WHEN s.auto_assign_least_load THEN
       (SELECT count(*) FROM wash_jobs j
         WHERE j.tenant_id = u.tenant_id AND j.assigned_worker_id = u.id
           AND j.status IN ('waiting','washing') AND j.deleted_at IS NULL)
     ELSE 0 END ASC,
     (SELECT max(r.finished_at) FROM wash_stage_runs r
       WHERE r.tenant_id = u.tenant_id AND r.worker_id = u.id) ASC NULLS FIRST,
     random()
   LIMIT 1;
  RETURN v_w;
END;
$function$;

-- Give one unassigned job a free worker. Returns the worker, or NULL when none is free / auto-assign is off.
CREATE OR REPLACE FUNCTION fn_wash_auto_assign_job(
  p_tenant_id uuid,
  p_job_id    uuid,
  p_actor_id  uuid DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
AS $function$
DECLARE
  s     queue_settings := fn_wash_queue_settings(p_tenant_id);
  v_job wash_jobs;
  v_w   uuid;
BEGIN
  IF NOT s.auto_assign_enabled THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_job FROM wash_jobs
   WHERE id = p_job_id AND tenant_id = p_tenant_id AND deleted_at IS NULL
     AND status IN ('waiting','washing') AND assigned_worker_id IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  v_w := fn_wash_pick_free_worker(p_tenant_id, v_job.branch_id, p_job_id);
  IF v_w IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE wash_jobs SET assigned_worker_id = v_w, updated_at = now() WHERE id = p_job_id;
  UPDATE wash_stage_runs SET worker_id = v_w, claimed_via = 'auto', claimed_by = p_actor_id, claimed_at = now(), updated_at = now()
   WHERE job_id = p_job_id AND finished_at IS NULL AND deleted_at IS NULL AND worker_id IS NULL;
  INSERT INTO wash_job_events (tenant_id, job_id, event_type, from_worker_id, to_worker_id, actor_id)
  VALUES (p_tenant_id, p_job_id, 'worker_assigned', NULL, v_w, p_actor_id);
  RETURN v_w;
END;
$function$;

-- Branch pass: oldest unassigned job first, while there are free workers. Returns how many were assigned.
CREATE OR REPLACE FUNCTION fn_wash_auto_assign(
  p_tenant_id uuid,
  p_branch_id uuid,
  p_actor_id  uuid DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql
AS $function$
DECLARE
  s     queue_settings := fn_wash_queue_settings(p_tenant_id);
  v_job uuid;
  v_n   integer := 0;
BEGIN
  IF NOT s.auto_assign_enabled THEN
    RETURN 0;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(p_tenant_id::text || ':' || p_branch_id::text));
  LOOP
    SELECT j.id INTO v_job FROM wash_jobs j
     WHERE j.tenant_id = p_tenant_id AND j.branch_id = p_branch_id AND j.deleted_at IS NULL
       AND j.status IN ('waiting','washing') AND j.assigned_worker_id IS NULL
     ORDER BY COALESCE(j.stage_started_at, j.created_at), j.created_at
     LIMIT 1;
    EXIT WHEN v_job IS NULL;
    EXIT WHEN fn_wash_auto_assign_job(p_tenant_id, v_job, p_actor_id) IS NULL;
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$function$;

-- ---------------------------------------------------------------------
-- Status transition (same signature as 256). Adds: required worker / auto-assign when a job
-- starts, and the stage bookkeeping (first stage + its run on start, runs closed on ready/cancel).
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_wash_job_transition(
  p_tenant_id     uuid,
  p_job_id        uuid,
  p_to            text,
  p_actor_id      uuid,
  p_allow_rewash  boolean DEFAULT false
) RETURNS wash_jobs
LANGUAGE plpgsql
AS $function$
DECLARE
  v_job   wash_jobs;
  v_from  text;
  v_ok    boolean;
  v_stage text;
  s       queue_settings := fn_wash_queue_settings(p_tenant_id);
BEGIN
  SELECT * INTO v_job FROM wash_jobs
   WHERE id = p_job_id AND tenant_id = p_tenant_id AND deleted_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'WASH_JOB_NOT_FOUND: wash job not found';
  END IF;
  v_from := v_job.status;

  v_ok := (v_from = 'waiting' AND p_to IN ('washing','cancelled'))
       OR (v_from = 'washing' AND p_to IN ('ready','cancelled'))
       OR (v_from = 'ready'   AND p_to = 'delivered')
       OR (v_from = 'ready'   AND p_to = 'washing' AND p_allow_rewash);

  IF NOT v_ok THEN
    IF v_from = 'ready' AND p_to = 'washing' THEN
      RAISE EXCEPTION 'WASH_REWASH_NOT_ALLOWED: only an authorised role may send a ready car back to washing';
    END IF;
    RAISE EXCEPTION 'WASH_INVALID_TRANSITION: cannot change a % job to %', v_from, p_to;
  END IF;

  -- Starting without an owner: try a free worker, otherwise refuse when the tenant requires one.
  IF p_to = 'washing' AND v_from = 'waiting' AND v_job.assigned_worker_id IS NULL THEN
    PERFORM fn_wash_auto_assign_job(p_tenant_id, p_job_id, p_actor_id);
    SELECT * INTO v_job FROM wash_jobs WHERE id = p_job_id;
    IF v_job.assigned_worker_id IS NULL AND s.worker_required_before_start THEN
      RAISE EXCEPTION 'WASH_WORKER_REQUIRED: a worker must be assigned before the order starts';
    END IF;
  END IF;

  UPDATE wash_jobs SET
    status       = p_to,
    washing_at   = CASE WHEN p_to = 'washing' AND washing_at IS NULL THEN now() ELSE washing_at END,
    ready_at     = CASE WHEN p_to = 'ready' THEN now() WHEN p_to = 'washing' THEN NULL ELSE ready_at END,
    delivered_at = CASE WHEN p_to = 'delivered' THEN now() ELSE delivered_at END,
    cancelled_at = CASE WHEN p_to = 'cancelled' THEN now() ELSE cancelled_at END,
    -- a re-wash must be able to notify again when it is ready the second time
    ready_notified_at = CASE WHEN p_to = 'washing' THEN NULL ELSE ready_notified_at END,
    updated_at   = now()
  WHERE id = p_job_id
  RETURNING * INTO v_job;

  IF p_to = 'washing' THEN
    v_stage := fn_wash_stage_next(p_tenant_id, NULL);
    UPDATE wash_jobs SET stage_key = v_stage, stage_started_at = now() WHERE id = p_job_id RETURNING * INTO v_job;
    INSERT INTO wash_stage_runs (tenant_id, job_id, stage_key, worker_id, claimed_via, claimed_by, claimed_at)
    VALUES (p_tenant_id, p_job_id, v_stage, v_job.assigned_worker_id,
            CASE WHEN v_job.assigned_worker_id IS NULL THEN NULL ELSE 'manual' END,
            CASE WHEN v_job.assigned_worker_id IS NULL THEN NULL ELSE p_actor_id END,
            CASE WHEN v_job.assigned_worker_id IS NULL THEN NULL ELSE now() END);
  ELSE
    UPDATE wash_stage_runs SET finished_at = now(),
           duration_seconds = GREATEST(0, EXTRACT(EPOCH FROM (now() - started_at))::int), updated_at = now()
     WHERE job_id = p_job_id AND finished_at IS NULL AND deleted_at IS NULL;
    IF p_to IN ('ready','delivered','cancelled') THEN
      UPDATE wash_jobs SET stage_key = NULL, stage_started_at = NULL WHERE id = p_job_id RETURNING * INTO v_job;
    END IF;
  END IF;

  INSERT INTO wash_job_events (tenant_id, job_id, event_type, from_status, to_status, actor_id)
  VALUES (p_tenant_id, p_job_id, 'status_changed', v_from, p_to, p_actor_id);

  RETURN v_job;
END;
$function$;

-- ---------------------------------------------------------------------
-- Assign / reassign / unassign (same signature as 256). Also moves the open stage run to the new owner.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_wash_job_assign(
  p_tenant_id uuid,
  p_job_id    uuid,
  p_worker_id uuid,
  p_actor_id  uuid
) RETURNS wash_jobs
LANGUAGE plpgsql
AS $function$
DECLARE
  v_job wash_jobs;
  v_old uuid;
BEGIN
  SELECT * INTO v_job FROM wash_jobs
   WHERE id = p_job_id AND tenant_id = p_tenant_id AND deleted_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'WASH_JOB_NOT_FOUND: wash job not found';
  END IF;
  IF v_job.status IN ('delivered','cancelled') THEN
    RAISE EXCEPTION 'WASH_INVALID_TRANSITION: cannot assign a worker to a % job', v_job.status;
  END IF;
  IF p_worker_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM users WHERE id = p_worker_id AND tenant_id = p_tenant_id) THEN
    RAISE EXCEPTION 'WASH_WORKER_NOT_FOUND: worker not found';
  END IF;

  v_old := v_job.assigned_worker_id;
  UPDATE wash_jobs SET assigned_worker_id = p_worker_id, updated_at = now()
   WHERE id = p_job_id RETURNING * INTO v_job;
  UPDATE wash_stage_runs SET worker_id = p_worker_id,
         claimed_via = CASE WHEN p_worker_id IS NULL THEN NULL ELSE 'manual' END,
         claimed_by = CASE WHEN p_worker_id IS NULL THEN NULL ELSE p_actor_id END,
         claimed_at = CASE WHEN p_worker_id IS NULL THEN NULL ELSE now() END, updated_at = now()
   WHERE job_id = p_job_id AND finished_at IS NULL AND deleted_at IS NULL;

  INSERT INTO wash_job_events (tenant_id, job_id, event_type, from_worker_id, to_worker_id, actor_id)
  VALUES (p_tenant_id, p_job_id, 'worker_assigned', v_old, p_worker_id, p_actor_id);

  RETURN v_job;
END;
$function$;

-- Manual assignment by a role the tenant allows (cashier / supervisor ...).
CREATE OR REPLACE FUNCTION fn_wash_assign_checked(
  p_tenant_id  uuid,
  p_job_id     uuid,
  p_worker_id  uuid,
  p_actor_id   uuid,
  p_actor_role text
) RETURNS wash_jobs
LANGUAGE plpgsql
AS $function$
DECLARE
  s queue_settings := fn_wash_queue_settings(p_tenant_id);
BEGIN
  IF NOT s.manual_assign_enabled OR p_actor_role IS NULL
     OR NOT (p_actor_role = ANY (s.manual_assign_roles) OR p_actor_role IN ('superadmin','owner')) THEN
    RAISE EXCEPTION 'WASH_ROLE_NOT_ALLOWED: this role may not assign workers';
  END IF;
  RETURN fn_wash_job_assign(p_tenant_id, p_job_id, p_worker_id, p_actor_id);
END;
$function$;

-- ---------------------------------------------------------------------
-- A worker claims the current stage from a station page. Never takes an order owned by someone else.
-- A waiting order starts (first stage) at the claim.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_wash_claim_stage(
  p_tenant_id uuid,
  p_job_id    uuid,
  p_worker_id uuid
) RETURNS wash_jobs
LANGUAGE plpgsql
AS $function$
DECLARE
  s     queue_settings := fn_wash_queue_settings(p_tenant_id);
  v_job wash_jobs;
BEGIN
  IF NOT s.work_screen_enabled THEN
    RAISE EXCEPTION 'WASH_STATION_DISABLED: the work screen is not enabled for this tenant';
  END IF;
  SELECT * INTO v_job FROM wash_jobs
   WHERE id = p_job_id AND tenant_id = p_tenant_id AND deleted_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'WASH_JOB_NOT_FOUND: wash job not found';
  END IF;
  IF v_job.status NOT IN ('waiting','washing') THEN
    RAISE EXCEPTION 'WASH_INVALID_TRANSITION: cannot claim a % job', v_job.status;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_worker_id AND tenant_id = p_tenant_id AND is_active) THEN
    RAISE EXCEPTION 'WASH_WORKER_NOT_FOUND: worker not found';
  END IF;
  IF v_job.assigned_worker_id IS NOT NULL AND v_job.assigned_worker_id <> p_worker_id THEN
    RAISE EXCEPTION 'WASH_ALREADY_CLAIMED: this order belongs to another worker';
  END IF;
  IF v_job.assigned_worker_id IS NULL AND (
       SELECT count(*) FROM wash_jobs j
        WHERE j.tenant_id = p_tenant_id AND j.assigned_worker_id = p_worker_id
          AND j.status IN ('waiting','washing') AND j.deleted_at IS NULL AND j.id <> p_job_id) >= s.max_open_per_worker THEN
    RAISE EXCEPTION 'WASH_WORKER_AT_CAPACITY: the worker already has the maximum open orders';
  END IF;

  IF v_job.assigned_worker_id IS NULL THEN
    UPDATE wash_jobs SET assigned_worker_id = p_worker_id, updated_at = now() WHERE id = p_job_id;
    INSERT INTO wash_job_events (tenant_id, job_id, event_type, from_worker_id, to_worker_id, actor_id)
    VALUES (p_tenant_id, p_job_id, 'worker_assigned', NULL, p_worker_id, p_worker_id);
  END IF;
  IF v_job.status = 'waiting' THEN
    v_job := fn_wash_job_transition(p_tenant_id, p_job_id, 'washing', p_worker_id, false);
  END IF;
  UPDATE wash_stage_runs SET worker_id = p_worker_id, claimed_via = 'station', claimed_by = p_worker_id,
         claimed_at = COALESCE(claimed_at, now()), updated_at = now()
   WHERE job_id = p_job_id AND finished_at IS NULL AND deleted_at IS NULL;
  INSERT INTO wash_job_events (tenant_id, job_id, event_type, to_worker_id, actor_id)
  VALUES (p_tenant_id, p_job_id, 'stage_claimed', p_worker_id, p_worker_id);
  SELECT * INTO v_job FROM wash_jobs WHERE id = p_job_id;
  RETURN v_job;
END;
$function$;

-- ---------------------------------------------------------------------
-- The owner (or an allowed role) finishes the current stage: next stage with no owner, or ready after the last.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_wash_finish_stage(
  p_tenant_id  uuid,
  p_job_id     uuid,
  p_actor_id   uuid,
  p_actor_role text
) RETURNS wash_jobs
LANGUAGE plpgsql
AS $function$
DECLARE
  s      queue_settings := fn_wash_queue_settings(p_tenant_id);
  v_job  wash_jobs;
  v_next text;
BEGIN
  SELECT * INTO v_job FROM wash_jobs
   WHERE id = p_job_id AND tenant_id = p_tenant_id AND deleted_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'WASH_JOB_NOT_FOUND: wash job not found';
  END IF;
  IF v_job.status <> 'washing' OR v_job.stage_key IS NULL THEN
    RAISE EXCEPTION 'WASH_INVALID_TRANSITION: only a job in a work stage can finish it';
  END IF;
  IF v_job.assigned_worker_id IS DISTINCT FROM p_actor_id
     AND NOT (p_actor_role = ANY (s.manual_assign_roles) OR p_actor_role IN ('superadmin','owner')) THEN
    RAISE EXCEPTION 'WASH_NOT_OWNER: only the owner of this stage can finish it';
  END IF;

  v_next := fn_wash_stage_next(p_tenant_id, v_job.stage_key);
  IF v_next IS NULL THEN
    RETURN fn_wash_job_transition(p_tenant_id, p_job_id, 'ready', p_actor_id, false);
  END IF;

  UPDATE wash_stage_runs SET finished_at = now(),
         duration_seconds = GREATEST(0, EXTRACT(EPOCH FROM (now() - started_at))::int), updated_at = now()
   WHERE job_id = p_job_id AND finished_at IS NULL AND deleted_at IS NULL;
  INSERT INTO wash_job_events (tenant_id, job_id, event_type, from_worker_id, actor_id)
  VALUES (p_tenant_id, p_job_id, 'stage_finished', v_job.assigned_worker_id, p_actor_id);

  UPDATE wash_jobs SET stage_key = v_next, stage_started_at = now(), assigned_worker_id = NULL, updated_at = now()
   WHERE id = p_job_id RETURNING * INTO v_job;
  INSERT INTO wash_stage_runs (tenant_id, job_id, stage_key) VALUES (p_tenant_id, p_job_id, v_next);
  RETURN v_job;
END;
$function$;

GRANT EXECUTE ON FUNCTION fn_wash_pick_free_worker(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION fn_wash_auto_assign_job(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION fn_wash_auto_assign(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION fn_wash_job_transition(uuid, uuid, text, uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION fn_wash_job_assign(uuid, uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION fn_wash_assign_checked(uuid, uuid, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION fn_wash_claim_stage(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION fn_wash_finish_stage(uuid, uuid, uuid, text) TO service_role;
