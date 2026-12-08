-- Migration: 20240101_021_revoke_anon_table_access.sql
-- Description: Remove table privileges from the anonymous role.
--
-- Supabase grants `anon`, `authenticated` and `service_role` privileges on new tables in
-- the public schema by default. RLS already returns zero rows for anonymous callers
-- (no policy targets `anon`), but a missing policy on a future table would then expose
-- it. Revoking the privileges makes a misconfiguration fail closed: anonymous requests
-- get "permission denied" instead of an empty result.
--
-- The public status page keeps working because it is served by the SECURITY DEFINER
-- function get_public_status_page(), which anon is still allowed to EXECUTE.

BEGIN;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;

-- Anonymous access is now limited to the public status page RPC and schema usage.
GRANT USAGE ON SCHEMA public TO anon;
GRANT EXECUTE ON FUNCTION public.get_public_status_page(TEXT) TO anon;

-- The worker's secrets table must never be readable by signed-in clients either; the
-- RLS policies are empty, this keeps the privilege layer consistent with that.
REVOKE ALL ON public.monitor_secrets FROM authenticated;
REVOKE ALL ON public.workspace_purge_queue FROM authenticated;

COMMIT;
