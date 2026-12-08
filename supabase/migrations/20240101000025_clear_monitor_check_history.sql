-- Migration: 20240101_025_clear_monitor_check_history.sql
-- Description: Workspace-authorized, per-monitor check history purge.
--
-- "Clear check history" lets an owner/admin/member of a monitor's workspace remove every
-- recorded check for that one monitor and start a fresh history. It is deliberately
-- narrow:
--   * the caller must be a writer (owner/admin/member) of the monitor's workspace,
--   * the api_monitors row is locked FOR UPDATE first, which serializes the delete with
--     the worker's update_monitor_check_result (it holds the same lock while inserting),
--   * only monitor_check_history rows for that monitor are deleted,
--   * the monitor row, its configuration, next_check, is_active and counters are kept,
--   * last_check is set to NULL so the UI cannot show a timestamp for a deleted check.
--
-- Incidents, alert_queue, alert_history and notification preferences are not touched:
-- they are the audit trail of what happened, not derived check rows.
--
-- The worker keeps running: next_check is unchanged, so claim_due_monitors still picks
-- the monitor up on schedule and the next check starts the new history.

BEGIN;

CREATE OR REPLACE FUNCTION public.clear_monitor_check_history(p_monitor_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_organization_id UUID;
  v_deleted INTEGER;
BEGIN
  -- Serialize with worker result writes before deciding anything.
  SELECT organization_id
    INTO v_organization_id
    FROM public.api_monitors
   WHERE id = p_monitor_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Monitor not found: %', p_monitor_id USING ERRCODE = 'P0002';
  END IF;

  -- Same writer rule as the monitor UPDATE/DELETE RLS policies.
  IF NOT public.is_workspace_writer(v_organization_id) THEN
    RAISE EXCEPTION 'Not authorized to clear this monitor''s check history'
      USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.monitor_check_history
   WHERE monitor_id = p_monitor_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  -- Do not leave a last-check timestamp pointing at a row we just deleted.
  UPDATE public.api_monitors
     SET last_check = NULL
   WHERE id = p_monitor_id;

  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.clear_monitor_check_history(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_monitor_check_history(UUID) TO authenticated;

COMMIT;
