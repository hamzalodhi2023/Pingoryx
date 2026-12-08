-- Migration: 20240101_013_atomic_claiming.sql
-- Description: Atomic monitor claiming function for concurrent worker safety

-- ============================================================
-- Function: claim_due_monitors
-- ============================================================
-- Atomically claims monitors that are due for checking.
-- Uses FOR UPDATE SKIP LOCKED to prevent concurrent workers
-- from checking the same monitor simultaneously.
--
-- Returns: Set of claimed monitor rows with all necessary fields
-- for health check execution.
--
-- Security: SECURITY DEFINER function, executable only by
-- service role (postgres) and authenticated users.
-- The Edge Function will use the service role key to invoke this.

CREATE OR REPLACE FUNCTION public.claim_due_monitors(
  p_limit INTEGER DEFAULT 50,
  p_now TIMESTAMPTZ DEFAULT NOW()
)
RETURNS TABLE (
  id UUID,
  organization_id UUID,
  name TEXT,
  url TEXT,
  method TEXT,
  headers JSONB,
  auth_type TEXT,
  auth_config JSONB,
  expected_status_code INTEGER,
  timeout_seconds INTEGER,
  check_interval INTEGER,
  is_active BOOLEAN,
  last_check TIMESTAMPTZ,
  next_check TIMESTAMPTZ,
  consecutive_failures INTEGER,
  consecutive_successes INTEGER
) AS $$
BEGIN
  -- Atomically claim due monitors using FOR UPDATE SKIP LOCKED
  -- This prevents concurrent workers from claiming the same monitor
  RETURN QUERY
  WITH claimed AS (
    SELECT m.id
    FROM public.api_monitors m
    WHERE m.is_active = TRUE
      AND (m.next_check IS NULL OR m.next_check <= p_now)
    ORDER BY m.next_check ASC NULLS FIRST
    LIMIT p_limit
    FOR UPDATE SKIP LOCKED
  )
  SELECT
    m.id,
    m.organization_id,
    m.name,
    m.url,
    m.method,
    m.headers,
    m.auth_type,
    m.auth_config,
    m.expected_status_code,
    m.timeout_seconds,
    m.check_interval,
    m.is_active,
    m.last_check,
    m.next_check,
    m.consecutive_failures,
    m.consecutive_successes
  FROM public.api_monitors m
  INNER JOIN claimed c ON c.id = m.id
  FOR UPDATE SKIP LOCKED;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute to service role only (not authenticated users)
