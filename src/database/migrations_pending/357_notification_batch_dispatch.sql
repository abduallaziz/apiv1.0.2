-- 357: notification performance P2 — batched in-app dispatch.
--   1. Permission Revision: one counter per tenant (+ one global row) bumped by triggers on EVERY table the
--      permission engine reads (users, user_roles, roles, role_permissions, permissions,
--      tenant_role_permissions, user_permissions_override). Bumps take the counter's row lock.
--   2. Lease-based batch claim (claim_token = fencing token, lease_until, claimed_by) with per-tenant quota and
--      "one live batch per tenant" enforced IN THE DATABASE (all workers, all servers).
--   3. fn_notify_batch_inapp_deliver: ONE statement set per chunk; checks fencing token + lease, holds the
--      revision rows FOR SHARE (a concurrent permission change waits, or the deliver sees it and refuses),
--      re-checks membership / active / branch in SQL, inserts notifications ON CONFLICT DO NOTHING.
--      The permission DECISION is still made by PermissionsService (no permission rules in SQL).
--   4. fn_notify_tick: SAME signature (no overload). Batch-claimed rows are reaped by lease, not by started_at.
-- Only the in_app channel is batched. WhatsApp (money, consent, unknown) and Web Push (unknown, never re-sent)
-- stay on the existing single path, unchanged.
-- Switch: NOTIFY_BATCH_DISPATCH_ENABLED (API env), OFF by default. Nothing here changes behaviour while OFF,
-- except the revision triggers (a counter UPDATE per permission change) and the tick's lease rule (only applies
-- to rows that carry a claim_token, which exist only once the switch was ON).
-- NOT applied to sefay_test / staging / production.

