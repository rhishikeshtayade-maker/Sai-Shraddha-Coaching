-- ============================================================================
-- Forward-only Table Privilege & Default Grants Hardening Migration
-- (Prepared — Do Not Auto-Execute)
--
-- Scope:
--   1. Revoke TRUNCATE, TRIGGER, REFERENCES, MAINTAIN from PUBLIC, anon,
--      authenticated on all existing tables in schema `public` (PG 17+).
--   2. Preserve existing SELECT, INSERT, UPDATE, and intentional DELETE grants
--      for `authenticated` (all 11 DELETE-enabled tables are RLS-protected).
--   3. Revoke excessive default table privileges for `postgres` in schema
--      `public` so future tables created by `postgres` do not inherit
--      TRUNCATE, TRIGGER, REFERENCES, MAINTAIN, or unapproved access.
--   4. Note (Unresolved Platform Risk): `supabase_admin` has public-schema
--      default ACLs for `anon`/`authenticated` that `postgres` cannot alter
--      (not a member). Future objects created by `supabase_admin` are NOT
--      protected by this migration and require Supabase Support escalation.
-- ============================================================================

-- 1. Revoke TRUNCATE, TRIGGER, REFERENCES (and MAINTAIN on PG 17+) on all existing public tables
DO $$
DECLARE
  v_table RECORD;
  v_privs TEXT;
BEGIN
  IF current_setting('server_version_num')::int >= 170000 THEN
    v_privs := 'TRUNCATE, TRIGGER, REFERENCES, MAINTAIN';
  ELSE
    v_privs := 'TRUNCATE, TRIGGER, REFERENCES';
  END IF;

  FOR v_table IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  LOOP
    EXECUTE format(
      'REVOKE %s ON TABLE public.%I FROM PUBLIC, anon, authenticated;',
      v_privs,
      v_table.tablename
    );
  END LOOP;
END $$;

-- 2. Harden default table privileges for `postgres` in schema `public`
--    Future migrations must explicitly grant required SELECT/INSERT/UPDATE/DELETE.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;

-- 3. Harden default table privileges for `supabase_admin` in schema `public`
--    Executed only when current_user is a member of `supabase_admin`; otherwise
--    logs a notice so managed-Supabase executions as `postgres` do not fail.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_admin')
     AND pg_has_role(current_user, 'supabase_admin', 'MEMBER') THEN
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated';
  ELSE
    RAISE NOTICE 'Skipping ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin: current_user (%) is not a member of supabase_admin.', current_user;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Insufficient privilege to alter default privileges for supabase_admin as %.', current_user;
END $$;
