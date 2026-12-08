-- Migration: 20240101_018_monitoring_engine.sql
-- Description: Secure server-side monitoring primitives.
--
-- The worker (supabase/functions/monitor-worker) runs with the service role key and
-- calls only these functions. Clients never write check results or incidents directly.
--
-- Incident lifecycle (implemented in manage_incident_lifecycle):
--   1. a failed check increments consecutive_failures
--   2. the 2nd consecutive failure opens ONE incident for the outage and queues an alert
--      (already-open incidents are reused, so an outage cannot create duplicates)
--   3. the 2nd consecutive success resolves it, stores the recovery time and duration,
--      and queues a recovery alert
--   4. failures after a resolution open a new incident for the new outage

BEGIN;

-- ============================================================
-- Monitor request configuration (headers, body, credentials).
-- Stored separately and never exposed to clients.
-- ============================================================
CREATE OR REPLACE FUNCTION public.set_monitor_secrets(
  p_monitor_id UUID,
  p_headers JSONB DEFAULT '{}'::jsonb,
  p_request_body TEXT DEFAULT NULL,
  p_auth_type TEXT DEFAULT 'none',
  p_auth_config JSONB DEFAULT '{}'::jsonb
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_headers JSONB := COALESCE(p_headers, '{}'::jsonb);
  v_auth TEXT := COALESCE(NULLIF(trim(p_auth_type), ''), 'none');
BEGIN
  IF NOT public.is_monitor_member(p_monitor_id, ARRAY['owner', 'admin', 'member']) THEN
    RAISE EXCEPTION 'Not authorized for this monitor' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(v_headers) <> 'object' OR jsonb_typeof(COALESCE(p_auth_config, '{}'::jsonb)) <> 'object' THEN
    RAISE EXCEPTION 'Headers and auth config must be JSON objects';
  END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(v_headers)) > 25 THEN
    RAISE EXCEPTION 'At most 25 request headers are allowed';
  END IF;
  IF length(v_headers::text) > 16384 THEN
    RAISE EXCEPTION 'Request headers are too large';
  END IF;
  IF p_request_body IS NOT NULL AND length(p_request_body) > 32768 THEN
    RAISE EXCEPTION 'Request body must be 32 KB or smaller';
  END IF;
  IF v_auth NOT IN ('none', 'bearer', 'api_key', 'basic') THEN
    RAISE EXCEPTION 'Unsupported auth type';
  END IF;

  INSERT INTO public.monitor_secrets (monitor_id, headers, request_body, auth_type, auth_config)
  VALUES (p_monitor_id, v_headers, NULLIF(p_request_body, ''), v_auth, COALESCE(p_auth_config, '{}'::jsonb))
  ON CONFLICT (monitor_id) DO UPDATE SET
    headers = excluded.headers,
    request_body = excluded.request_body,
    auth_type = excluded.auth_type,
    auth_config = excluded.auth_config,
    updated_at = NOW();

  RETURN TRUE;
END;
$$;