-- The Edge Function will use the service role key
REVOKE ALL ON FUNCTION public.claim_due_monitors(INTEGER, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_due_monitors(INTEGER, TIMESTAMPTZ) TO service_role;

-- Comment
COMMENT ON FUNCTION public.claim_due_monitors(INTEGER, TIMESTAMPTZ) IS 'Atomically claims due monitors for health checking using FOR UPDATE SKIP LOCKED. Prevents duplicate concurrent checks.';

-- ============================================================
-- Function: update_monitor_check_result
-- ============================================================
-- Updates monitor state after a health check has been executed.
-- This is called by the Edge Function after processing a check result.
-- Atomically updates last_check, next_check, and consecutive counters.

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
RETURNS VOID AS $$
DECLARE
  v_monitor RECORD;
  v_check_interval INTEGER;
BEGIN
  -- Get current monitor state
  SELECT check_interval INTO v_check_interval
  FROM public.api_monitors
  WHERE id = p_monitor_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Monitor not found: %', p_monitor_id;
  END IF;

  -- Insert check history record
  INSERT INTO public.monitor_check_history (
    monitor_id, check_at, status_code, response_time_ms, status,
    error_message, latency_warning, success
  ) VALUES (
    p_monitor_id, p_check_at, p_status_code, p_response_time_ms, p_status,
    p_error_message, p_latency_warning, p_success
  );

  -- Update monitor state
  IF p_success THEN
    UPDATE public.api_monitors
    SET
      last_check = p_check_at,
      next_check = p_check_at + (check_interval || ' seconds')::INTERVAL,
      consecutive_successes = consecutive_successes + 1,
      consecutive_failures = 0
    WHERE id = p_monitor_id;
  ELSE
    UPDATE public.api_monitors
    SET
      last_check = p_check_at,
      next_check = p_check_at + (check_interval || ' seconds')::INTERVAL,
      consecutive_failures = consecutive_failures + 1,
      consecutive_successes = 0
    WHERE id = p_monitor_id;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute to service role only
REVOKE ALL ON FUNCTION public.update_monitor_check_result(UUID, TIMESTAMPTZ, BOOLEAN, INTEGER, INTEGER, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_monitor_check_result(UUID, TIMESTAMPTZ, BOOLEAN, INTEGER, INTEGER, TEXT, TEXT, BOOLEAN) TO service_role;

COMMENT ON FUNCTION public.update_monitor_check_result(UUID, TIMESTAMPTZ, BOOLEAN, INTEGER, INTEGER, TEXT, TEXT, BOOLEAN) IS 'Updates monitor state and records check history after a health check. Atomically updates consecutive counters.';

-- ============================================================
-- Function: manage_incident_lifecycle
-- ============================================================
-- Creates or resolves incidents based on consecutive check results.
-- Called by the Edge Function after processing a monitor's check result.
-- Uses SECURITY DEFINER to bypass RLS for worker operations.

CREATE OR REPLACE FUNCTION public.manage_incident_lifecycle(
  p_monitor_id UUID,
  p_organization_id UUID,
  p_success BOOLEAN,
  p_consecutive_failures INTEGER,
  p_consecutive_successes INTEGER,
  p_error_message TEXT DEFAULT NULL,
  p_status_code INTEGER DEFAULT NULL
)
RETURNS VOID AS $$
DECLARE
  v_active_incident UUID;
  v_incident_title TEXT;
  v_incident_description TEXT;
BEGIN
  -- Check for existing active incident
  SELECT id INTO v_active_incident
  FROM public.incidents
  WHERE monitor_id = p_monitor_id
    AND status IN ('open', 'acknowledged')
  LIMIT 1;

  IF p_success THEN
    -- Resolve active incident after 2 consecutive successes
    IF p_consecutive_successes >= 2 AND v_active_incident IS NOT NULL THEN
      UPDATE public.incidents
      SET
        status = 'resolved',
        resolved_at = NOW(),
        updated_at = NOW()
      WHERE id = v_active_incident;
    END IF;
  ELSE
    -- Create incident after 2 consecutive failures
    IF p_consecutive_failures >= 2 AND v_active_incident IS NULL THEN
      -- Build incident title and description (sanitized - no secrets)
      v_incident_title := 'Monitor failure: ' || p_monitor_id::TEXT;
      v_incident_description := 'Consecutive failures detected. Last error: ' || COALESCE(p_error_message, 'Unknown error');

      -- Truncate description to prevent excessive storage
      IF LENGTH(v_incident_description) > 500 THEN
        v_incident_description := LEFT(v_incident_description, 497) || '...';
      END IF;

      INSERT INTO public.incidents (
        monitor_id, organization_id, title, description,
        severity, status, detected_at, metadata
      ) VALUES (
        p_monitor_id, p_organization_id, v_incident_title, v_incident_description,
        'medium', 'open', NOW(),
        jsonb_build_object(
          'consecutive_failures', p_consecutive_failures,
          'last_status_code', p_status_code,
          'last_error', p_error_message
        )
      );
    END IF;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute to service role only
REVOKE ALL ON FUNCTION public.manage_incident_lifecycle(UUID, UUID, BOOLEAN, INTEGER, INTEGER, TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.manage_incident_lifecycle(UUID, UUID, BOOLEAN, INTEGER, INTEGER, TEXT, INTEGER) TO service_role;

COMMENT ON FUNCTION public.manage_incident_lifecycle(UUID, UUID, BOOLEAN, INTEGER, INTEGER, TEXT, INTEGER) IS 'Manages incident lifecycle: creates after 2 consecutive failures, resolves after 2 consecutive successes.';

-- ============================================================
-- Indexes for monitoring performance
-- ============================================================

-- Index for efficient due-monitor lookup
CREATE INDEX IF NOT EXISTS idx_api_monitors_next_check ON public.api_monitors(next_check) WHERE is_active = TRUE;

-- Index for last_check lookups
CREATE INDEX IF NOT EXISTS idx_api_monitors_last_check ON public.api_monitors(last_check);

-- Index for check history by monitor and time
CREATE INDEX IF NOT EXISTS idx_monitor_check_history_monitor_check_at ON public.monitor_check_history(monitor_id, check_at DESC);

-- Index for incidents by monitor and status
CREATE INDEX IF NOT EXISTS idx_incidents_monitor_status ON public.incidents(monitor_id, status);