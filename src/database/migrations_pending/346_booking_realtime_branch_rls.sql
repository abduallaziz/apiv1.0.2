-- 346_booking_realtime_branch_rls.sql   (PENDING — dev/test only). Design §8 (stage E).
-- Realtime/browser reads of booking data are scoped by tenant AND branch from the token claims.
-- DENY BY DEFAULT: an empty or missing branch_ids grants nothing; tenant-wide access requires
-- all_branches=true, which the API puts in the token only for holders of branches.access_all.
-- Claims are read from app_metadata (Supabase-session token) or top level (app-signed token).
-- service_role (all API reads/writes) bypasses RLS: no API path is affected.

CREATE OR REPLACE FUNCTION fn_rt_booking_scope_ok(p_tenant UUID, p_branch UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  WITH c AS (SELECT COALESCE(auth.jwt() -> 'app_metadata', auth.jwt()) AS j)
  SELECT p_tenant IS NOT NULL
     AND (SELECT j ->> 'tenant_id' FROM c) = p_tenant::text
     AND p_branch IS NOT NULL
     AND (   COALESCE((SELECT (j ->> 'all_branches')::boolean FROM c), false)
          OR EXISTS (SELECT 1 FROM c, jsonb_array_elements_text(
                       CASE WHEN jsonb_typeof(j -> 'branch_ids') = 'array' THEN j -> 'branch_ids' ELSE '[]'::jsonb END) b
                      WHERE b = p_branch::text))
$$;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['booking_resources','booking_sessions','booking_assignments','table_reservations','waitlist_entries']
  LOOP
    EXECUTE format('GRANT SELECT ON %I TO anon, authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS realtime_branch_select ON %I', t);
    EXECUTE format('CREATE POLICY realtime_branch_select ON %I FOR SELECT TO anon, authenticated
                    USING (fn_rt_booking_scope_ok(tenant_id, branch_id))', t);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY['booking_sessions','booking_assignments','table_reservations','waitlist_entries'] LOOP
      IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = t) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %I', t);
      END IF;
    END LOOP;
  END IF;
END $$;

-- review list before stage E: central users (no branch) whose role lacks branches.access_all
-- would see no booking data in realtime under deny-by-default.
CREATE OR REPLACE VIEW v_booking_branchless_users AS
SELECT u.id AS user_id, u.tenant_id, u.role
  FROM users u
 WHERE u.branch_id IS NULL AND u.tenant_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM role_permissions rp
                    WHERE rp.role = u.role AND rp.permission_key = 'branches.access_all' AND rp.is_granted);
REVOKE ALL ON v_booking_branchless_users FROM PUBLIC;

-- ROLLBACK (down): DROP POLICY realtime_branch_select ON each table; REVOKE SELECT ... FROM anon, authenticated
--   on the 5 tables; ALTER PUBLICATION supabase_realtime DROP TABLE ...; DROP VIEW v_booking_branchless_users;
--   DROP FUNCTION fn_rt_booking_scope_ok(UUID, UUID).