-- Returns only non-sensitive metadata about the stored configuration.
CREATE OR REPLACE FUNCTION public.get_monitor_secret_status(p_monitor_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.monitor_secrets;
BEGIN
  IF NOT public.is_monitor_member(p_monitor_id) THEN
    RAISE EXCEPTION 'Not authorized for this monitor' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.monitor_secrets WHERE monitor_id = p_monitor_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('configured', FALSE, 'auth_type', 'none', 'header_keys', '[]'::jsonb, 'has_body', FALSE);
  END IF;

  RETURN jsonb_build_object(
    'configured', TRUE,
    'auth_type', v_row.auth_type,
    'header_keys', COALESCE((SELECT jsonb_agg(k ORDER BY k) FROM jsonb_object_keys(v_row.headers) AS k), '[]'::jsonb),
    'has_body', v_row.request_body IS NOT NULL
  );
END;
$$;

-- ============================================================
-- Manual check request: marks the monitor due immediately.
-- ============================================================
CREATE OR REPLACE FUNCTION public.request_monitor_check(p_monitor_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_monitor_member(p_monitor_id, ARRAY['owner', 'admin', 'member']) THEN
    RAISE EXCEPTION 'Not authorized for this monitor' USING ERRCODE = '42501';
  END IF;

  UPDATE public.api_monitors
  SET next_check = NOW()
  WHERE id = p_monitor_id;

  RETURN TRUE;
END;
$$;

-- ============================================================
-- claim_due_monitors: atomically lease monitors to a worker.
-- The returned rows include the secret request configuration and are
-- only reachable by the service role.
-- ============================================================
DROP FUNCTION IF EXISTS public.claim_due_monitors(INTEGER, TIMESTAMPTZ);

CREATE OR REPLACE FUNCTION public.claim_due_monitors(
  p_limit INTEGER DEFAULT 25,
  p_now TIMESTAMPTZ DEFAULT NOW()
)
RETURNS TABLE (
  id UUID,
  organization_id UUID,
  name TEXT,
  url TEXT,
  method TEXT,
  headers JSONB,
  request_body TEXT,
  auth_type TEXT,
  auth_config JSONB,
  expected_status_code INTEGER,
  timeout_seconds INTEGER,
  check_interval INTEGER,
  response_assertions JSONB,
  consecutive_failures INTEGER,
  consecutive_successes INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT m.id
    FROM public.api_monitors m
    WHERE m.is_active = TRUE
      AND (m.next_check IS NULL OR m.next_check <= p_now)
    ORDER BY m.next_check ASC NULLS FIRST
    LIMIT LEAST(GREATEST(p_limit, 1), 100)
    FOR UPDATE SKIP LOCKED
  ),
  leased AS (
    -- Lease the row so a concurrent worker cannot pick it up again.
    UPDATE public.api_monitors m
    SET next_check = p_now + INTERVAL '90 seconds'
    FROM due
    WHERE m.id = due.id
    RETURNING m.id
  )
  SELECT
    m.id,
    m.organization_id,
    m.name,
    m.url,
    m.method,
    COALESCE(s.headers, '{}'::jsonb),
    s.request_body,
    COALESCE(s.auth_type, 'none'),
    COALESCE(s.auth_config, '{}'::jsonb),
    m.expected_status_code,
    m.timeout_seconds,
    m.check_interval,
    COALESCE(m.response_assertions, '[]'::jsonb),
    COALESCE(m.consecutive_failures, 0),
    COALESCE(m.consecutive_successes, 0)
  FROM public.api_monitors m
  JOIN leased l ON l.id = m.id
  LEFT JOIN public.monitor_secrets s ON s.monitor_id = m.id;
END;
$$;

-- ============================================================
-- update_monitor_check_result: store one result and advance the schedule.
-- ============================================================
CREATE OR REPLACE FUNCTION public.update_monitor_check_result(
  p_monitor_id UUID,
  p_check_at TIMESTAMPTZ,
  p_success BOOLEAN,
  p_status_code INTEGER DEFAULT NULL,
  p_response_time_ms INTEGER DEFAULT NULL,
  p_status TEXT DEFAULT 'up',
  p_error_message TEXT DEFAULT NULL,
  p_latency_warning BOOLEAN DEFAULT FALSE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_interval INTEGER;
BEGIN
  SELECT check_interval INTO v_interval
  FROM public.api_monitors
  WHERE id = p_monitor_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Monitor not found: %', p_monitor_id;
  END IF;

  IF p_status NOT IN ('up', 'down', 'error', 'timeout') THEN
    p_status := CASE WHEN p_success THEN 'up' ELSE 'error' END;
  END IF;

  INSERT INTO public.monitor_check_history (
    monitor_id, check_at, status_code, response_time_ms, status,
    error_message, latency_warning, success
  ) VALUES (
    p_monitor_id, COALESCE(p_check_at, NOW()), p_status_code, p_response_time_ms, p_status,
    left(COALESCE(p_error_message, ''), 500), COALESCE(p_latency_warning, FALSE), p_success
  );

  UPDATE public.api_monitors
  SET
    last_check = COALESCE(p_check_at, NOW()),
    next_check = COALESCE(p_check_at, NOW()) + (GREATEST(v_interval, 30) || ' seconds')::INTERVAL,
    consecutive_successes = CASE WHEN p_success THEN COALESCE(consecutive_successes, 0) + 1 ELSE 0 END,
    consecutive_failures = CASE WHEN p_success THEN 0 ELSE COALESCE(consecutive_failures, 0) + 1 END
  WHERE id = p_monitor_id;
END;
$$;

-- ============================================================
-- manage_incident_lifecycle: open one incident per outage, resolve on recovery,
-- and queue notifications exactly once per transition.
-- ============================================================
CREATE OR REPLACE FUNCTION public.manage_incident_lifecycle(
  p_monitor_id UUID,
  p_organization_id UUID,
  p_success BOOLEAN,
  p_consecutive_failures INTEGER,
  p_consecutive_successes INTEGER,
  p_error_message TEXT DEFAULT NULL,
  p_status_code INTEGER DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_open UUID;
  v_monitor_name TEXT;
  v_title TEXT;
  v_description TEXT;
  v_duration INTEGER;
BEGIN
  SELECT name INTO v_monitor_name FROM public.api_monitors WHERE id = p_monitor_id;

  SELECT id INTO v_open
  FROM public.incidents
  WHERE monitor_id = p_monitor_id AND status IN ('open', 'acknowledged')
  ORDER BY detected_at DESC
  LIMIT 1
  FOR UPDATE;

  IF p_success THEN
    IF v_open IS NOT NULL AND p_consecutive_successes >= 2 THEN
      v_duration := GREATEST(
        0,
        EXTRACT(EPOCH FROM (NOW() - (SELECT detected_at FROM public.incidents WHERE id = v_open)))::INTEGER
      );

      UPDATE public.incidents
      SET
        status = 'resolved',
        resolved_at = NOW(),
        description = left(COALESCE(description, '') || E'\nRecovered automatically after ' || v_duration || ' seconds.', 1000),
        metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
          'duration_seconds', v_duration,
          'resolved_by', 'monitor_worker'
        ),
        updated_at = NOW()
      WHERE id = v_open;

      INSERT INTO public.alert_queue (organization_id, monitor_id, incident_id, event)
      VALUES (p_organization_id, p_monitor_id, v_open, 'recovered');
    END IF;
    RETURN;
  END IF;

  IF p_consecutive_failures >= 2 AND v_open IS NULL THEN
    v_title := 'Monitor down: ' || COALESCE(v_monitor_name, 'API monitor');
    v_description := 'Automatic checks failed ' || p_consecutive_failures || ' times in a row.';

    INSERT INTO public.incidents (
      monitor_id, organization_id, title, description, severity, status, detected_at, metadata
    ) VALUES (
      p_monitor_id,
      p_organization_id,
      left(v_title, 200),
      left(v_description, 1000),
      CASE WHEN p_consecutive_failures >= 5 THEN 'critical' ELSE 'high' END,
      'open',
      NOW(),
      jsonb_build_object(
        'consecutive_failures', p_consecutive_failures,
        'last_status_code', p_status_code,
        'last_error', left(COALESCE(p_error_message, ''), 300)
      )
    )
    RETURNING id INTO v_open;

    INSERT INTO public.alert_queue (organization_id, monitor_id, incident_id, event)
    VALUES (p_organization_id, p_monitor_id, v_open, 'down');
  END IF;
END;
$$;

-- ============================================================
-- record_alert_result: called by the worker after a delivery attempt.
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
    SET attempts = attempts + 1, last_error = left(COALESCE(p_error, ''), 500)
    WHERE id = p_alert_id;
  ELSE
    UPDATE public.alert_queue
    SET processed_at = NOW(), attempts = attempts + 1, last_error = left(COALESCE(p_error, ''), 500)
    WHERE id = p_alert_id;
  END IF;
END;
$$;

-- ============================================================
-- Retention helper (free tier storage protection)
-- ============================================================
CREATE OR REPLACE FUNCTION public.prune_monitor_history(p_retain_days INTEGER DEFAULT 30)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted INTEGER;
BEGIN
  IF p_retain_days < 1 OR p_retain_days > 365 THEN
    RAISE EXCEPTION 'Retention must be between 1 and 365 days';
  END IF;

  DELETE FROM public.monitor_check_history
  WHERE check_at < NOW() - (p_retain_days || ' days')::INTERVAL;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

-- ============================================================
-- Permissions: worker functions are service-role only.
-- ============================================================
REVOKE ALL ON FUNCTION public.claim_due_monitors(INTEGER, TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_due_monitors(INTEGER, TIMESTAMPTZ) FROM authenticated, anon;
GRANT EXECUTE ON FUNCTION public.claim_due_monitors(INTEGER, TIMESTAMPTZ) TO service_role;

REVOKE ALL ON FUNCTION public.update_monitor_check_result(UUID, TIMESTAMPTZ, BOOLEAN, INTEGER, INTEGER, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_monitor_check_result(UUID, TIMESTAMPTZ, BOOLEAN, INTEGER, INTEGER, TEXT, TEXT, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.manage_incident_lifecycle(UUID, UUID, BOOLEAN, INTEGER, INTEGER, TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.manage_incident_lifecycle(UUID, UUID, BOOLEAN, INTEGER, INTEGER, TEXT, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.record_alert_result(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_alert_result(UUID, TEXT, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.prune_monitor_history(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prune_monitor_history(INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.set_monitor_secrets(UUID, JSONB, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_monitor_secrets(UUID, JSONB, TEXT, TEXT, JSONB) TO authenticated;

REVOKE ALL ON FUNCTION public.get_monitor_secret_status(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_monitor_secret_status(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.request_monitor_check(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_monitor_check(UUID) TO authenticated;

INSERT INTO public.alert_queue (organization_id, monitor_id, event)
SELECT o.id, NULL, 'noop'
FROM public.organizations o
WHERE FALSE;

COMMIT;