-- ---------------------------------------------------------------------------
-- 1. Permission Revision
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notification_permission_revision (
  scope_id   UUID PRIMARY KEY,               -- tenant id, or the nil uuid for changes that affect every tenant
  rev        BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
INSERT INTO notification_permission_revision (scope_id) VALUES ('00000000-0000-0000-0000-000000000000')
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION fn_notify__perm_bump(p_scope UUID)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  INSERT INTO notification_permission_revision AS r (scope_id, rev)
  VALUES (coalesce(p_scope, '00000000-0000-0000-0000-000000000000'::uuid), 1)
  ON CONFLICT (scope_id) DO UPDATE SET rev = r.rev + 1, updated_at = now();
$$;

CREATE OR REPLACE FUNCTION fn_notify__perm_bump_trg()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_old UUID; v_new UUID;
BEGIN
  IF TG_LEVEL = 'STATEMENT' THEN            -- TRUNCATE: scope unknown => every tenant
    PERFORM fn_notify__perm_bump(NULL);
    RETURN NULL;
  END IF;
  IF TG_TABLE_NAME IN ('role_permissions','permissions') THEN
    PERFORM fn_notify__perm_bump(NULL);
    RETURN NULL;
  END IF;
  IF TG_TABLE_NAME = 'users' THEN
    IF TG_OP <> 'INSERT' THEN v_old := OLD.tenant_id; END IF;
    IF TG_OP <> 'DELETE' THEN v_new := NEW.tenant_id; END IF;
  ELSIF TG_TABLE_NAME IN ('user_roles','user_permissions_override') THEN
    IF TG_OP <> 'INSERT' THEN SELECT tenant_id INTO v_old FROM users WHERE id = OLD.user_id; END IF;
    IF TG_OP <> 'DELETE' THEN SELECT tenant_id INTO v_new FROM users WHERE id = NEW.user_id; END IF;
  ELSIF TG_TABLE_NAME = 'roles' THEN
    -- a system role (tenant_id NULL) is shared by every tenant
    IF (TG_OP <> 'INSERT' AND OLD.tenant_id IS NULL) OR (TG_OP <> 'DELETE' AND NEW.tenant_id IS NULL) THEN
      PERFORM fn_notify__perm_bump(NULL);
      RETURN NULL;
    END IF;
    IF TG_OP <> 'INSERT' THEN v_old := OLD.tenant_id; END IF;
    IF TG_OP <> 'DELETE' THEN v_new := NEW.tenant_id; END IF;
  ELSE                                       -- tenant_role_permissions
    IF TG_OP <> 'INSERT' THEN v_old := OLD.tenant_id; END IF;
    IF TG_OP <> 'DELETE' THEN v_new := NEW.tenant_id; END IF;
  END IF;
  -- a row whose user is already gone (cascade) is covered by the users trigger of the same statement
  IF v_old IS NOT NULL THEN PERFORM fn_notify__perm_bump(v_old); END IF;
  IF v_new IS NOT NULL AND v_new IS DISTINCT FROM v_old THEN PERFORM fn_notify__perm_bump(v_new); END IF;
  RETURN NULL;
END $$;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['user_roles','roles','role_permissions','permissions','tenant_role_permissions',
                           'user_permissions_override'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_notify_perm_rev ON %I', t);
    EXECUTE format('CREATE TRIGGER trg_notify_perm_rev AFTER INSERT OR UPDATE OR DELETE ON %I
                    FOR EACH ROW EXECUTE FUNCTION fn_notify__perm_bump_trg()', t);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_notify_perm_rev_truncate ON %I', t);
    EXECUTE format('CREATE TRIGGER trg_notify_perm_rev_truncate AFTER TRUNCATE ON %I
                    FOR EACH STATEMENT EXECUTE FUNCTION fn_notify__perm_bump_trg()', t);
  END LOOP;
END $$;
-- users: only the columns the permission engine / member check read (no bump on login timestamps etc.)
DROP TRIGGER IF EXISTS trg_notify_perm_rev ON users;
CREATE TRIGGER trg_notify_perm_rev AFTER INSERT OR DELETE OR UPDATE OF tenant_id, role, is_active, deleted_at, branch_id
  ON users FOR EACH ROW EXECUTE FUNCTION fn_notify__perm_bump_trg();
DROP TRIGGER IF EXISTS trg_notify_perm_rev_truncate ON users;
CREATE TRIGGER trg_notify_perm_rev_truncate AFTER TRUNCATE ON users
  FOR EACH STATEMENT EXECUTE FUNCTION fn_notify__perm_bump_trg();

-- revision token read BEFORE the permission engine runs: '<global>:<tenant>'
CREATE OR REPLACE FUNCTION fn_notify_perm_revision(p_tenant UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT (SELECT rev FROM notification_permission_revision WHERE scope_id = '00000000-0000-0000-0000-000000000000')
         || ':' || coalesce((SELECT rev FROM notification_permission_revision WHERE scope_id = p_tenant), 0);
$$;

-- ---------------------------------------------------------------------------
-- 2. lease-based batch claim
-- ---------------------------------------------------------------------------
ALTER TABLE notification_dispatches ADD COLUMN IF NOT EXISTS claim_token UUID;
ALTER TABLE notification_dispatches ADD COLUMN IF NOT EXISTS lease_until TIMESTAMPTZ;
ALTER TABLE notification_dispatches ADD COLUMN IF NOT EXISTS claimed_by TEXT;
CREATE INDEX IF NOT EXISTS idx_notification_dispatch_due_tenant
  ON notification_dispatches (channel, tenant_id, next_attempt_at) WHERE status IN ('pending','retry');
CREATE INDEX IF NOT EXISTS idx_notification_dispatch_lease
  ON notification_dispatches (tenant_id, lease_until) WHERE status = 'sending' AND claim_token IS NOT NULL;

-- Fairness, in the database:
--  * tenants are visited oldest-due first (not by size); at most p_max_tenants tenants per call
--  * at most p_per_tenant rows per tenant per call
--  * a tenant that already has a LIVE batch (any worker, any server) gets none: pg_try_advisory_xact_lock
--    serialises concurrent claimers per tenant, and the live-lease check runs as its own statement (fresh
--    snapshot) AFTER the lock, so a batch committed by another claimer is always seen.
-- Rows invalid at claim time (valid_until / WhatsApp-style validity) become 'expired', exactly like begin().
CREATE OR REPLACE FUNCTION fn_notify_batch_claim(p_worker TEXT, p_channel TEXT, p_lease_seconds INT,
  p_per_tenant INT, p_max_tenants INT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_tok UUID := gen_random_uuid(); t RECORD; v_rows JSONB := '[]'::jsonb; v_part JSONB; v_n INT;
        v_tenants INT := 0; v_expired INT := 0; v_busy INT := 0; v_x INT;
BEGIN
  IF p_channel <> 'in_app' THEN RAISE EXCEPTION 'NOTIFY_VALIDATION: only in_app is batched'; END IF;
  IF p_lease_seconds < 1 OR p_per_tenant < 1 OR p_max_tenants < 1 THEN RAISE EXCEPTION 'NOTIFY_VALIDATION: limits'; END IF;
  FOR t IN SELECT d.tenant_id, min(d.next_attempt_at) AS oldest FROM notification_dispatches d
            WHERE d.status IN ('pending','retry') AND d.channel = p_channel AND d.next_attempt_at <= now()
            GROUP BY d.tenant_id ORDER BY oldest, d.tenant_id LOOP
    EXIT WHEN v_tenants >= p_max_tenants;
    IF NOT pg_try_advisory_xact_lock(hashtext('notify_batch_claim'), hashtext(t.tenant_id::text)) THEN
      v_busy := v_busy + 1; CONTINUE;
    END IF;
    IF EXISTS (SELECT 1 FROM notification_dispatches WHERE tenant_id = t.tenant_id AND status = 'sending'
                  AND claim_token IS NOT NULL AND lease_until > now()) THEN
      v_busy := v_busy + 1; CONTINUE;
    END IF;
    WITH c AS (
      SELECT id, (valid_until IS NOT NULL AND valid_until < now())
                 OR NOT fn_wa__validity_ok(tenant_id, payload->'validity') AS stale
        FROM notification_dispatches
       WHERE tenant_id = t.tenant_id AND channel = p_channel AND status IN ('pending','retry')
         AND next_attempt_at <= now()
       ORDER BY next_attempt_at, id LIMIT p_per_tenant FOR UPDATE SKIP LOCKED),
    u AS (
      UPDATE notification_dispatches d SET
             status = CASE WHEN c.stale THEN 'expired' ELSE 'sending' END,
             attempts = d.attempts + CASE WHEN c.stale THEN 0 ELSE 1 END,
             started_at = CASE WHEN c.stale THEN d.started_at ELSE now() END,
             finished_at = CASE WHEN c.stale THEN now() ELSE d.finished_at END,
             claim_token = CASE WHEN c.stale THEN NULL ELSE v_tok END,
             lease_until = CASE WHEN c.stale THEN NULL ELSE now() + make_interval(secs => p_lease_seconds) END,
             claimed_by = CASE WHEN c.stale THEN d.claimed_by ELSE p_worker END,
             updated_at = now()
        FROM c WHERE d.id = c.id
      RETURNING d.*)
    SELECT coalesce(jsonb_agg(to_jsonb(u) - 'claimed_by') FILTER (WHERE u.status = 'sending'), '[]'::jsonb),
           count(*) FILTER (WHERE u.status = 'sending'), count(*) FILTER (WHERE u.status = 'expired')
      INTO v_part, v_n, v_x FROM u;
    v_expired := v_expired + v_x;
    IF v_n > 0 THEN
      v_rows := v_rows || v_part;
      v_tenants := v_tenants + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('token', v_tok, 'rows', v_rows, 'tenants', v_tenants, 'expired', v_expired,
                            'busy_tenants', v_busy);
END $$;

-- extend the lease of rows this token still owns (never revives a lost row)
CREATE OR REPLACE FUNCTION fn_notify_batch_renew(p_token UUID, p_lease_seconds INT)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_n INT;
BEGIN
  UPDATE notification_dispatches SET lease_until = now() + make_interval(secs => p_lease_seconds), updated_at = now()
   WHERE claim_token = p_token AND status = 'sending' AND lease_until > now();
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

-- give rows back (permission engine unavailable / revision kept changing): retry with the normal backoff,
-- NO grant. Only rows this token still owns.
CREATE OR REPLACE FUNCTION fn_notify_batch_release(p_token UUID, p_ids UUID[], p_error TEXT)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_n INT;
BEGIN
  UPDATE notification_dispatches SET
         status = CASE WHEN attempts >= max_attempts THEN 'failed' ELSE 'retry' END,
         last_error = p_error,
         next_attempt_at = now() + make_interval(secs => least(3600, 5 * power(2, attempts)::int)),
         finished_at = CASE WHEN attempts >= max_attempts THEN now() ELSE NULL END,
         claim_token = NULL, lease_until = NULL, updated_at = now()
   WHERE id = ANY(p_ids) AND claim_token = p_token AND status = 'sending' AND lease_until > now();
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

-- ---------------------------------------------------------------------------
-- 3. batched in-app delivery (one transaction per chunk, no external call inside)
-- p_items: [{id, user_id, allowed, reason, title, body, data}] — allowed/reason come from PermissionsService.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_notify_batch_inapp_deliver(p_token UUID, p_tenant UUID, p_revision TEXT, p_items JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_cur TEXT; v_ids UUID[]; v_owned UUID[]; v_sent INT := 0; v_skipped INT := 0;
BEGIN
  -- the revision rows are held FOR SHARE until this transaction ends: a permission change committed before
  -- this point is visible here (READ COMMITTED re-reads the locked row), one that starts later waits for us.
  INSERT INTO notification_permission_revision (scope_id) VALUES (p_tenant) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM notification_permission_revision
    WHERE scope_id IN (p_tenant, '00000000-0000-0000-0000-000000000000') ORDER BY scope_id FOR SHARE;
  v_cur := fn_notify_perm_revision(p_tenant);
  IF v_cur IS DISTINCT FROM p_revision THEN
    RETURN jsonb_build_object('status', 'revision_changed', 'revision', v_cur);
  END IF;

  SELECT array_agg((x->>'id')::uuid) INTO v_ids FROM jsonb_array_elements(p_items) x;
  -- fencing: only rows still owned by this token with a live lease; the row locks keep the reaper out until
  -- this transaction ends, so ownership verified here holds through the commit.
  SELECT coalesce(array_agg(id), '{}') INTO v_owned FROM (
    SELECT id FROM notification_dispatches
     WHERE id = ANY(v_ids) AND tenant_id = p_tenant AND channel = 'in_app' AND claim_token = p_token
       AND status = 'sending' AND lease_until > now()
     ORDER BY id FOR UPDATE) o;

  CREATE TEMP TABLE IF NOT EXISTS _nb_items (id UUID, user_id UUID, allowed BOOLEAN, reason TEXT, title TEXT,
    body TEXT, data JSONB, verdict TEXT) ON COMMIT DROP;
  TRUNCATE _nb_items;
  INSERT INTO _nb_items
  SELECT i.id, i.user_id, i.allowed, i.reason, i.title, i.body, i.data,
         CASE
           WHEN d.recipient_key IS DISTINCT FROM 'user:' || i.user_id OR d.audience <> 'staff' THEN 'in_app_is_staff_only'
           -- membership re-checked HERE, in the same transaction as the insert (same order as the single path)
           WHEN u.id IS NULL OR NOT u.is_active OR u.deleted_at IS NOT NULL OR u.role = 'none' THEN 'not_an_active_member'
           WHEN NOT (u.branch_id IS NULL OR d.branch_id IS NULL OR u.branch_id = d.branch_id) THEN 'outside_branch_scope'
           WHEN NOT coalesce(i.allowed, false) THEN coalesce(nullif(i.reason, ''), 'no_permission')
           -- the row to insert must be exactly this dispatch's (no forged key / tenant)
           WHEN i.data->>'dispatch_key' IS DISTINCT FROM d.dispatch_key
             OR i.data->>'tenantId' IS DISTINCT FROM p_tenant::text THEN 'payload_mismatch'
           ELSE 'send'
         END
    FROM jsonb_to_recordset(p_items) AS i(id UUID, user_id UUID, allowed BOOLEAN, reason TEXT, title TEXT, body TEXT,
                                          data JSONB)
    JOIN notification_dispatches d ON d.id = i.id AND d.id = ANY(v_owned)
    LEFT JOIN users u ON u.id = i.user_id AND u.tenant_id = p_tenant;

  INSERT INTO notifications (user_id, tenant_id, type, title, body, data, channel)
  SELECT n.user_id, p_tenant, coalesce(n.data->>'type', 'general'), n.title, n.body, n.data, 'in_app'
    FROM _nb_items n WHERE n.verdict = 'send'
  ON CONFLICT (tenant_id, (data->>'dispatch_key')) WHERE data ? 'dispatch_key' DO NOTHING;

  WITH f AS (
    UPDATE notification_dispatches d SET
           status = CASE WHEN n.verdict = 'send' THEN 'sent' ELSE 'skipped' END,
           last_error = CASE WHEN n.verdict = 'send' THEN NULL ELSE n.verdict END,
           finished_at = now(), claim_token = NULL, lease_until = NULL, updated_at = now()
      FROM _nb_items n WHERE d.id = n.id
    RETURNING d.status)
  SELECT count(*) FILTER (WHERE status = 'sent'), count(*) FILTER (WHERE status = 'skipped')
    INTO v_sent, v_skipped FROM f;

  RETURN jsonb_build_object('status', 'ok', 'sent', v_sent, 'skipped', v_skipped,
    'lost', to_jsonb(ARRAY(SELECT unnest(v_ids) EXCEPT SELECT unnest(v_owned))));
END $$;

-- dispatch ids of a fan-out that the batch path does NOT handle (run inline on the single path)
CREATE OR REPLACE FUNCTION fn_notify_batch_unbatched(p_ids UUID[])
RETURNS UUID[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(array_agg(id ORDER BY id), '{}') FROM notification_dispatches WHERE id = ANY(p_ids) AND channel <> 'in_app';
$$;

-- due dispatches of the single path while the batch path is ON (every channel except in_app)
CREATE OR REPLACE FUNCTION fn_notify_batch_due_unbatched(p_limit INT DEFAULT 500)
RETURNS UUID[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(array_agg(id), '{}') FROM (
    SELECT id FROM notification_dispatches WHERE status IN ('pending','retry') AND next_attempt_at <= now()
       AND channel <> 'in_app' ORDER BY next_attempt_at LIMIT p_limit) q;
$$;

-- ---------------------------------------------------------------------------
-- 4. tick: same signature as 354. Unclaimed rows: exactly as before. Claimed rows: reaped by lease.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_notify_tick(p_now TIMESTAMPTZ DEFAULT now(), p_stuck_seconds INT DEFAULT 120,
  p_limit INT DEFAULT 500)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE n_unknown INT := 0; n_retry INT := 0; n_lease INT := 0; due UUID[];
BEGIN
  UPDATE notification_push_deliveries SET status = 'unknown', finished_at = p_now, error = 'worker_lost'
   WHERE status = 'sending' AND started_at < p_now - make_interval(secs => p_stuck_seconds);
  WITH u AS (
    UPDATE notification_dispatches SET status = 'unknown', last_error = 'worker_lost', finished_at = p_now, updated_at = p_now
     WHERE status = 'sending' AND channel = 'web_push' AND claim_token IS NULL
       AND started_at < p_now - make_interval(secs => p_stuck_seconds)
    RETURNING 1) SELECT count(*) INTO n_unknown FROM u;
  WITH r AS (
    UPDATE notification_dispatches SET status = 'retry', last_error = 'worker_lost', next_attempt_at = p_now, updated_at = p_now
     WHERE status = 'sending' AND channel <> 'web_push' AND claim_token IS NULL
       AND started_at < p_now - make_interval(secs => p_stuck_seconds)
    RETURNING 1) SELECT count(*) INTO n_retry FROM r;
  -- batch rows whose lease ran out (worker died / stalled): in_app is idempotent (unique dispatch_key) => retry.
  -- SKIP LOCKED: a row being delivered right now keeps its lock and is left to its owner.
  WITH l AS (
    UPDATE notification_dispatches d SET status = 'retry', last_error = 'lease_expired', next_attempt_at = p_now,
           claim_token = NULL, lease_until = NULL, updated_at = p_now
      FROM (SELECT id FROM notification_dispatches WHERE status = 'sending' AND claim_token IS NOT NULL
              AND lease_until < p_now FOR UPDATE SKIP LOCKED) x
     WHERE d.id = x.id
    RETURNING 1) SELECT count(*) INTO n_lease FROM l;
  SELECT coalesce(array_agg(id), '{}') INTO due FROM (
    SELECT id FROM notification_dispatches WHERE status IN ('pending','retry') AND next_attempt_at <= p_now
     ORDER BY next_attempt_at LIMIT p_limit) q;
  RETURN jsonb_build_object('unknown', n_unknown, 'retry', n_retry + n_lease, 'lease_expired', n_lease,
                            'due', to_jsonb(due));
END $$;

-- ---------------------------------------------------------------------------
-- grants: same model as 354/355 (tables SELECT-only for service_role; internal helpers callable by nobody)
-- ---------------------------------------------------------------------------
DO $$
DECLARE f RECORD;
BEGIN
  ALTER TABLE notification_permission_revision ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON notification_permission_revision FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON notification_permission_revision FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON notification_permission_revision FROM authenticated; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    REVOKE ALL ON notification_permission_revision FROM service_role;
    GRANT SELECT ON notification_permission_revision TO service_role;
  END IF;
  FOR f IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND (p.proname LIKE 'fn\_notify\_batch\_%' OR p.proname LIKE 'fn\_notify\_\_perm\_%'
                  OR p.proname IN ('fn_notify_perm_revision','fn_notify_tick')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f.sig);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', f.sig); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', f.sig); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      IF f.proname LIKE 'fn\_notify\_\_%' THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM service_role', f.sig);
      ELSE
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
      END IF;
    END IF;
  END LOOP;
END $$;

-- ROLLBACK (dev): runtime = NOTIFY_BATCH_DISPATCH_ENABLED=false (claimed rows return to the single path when
-- their lease ends; the unique dispatch_key prevents a second notification). Schema down: DROP the
-- trg_notify_perm_rev* triggers, the fn_notify_batch_* / fn_notify_perm_revision / fn_notify__perm_* functions,
-- notification_permission_revision, the two indexes and the three columns; restore the 354 body of fn_notify_tick.
