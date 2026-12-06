-- 360_auth_refresh_rotation.sql  (AUTH-1)
--
-- Atomic Refresh Token rotation + bounded recovery of a lost refresh response.
--
-- PENDING: lives in migrations_pending/ and is NOT applied by `npm run migrate` / start:prod.
-- Verified locally on an isolated embedded Postgres + PostgREST only.
--
-- Additive and idempotent:
--   * nothing existing is dropped or rewritten, existing rows keep working
--     (all new columns are nullable / defaulted);
--   * the function is new (no previous overload exists), so there is no PostgREST overload risk;
--   * applying it twice is harmless.
--
-- What the function guarantees (one transaction):
--   1. exactly one successful rotation per refresh token (row lock, no forked tokens);
--   2. the old token is consumed AND the new one is stored, or neither (any error rolls back);
--   3. session / user / tenant validity is checked under row locks in the same transaction, so a
--      concurrent logout / revoke / disable can never be raced into a live token on a dead session;
--   4. refresh_request_id based recovery: a retry of the SAME rotation (same old token + same request id,
--      within p_recovery_window_seconds counted from the ORIGINAL rotation, never extended) gets a fresh
--      successor; the lost successor is superseded so only one live token ever exists per session lineage.
--
-- Time: now() is the transaction START and would hide time spent waiting for locks, so expiry and the
-- recovery window are evaluated with clock_timestamp() AFTER every lock is held.
--
-- Lock order (always): device_sessions -> refresh_tokens (presented, then successor) -> users -> tenants.
-- The function never waits for a lock while holding a later one in another order, and application code
-- touches these tables only through single statements, so no cycle is possible (see the integration spec).
--
-- Secrets: only SHA-256 hashes of tokens / request ids are ever passed in or stored.

BEGIN;

-- Fail fast instead of queueing behind (and in front of) live logins/refreshes if the table is busy:
-- the migration can simply be re-run in a quieter moment. Everything below is metadata-only.
SET LOCAL lock_timeout = '3s';

ALTER TABLE refresh_tokens
  ADD COLUMN IF NOT EXISTS used_at            timestamptz,
  ADD COLUMN IF NOT EXISTS rotated_request_hash text,
  ADD COLUMN IF NOT EXISTS successor_token_id uuid,
  ADD COLUMN IF NOT EXISTS recovery_count     integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS superseded_at      timestamptz;

-- No foreign key on successor_token_id on purpose: validating it would lock the whole table against
-- writes, and without an index every token delete (user/tenant cascade) would scan the table. The
-- function checks the successor's user and session itself. This DROP only matters for a database that
-- applied the earlier draft of this file (local/test only; it was never applied anywhere else).
ALTER TABLE refresh_tokens DROP CONSTRAINT IF EXISTS refresh_tokens_successor_fkey;

