-- Migration: 20240101_019_analytics_status_pages.sql
-- Description: Analytics aggregation and public status page data.
--
-- UPTIME METHOD (documented, used by both analytics and status pages):
--   uptime % = successful checks / total checks recorded in the requested window,
--   where a check is successful when monitor_check_history.success is true.
--   Only checks inside [p_from, p_to] count. A monitor with zero checks in the window
--   reports NULL uptime (displayed as "No data") instead of a misleading 0% or 100%.
--   The workspace figure is the pool of all checks of all monitors in the workspace,
--   so a monitor that is checked more often contributes proportionally more.
--   Failure rate = 100 - uptime.

BEGIN;

-- ============================================================
-- workspace_analytics
-- ============================================================
CREATE OR REPLACE FUNCTION public.workspace_analytics(
  p_workspace UUID,
  p_from TIMESTAMPTZ DEFAULT NULL,
  p_to TIMESTAMPTZ DEFAULT NULL,
  p_monitor_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_from TIMESTAMPTZ := COALESCE(p_from, NOW() - INTERVAL '24 hours');
  v_to TIMESTAMPTZ := COALESCE(p_to, NOW());
  v_trunc TEXT;
  v_result JSONB;
BEGIN
  IF NOT public.is_workspace_member(p_workspace) THEN
    RAISE EXCEPTION 'Not authorized for this workspace' USING ERRCODE = '42501';
  END IF;
  IF v_to <= v_from THEN
    RAISE EXCEPTION 'Invalid time range';
  END IF;
  IF v_to - v_from > INTERVAL '366 days' THEN
    RAISE EXCEPTION 'Time range must be 366 days or less';
  END IF;

  v_trunc := CASE WHEN v_to - v_from <= INTERVAL '3 days' THEN 'hour' ELSE 'day' END;

  WITH scope AS (
    SELECT m.id, m.name, m.url, m.is_active, m.check_interval
    FROM public.api_monitors m
    WHERE m.organization_id = p_workspace
      AND (p_monitor_id IS NULL OR m.id = p_monitor_id)
  ),
  checks AS (
    SELECT c.monitor_id, c.check_at, c.success, c.response_time_ms
    FROM public.monitor_check_history c
    JOIN scope s ON s.id = c.monitor_id
    WHERE c.check_at >= v_from AND c.check_at <= v_to
  ),
  agg AS (
    SELECT
      COUNT(*) AS total_checks,
      COUNT(*) FILTER (WHERE success) AS successful_checks,
      ROUND(AVG(response_time_ms) FILTER (WHERE response_time_ms IS NOT NULL))::INTEGER AS avg_response,
      MIN(response_time_ms) FILTER (WHERE success AND response_time_ms IS NOT NULL) AS min_response,
      MAX(response_time_ms) FILTER (WHERE success AND response_time_ms IS NOT NULL) AS max_response
    FROM checks
  ),
  per_monitor AS (
    SELECT
      s.id,
      s.name,
      s.is_active,
      s.check_interval,
      COUNT(c.check_at) AS checks,
      COUNT(c.check_at) FILTER (WHERE c.success) AS successes,
      ROUND(AVG(c.response_time_ms) FILTER (WHERE c.response_time_ms IS NOT NULL))::INTEGER AS avg_response,
      MIN(c.response_time_ms) AS min_response,
      MAX(c.response_time_ms) AS max_response,
      (SELECT ch.status FROM public.monitor_check_history ch
        WHERE ch.monitor_id = s.id ORDER BY ch.check_at DESC LIMIT 1) AS last_status,
      (SELECT ch.check_at FROM public.monitor_check_history ch
        WHERE ch.monitor_id = s.id ORDER BY ch.check_at DESC LIMIT 1) AS last_check
    FROM scope s
    LEFT JOIN checks c ON c.monitor_id = s.id
    GROUP BY s.id, s.name, s.is_active, s.check_interval
  ),
  monitor_counts AS (
    SELECT
      COUNT(*) AS total_monitors,
      COUNT(*) FILTER (WHERE NOT is_active) AS paused_monitors,
      COUNT(*) FILTER (WHERE is_active AND last_status = 'up') AS operational_monitors,
      COUNT(*) FILTER (WHERE is_active AND last_status IN ('down', 'error', 'timeout')) AS down_monitors,
      COUNT(*) FILTER (WHERE is_active AND last_status IS NULL) AS unknown_monitors
    FROM per_monitor
  ),
  series AS (
    SELECT
      date_trunc(v_trunc, c.check_at) AS bucket,
      COUNT(*) AS checks,
      COUNT(*) FILTER (WHERE c.success) AS successful,
      ROUND(AVG(c.response_time_ms) FILTER (WHERE c.response_time_ms IS NOT NULL))::INTEGER AS avg_response
    FROM checks c
    GROUP BY 1
  ),
  inc AS (
    SELECT
      COUNT(*) AS total_incidents,
      COUNT(*) FILTER (WHERE status IN ('open', 'acknowledged')) AS active_incidents,
      ROUND(AVG(EXTRACT(EPOCH FROM (resolved_at - detected_at))))::INTEGER AS avg_resolution_seconds
    FROM public.incidents i
    WHERE i.organization_id = p_workspace
      AND (p_monitor_id IS NULL OR i.monitor_id = p_monitor_id)
      AND i.detected_at >= v_from
      AND i.detected_at <= v_to
  )
  SELECT jsonb_build_object(
    'from', v_from,
    'to', v_to,
    'bucket', v_trunc,
    'totals', jsonb_build_object(
      'total_monitors', mc.total_monitors,
      'operational_monitors', mc.operational_monitors,
      'down_monitors', mc.down_monitors,
      'paused_monitors', mc.paused_monitors,
      'unknown_monitors', mc.unknown_monitors,
      'total_checks', a.total_checks,
      'successful_checks', a.successful_checks,
      'uptime_percentage', CASE WHEN a.total_checks > 0
        THEN ROUND(100.0 * a.successful_checks / a.total_checks, 3) ELSE NULL END,
      'failure_rate', CASE WHEN a.total_checks > 0
        THEN ROUND(100.0 * (a.total_checks - a.successful_checks) / a.total_checks, 3) ELSE NULL END,
      'avg_response_ms', a.avg_response,
      'min_response_ms', a.min_response,
      'max_response_ms', a.max_response,
      'total_incidents', inc.total_incidents,
      'active_incidents', inc.active_incidents,
      'avg_resolution_seconds', inc.avg_resolution_seconds
    ),
    'series', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'bucket', bucket,
        'checks', checks,
        'successful', successful,
        'avg_response_ms', avg_response
      ) ORDER BY bucket)
      FROM series
    ), '[]'::jsonb),
    'monitors', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', id,
        'name', name,
        'is_active', is_active,
        'check_interval', check_interval,
        'last_status', last_status,
        'last_check', last_check,
        'checks', checks,
        'successes', successes,
        'uptime_percentage', CASE WHEN checks > 0
          THEN ROUND(100.0 * successes / checks, 3) ELSE NULL END,
        'avg_response_ms', avg_response,
        'min_response_ms', min_response,
        'max_response_ms', max_response
      ) ORDER BY name)
      FROM per_monitor
    ), '[]'::jsonb)
  ) INTO v_result
  FROM agg a, monitor_counts mc, inc;

  RETURN v_result;
