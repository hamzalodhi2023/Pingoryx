-- Migration: 20240101_014_cron_configuration.sql
-- Description: Supabase Cron configuration for monitoring worker

-- ============================================================
-- Note: Supabase Cron is configured via the Supabase Dashboard,
-- not through SQL migrations. This migration documents the setup.
--
-- To set up the cron job:
--
-- 1. Go to Supabase Dashboard > Functions > Cron
-- 2. Click "New Cron"
-- 3. Configure as follows:
--
-- Cron name: run_monitor_worker
-- Schedule: every 1 minute (rate: '* * * * *')
-- Function: monitor-worker
-- Run: check-monitors
--
-- 4. Save and enable the cron job.
--
-- Important free-tier limitations:
-- - Supabase Cron free tier: 10 jobs maximum, 1M executions/month
-- - 1-minute cron frequency counts as 60 executions/hour, 4,320/month
-- - This is well within free-tier limits
-- - Cron job history is retained for 30 days
-- - Edge Function execution time: 5 seconds (adjust monitor timeouts accordingly)
-- - pg_net extension must be enabled in the Supabase project
--
-- The cron job will call the /check-monitors endpoint every minute,
-- which atomically claims and checks all monitors due for checking.
-- This ensures monitoring continues even when users close their browsers.

COMMENT ON TABLE public._supabase_cron_jobs IS 'System table for cron job tracking (managed by Supabase)';

-- ============================================================
-- Verification query: check cron is properly configured
-- ==========================================================--

-- Verify the monitor-worker function exists and is callable
SELECT
  proname,
  prosrc,
  prolang
FROM pg_proc
WHERE proname = 'claim_due_monitors'
  AND pronamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public');

-- Verify the update_monitor_check_result function exists
SELECT
  proname,
  prosrc,
  prolang
FROM pg_proc
WHERE proname = 'update_monitor_check_result'
  AND pronamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public');

-- Verify the manage_incident_lifecycle function exists
SELECT
  proname,
  prosrc,
  prolang
FROM pg_proc
WHERE proname = 'manage_incident_lifecycle'
  AND pronamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public');

-- Verify the api_monitors table has scheduling columns
SELECT
  column_name,
  data_type,
  column_default
FROM information_schema.columns
WHERE table_name = 'api_monitors'
  AND column_name IN ('last_check', 'next_check', 'consecutive_failures', 'consecutive_successes')
ORDER BY column_name;