CREATE OR REPLACE FUNCTION fn_rotate_refresh_token(
  p_token_hash               text,
  p_new_token_hash           text,
  p_new_expires_at           timestamptz,
  p_request_hash             text    DEFAULT NULL,
  p_recovery_window_seconds  integer DEFAULT 120,
  p_max_recoveries           integer DEFAULT 5
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_peek      refresh_tokens%ROWTYPE;
  v_tok       refresh_tokens%ROWTYPE;
  v_succ      refresh_tokens%ROWTYPE;
  v_sess      device_sessions%ROWTYPE;
  v_user      users%ROWTYPE;
  v_ten_inactive boolean := false;
  v_new_id    uuid;
  v_now       timestamptz;
  v_ids       jsonb;
BEGIN
  IF p_token_hash IS NULL OR p_new_token_hash IS NULL OR p_new_expires_at IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  -- 1) find the token WITHOUT locking, only to learn which session to lock first.
  SELECT * INTO v_peek FROM refresh_tokens WHERE token_hash = p_token_hash;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  -- 2) lock order step 1: the session.
  SELECT * INTO v_sess FROM device_sessions WHERE id = v_peek.session_id FOR UPDATE;
  IF NOT FOUND OR v_sess.user_id <> v_peek.user_id THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  v_ids := jsonb_build_object(
    'user_id', v_peek.user_id, 'session_id', v_sess.id,
    'tenant_id', v_sess.tenant_id, 'token_id', v_peek.id);

  IF v_sess.is_revoked THEN
    RETURN v_ids || jsonb_build_object('status', 'session_revoked');
  END IF;

  -- 3) lock order step 2: the presented token (re-read under the lock: a concurrent rotation of the
  --    same token has committed by now and is visible here).
  SELECT * INTO v_tok FROM refresh_tokens WHERE id = v_peek.id FOR UPDATE;
  -- explicit: the row must still exist and belong to the locked session and its user
  IF NOT FOUND OR v_tok.session_id <> v_sess.id OR v_tok.user_id <> v_sess.user_id THEN
    RETURN v_ids || jsonb_build_object('status', 'invalid');
  END IF;

  IF v_tok.superseded_at IS NOT NULL THEN
    -- a successor that was replaced by a recovery; dead, but NOT evidence of theft (the client may have
    -- received the responses out of order). Never revokes the session.
    RETURN v_ids || jsonb_build_object('status', 'superseded');
  END IF;

  -- 4) user + tenant, shared locks, same transaction.
  SELECT * INTO v_user FROM users WHERE id = v_tok.user_id FOR SHARE;
  IF NOT FOUND OR v_user.deleted_at IS NOT NULL OR v_user.is_active IS NOT TRUE THEN
    RETURN v_ids || jsonb_build_object('status', 'user_inactive');
  END IF;
  IF v_user.tenant_id IS DISTINCT FROM v_sess.tenant_id THEN
    RETURN v_ids || jsonb_build_object('status', 'invalid');
  END IF;
  IF v_user.tenant_id IS NOT NULL THEN
    SELECT (t.deleted_at IS NOT NULL OR t.status NOT IN ('active', 'trial'))
      INTO v_ten_inactive
      FROM tenants t WHERE t.id = v_user.tenant_id FOR SHARE;
    IF NOT FOUND OR v_ten_inactive THEN
      RETURN v_ids || jsonb_build_object('status', 'tenant_inactive');
    END IF;
  END IF;

  -- every lock is held now: take the decision time here, not at transaction start
  v_now := clock_timestamp();

  IF v_tok.expires_at < v_now THEN
    RETURN v_ids || jsonb_build_object('status', 'expired');
  END IF;

  IF v_tok.is_used THEN
    -- Already consumed. Either a legitimate retry of a rotation whose response was lost (needs the SAME
    -- request id, inside a window anchored at the original rotation, and an unused successor), or reuse.
    IF p_request_hash IS NOT NULL
       AND v_tok.rotated_request_hash IS NOT NULL
       AND v_tok.rotated_request_hash = p_request_hash
       AND v_tok.used_at IS NOT NULL
       AND v_now <= v_tok.used_at + make_interval(secs => p_recovery_window_seconds)
       AND v_tok.successor_token_id IS NOT NULL
       AND v_tok.recovery_count < p_max_recoveries THEN

      SELECT * INTO v_succ FROM refresh_tokens WHERE id = v_tok.successor_token_id FOR UPDATE;
      -- the successor must be the same user's and session's, still unused and not superseded;
      -- anything else is not a recoverable retry and falls through to the reuse handling (fail closed)
      IF FOUND
         AND v_succ.session_id = v_tok.session_id AND v_succ.user_id = v_tok.user_id
         AND NOT v_succ.is_used AND v_succ.superseded_at IS NULL THEN
        UPDATE refresh_tokens
           SET is_used = true, used_at = v_now, superseded_at = v_now
         WHERE id = v_succ.id;

        INSERT INTO refresh_tokens (user_id, session_id, token_hash, expires_at, is_used)
        VALUES (v_tok.user_id, v_tok.session_id, p_new_token_hash, p_new_expires_at, false)
        RETURNING id INTO v_new_id;

        UPDATE refresh_tokens
           SET successor_token_id = v_new_id, recovery_count = recovery_count + 1
         WHERE id = v_tok.id;

        UPDATE device_sessions SET last_active_at = v_now WHERE id = v_sess.id;

        RETURN v_ids || jsonb_build_object(
          'status', 'recovered', 'new_token_id', v_new_id,
          'recovery_count', v_tok.recovery_count + 1,
          'user', jsonb_build_object('id', v_user.id, 'email', v_user.email, 'role', v_user.role,
                                     'tenant_id', v_user.tenant_id, 'branch_id', v_user.branch_id));
      END IF;
    END IF;

    -- Not a recoverable retry: reuse of a consumed token. The session is revoked (the revoked flag on
    -- the session is the authority; the session row is already locked by us).
    UPDATE device_sessions SET is_revoked = true WHERE id = v_sess.id;
    RETURN v_ids || jsonb_build_object('status', 'reuse');
  END IF;

  -- 5) normal rotation: consume the old token and store the new one in this same transaction.
  INSERT INTO refresh_tokens (user_id, session_id, token_hash, expires_at, is_used)
  VALUES (v_tok.user_id, v_tok.session_id, p_new_token_hash, p_new_expires_at, false)
  RETURNING id INTO v_new_id;

  UPDATE refresh_tokens
     SET is_used = true, used_at = v_now,
         rotated_request_hash = p_request_hash, successor_token_id = v_new_id
   WHERE id = v_tok.id AND is_used = false;
  IF NOT FOUND THEN
    -- cannot happen (row lock held); fail loudly so the whole transaction rolls back
    RAISE EXCEPTION 'refresh rotation lost its row lock' USING ERRCODE = 'XX001';
  END IF;

  UPDATE device_sessions SET last_active_at = v_now WHERE id = v_sess.id;

  RETURN v_ids || jsonb_build_object(
    'status', 'rotated', 'new_token_id', v_new_id,
    'user', jsonb_build_object('id', v_user.id, 'email', v_user.email, 'role', v_user.role,
                               'tenant_id', v_user.tenant_id, 'branch_id', v_user.branch_id));
END;
$$;

-- Backend-only: no anon / authenticated / PUBLIC execution. SECURITY INVOKER (default) on purpose:
-- it runs with the caller's rights, and service_role already bypasses RLS.
REVOKE ALL ON FUNCTION fn_rotate_refresh_token(text, text, timestamptz, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION fn_rotate_refresh_token(text, text, timestamptz, text, integer, integer) FROM anon;
REVOKE ALL ON FUNCTION fn_rotate_refresh_token(text, text, timestamptz, text, integer, integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION fn_rotate_refresh_token(text, text, timestamptz, text, integer, integer) TO service_role;

COMMIT;

-- ROLLBACK (manual, data-safe; the code keeps working only if the previous API build is redeployed first):
--   DROP FUNCTION IF EXISTS fn_rotate_refresh_token(text, text, timestamptz, text, integer, integer);
--   ALTER TABLE refresh_tokens DROP COLUMN IF EXISTS used_at, DROP COLUMN IF EXISTS rotated_request_hash,
--     DROP COLUMN IF EXISTS successor_token_id, DROP COLUMN IF EXISTS recovery_count,
--     DROP COLUMN IF EXISTS superseded_at;
