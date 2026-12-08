-- Migration: 20240101_023_alert_delivery_hardening.sql
-- Description: Make alert delivery safe to retry and impossible to send twice.
--
-- Problem this fixes:
--   * The worker selected every unprocessed alert_queue row. Two overlapping cron
--     invocations (the schedule runs every 30 seconds) could both select the same row
--     and deliver the same email twice.
--   * Nothing enforced one alert per incident transition at the database level.
--
-- The worker now calls claim_pending_alerts(): rows are leased with FOR UPDATE SKIP
-- LOCKED and marked with claimed_at, so a concurrent run receives different rows. A
-- crashed run's claim expires after 5 minutes and the alert becomes eligible again.
-- failed deliveries release the claim immediately so the next run retries (up to the
-- existing 3-attempt limit).

BEGIN;

-- Claim marker. NULL means "not currently being delivered".
ALTER TABLE public.alert_queue
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;

-- At most one down alert and one recovery alert per incident, even if the lifecycle
-- function is called repeatedly for the same outage.
CREATE UNIQUE INDEX IF NOT EXISTS idx_alert_queue_incident_event
  ON public.alert_queue(incident_id, event)
  WHERE incident_id IS NOT NULL;

-- ============================================================
-- claim_pending_alerts: lease unprocessed alerts to one worker run.
-- ============================================================
CREATE OR REPLACE FUNCTION public.claim_pending_alerts(p_limit INTEGER DEFAULT 20)
RETURNS SETOF public.alert_queue
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT q.id
    FROM public.alert_queue q
    WHERE q.processed_at IS NULL
      AND (q.claimed_at IS NULL OR q.claimed_at < NOW() - INTERVAL '5 minutes')
    ORDER BY q.created_at ASC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50)
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.alert_queue q
  SET claimed_at = NOW()
  FROM due
  WHERE q.id = due.id
  RETURNING q.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_pending_alerts(INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_pending_alerts(INTEGER) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pending_alerts(INTEGER) TO service_role;

COMMENT ON FUNCTION public.claim_pending_alerts(INTEGER) IS
  'Atomically leases pending alerts to a single worker run. Claims expire after 5 minutes so a crashed run does not drop alerts.';

-- ============================================================
-- record_alert_result: release the claim so retries are immediate.
-- (Same signature and semantics as migration 018; only claimed_at is reset.)
-- ============================================================
CREATE OR REPLACE FUNCTION public.record_alert_result(
  p_alert_id UUID,
  p_channel TEXT,
  p_destination TEXT,
  p_status TEXT,
  p_error TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_alert public.alert_queue;
BEGIN
  SELECT * INTO v_alert FROM public.alert_queue WHERE id = p_alert_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  INSERT INTO public.alert_history (organization_id, monitor_id, channel, event, destination, status, error)
  VALUES (
    v_alert.organization_id,
    v_alert.monitor_id,
    left(COALESCE(p_channel, 'unknown'), 32),
    v_alert.event,
    left(COALESCE(p_destination, ''), 200),
    left(COALESCE(p_status, 'failed'), 32),
    left(COALESCE(p_error, ''), 500)
  );

  IF p_status = 'failed' AND v_alert.attempts < 3 THEN
    UPDATE public.alert_queue
    SET attempts = attempts + 1,
        last_error = left(COALESCE(p_error, ''), 500),
        claimed_at = NULL
    WHERE id = p_alert_id;
  ELSE
    UPDATE public.alert_queue
    SET processed_at = NOW(),
        attempts = attempts + 1,
        last_error = left(COALESCE(p_error, ''), 500),
        claimed_at = NULL
    WHERE id = p_alert_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.record_alert_result(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_alert_result(UUID, TEXT, TEXT, TEXT, TEXT) TO service_role;

COMMIT;
