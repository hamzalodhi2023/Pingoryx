-- Migration: 20240101_024_worker_rpc_privilege_hardening.sql
-- Description: Close the client-role EXECUTE grants on worker-only RPCs.
--
-- Problem this fixes (verified on the live project):
--   Supabase's default privileges grant EXECUTE on new functions in `public` to
--   `anon` and `authenticated`. Migrations 018 and 023 only did
--   `REVOKE ... FROM PUBLIC` before granting `service_role`, which leaves the
--   explicit `authenticated` grant in place. `REVOKE FROM PUBLIC` does not remove a
--   grant made to a named role.
--
--   As a result any signed-in user (a free signup is enough) could call, over
--   PostgREST, SECURITY DEFINER functions that have no authorization check:
--     * manage_incident_lifecycle  -> write incidents into any workspace and queue
--                                     alert emails for it (tenant isolation bypass)
--     * update_monitor_check_result-> forge check history / uptime for any monitor
--     * record_alert_result        -> mark another tenant's alert processed
--                                     (notification suppression) and write history
--     * prune_monitor_history      -> delete check history across every tenant
--     * claim_due_monitors / claim_pending_alerts -> steal the worker's leases
--
-- Fix: revoke EXECUTE from PUBLIC, anon and authenticated on the worker RPCs (they
-- already only grant service_role), and stop the implicit default EXECUTE grant so a
-- future worker function cannot be exposed the same way. Client-facing RPCs keep their
-- explicit GRANTs in migrations 017/019/020/023; the assertion block below fails the
-- migration if a worker RPC is still reachable by a client role.

BEGIN;

-- ============================================================
-- 1. Worker-only RPCs: service_role is the only caller
-- ============================================================
REVOKE ALL ON FUNCTION public.claim_due_monitors(INTEGER, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_pending_alerts(INTEGER)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_monitor_check_result(
  UUID, TIMESTAMPTZ, BOOLEAN, INTEGER, INTEGER, TEXT, TEXT, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.manage_incident_lifecycle(
  UUID, UUID, BOOLEAN, INTEGER, INTEGER, TEXT, INTEGER)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_alert_result(UUID, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prune_monitor_history(INTEGER)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.claim_due_monitors(INTEGER, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_pending_alerts(INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_monitor_check_result(
  UUID, TIMESTAMPTZ, BOOLEAN, INTEGER, INTEGER, TEXT, TEXT, BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION public.manage_incident_lifecycle(
  UUID, UUID, BOOLEAN, INTEGER, INTEGER, TEXT, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_alert_result(UUID, TEXT, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.prune_monitor_history(INTEGER) TO service_role;

-- ============================================================
-- 2. Stop the implicit grant for future functions (fail closed)
--    Any new client-facing RPC must GRANT EXECUTE explicitly, as the existing
--    workspace/analytics/status-page functions already do.
-- ============================================================
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM authenticated;

-- ============================================================
-- 3. Assertions: the migration fails instead of silently leaving a hole
-- ============================================================
DO $$
DECLARE
  v_sig TEXT;
  v_oid OID;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.claim_due_monitors(integer, timestamptz)',
    'public.claim_pending_alerts(integer)',
    'public.update_monitor_check_result(uuid, timestamptz, boolean, integer, integer, text, text, boolean)',
    'public.manage_incident_lifecycle(uuid, uuid, boolean, integer, integer, text, integer)',
    'public.record_alert_result(uuid, text, text, text, text)',
    'public.prune_monitor_history(integer)'
  ] LOOP
    v_oid := v_sig::regprocedure;

    IF has_function_privilege('anon', v_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'Worker RPC % is still executable by anon', v_sig;
    END IF;
    IF has_function_privilege('authenticated', v_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'Worker RPC % is still executable by authenticated', v_sig;
    END IF;
    IF NOT has_function_privilege('service_role', v_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'Worker RPC % lost its service_role grant', v_sig;
    END IF;
  END LOOP;
END
$$;

COMMIT;