END;
$$;

-- ============================================================
-- get_public_status_page: the ONLY data source for the public status page.
-- Exposes service name, status, uptime and incident summaries. It never
-- returns request headers, bodies, credentials, private workspace data or
-- full monitor URLs (only the host is included).
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_public_status_page(p_slug TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_page public.status_pages;
  v_result JSONB;
BEGIN
  SELECT * INTO v_page
  FROM public.status_pages
  WHERE slug = lower(trim(p_slug)) AND is_public = TRUE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  WITH services AS (
    SELECT
      m.id,
      m.name,
      m.is_active,
      m.url,
      latest.status AS last_status,
      latest.check_at AS last_checked_at,
      stats.checks_24h,
      stats.successes_24h
    FROM public.status_page_monitors spm
    JOIN public.api_monitors m ON m.id = spm.monitor_id
    LEFT JOIN LATERAL (
      SELECT ch.status, ch.check_at
      FROM public.monitor_check_history ch
      WHERE ch.monitor_id = m.id
      ORDER BY ch.check_at DESC
      LIMIT 1
    ) latest ON TRUE
    LEFT JOIN LATERAL (
      SELECT
        COUNT(*) AS checks_24h,
        COUNT(*) FILTER (WHERE ch.success) AS successes_24h
      FROM public.monitor_check_history ch
      WHERE ch.monitor_id = m.id AND ch.check_at > NOW() - INTERVAL '24 hours'
    ) stats ON TRUE
    WHERE spm.status_page_id = v_page.id
  ),
  incidents_30d AS (
    SELECT
      i.title, i.severity, i.status, i.detected_at, i.resolved_at
    FROM public.incidents i
    JOIN public.status_page_monitors spm ON spm.monitor_id = i.monitor_id
    WHERE spm.status_page_id = v_page.id
      AND i.detected_at > NOW() - INTERVAL '30 days'
    ORDER BY i.detected_at DESC
    LIMIT 50
  )
  SELECT jsonb_build_object(
    'name', v_page.name,
    'slug', v_page.slug,
    'description', v_page.description,
    'updated_at', v_page.updated_at,
    'services', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'name', name,
        'status', CASE
          WHEN NOT is_active THEN 'paused'
          WHEN last_status IS NULL THEN 'unknown'
          WHEN last_status = 'up' THEN 'up'
          ELSE 'down'
        END,
        'last_checked_at', last_checked_at,
        'uptime_24h', CASE WHEN checks_24h > 0 THEN ROUND(100.0 * successes_24h / checks_24h, 2) ELSE NULL END,
        'host', split_part(split_part(url, '//', 2), '/', 1)
      ) ORDER BY name)
      FROM services
    ), '[]'::jsonb),
    'incidents', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'title', title,
        'severity', severity,
        'status', status,
        'detected_at', detected_at,
        'resolved_at', resolved_at
      ) ORDER BY detected_at DESC)
      FROM incidents_30d
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

-- Public pages may be read with the anon key (no session).
REVOKE ALL ON FUNCTION public.get_public_status_page(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_status_page(TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.workspace_analytics(UUID, TIMESTAMPTZ, TIMESTAMPTZ, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.workspace_analytics(UUID, TIMESTAMPTZ, TIMESTAMPTZ, UUID) TO authenticated;

COMMIT;
