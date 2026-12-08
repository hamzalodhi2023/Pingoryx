-- Migration: 20240101_012_monitor_scheduling.sql
-- Description: Add monitoring scheduling and state tracking columns to api_monitors

-- Add last_check and next_check timestamps for monitoring schedule
ALTER TABLE public.api_monitors
  ADD COLUMN IF NOT EXISTS last_check TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS next_check TIMESTAMPTZ;

-- Add consecutive failure/success tracking
ALTER TABLE public.api_monitors
  ADD COLUMN IF NOT EXISTS consecutive_failures INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS consecutive_successes INTEGER DEFAULT 0;

-- Update comment on table
COMMENT ON COLUMN public.api_monitors.last_check IS 'Timestamp of the last monitor health check execution';
COMMENT ON COLUMN public.api_monitors.next_check IS 'Timestamp when the monitor is next scheduled to be checked';
COMMENT ON COLUMN public.api_monitors.consecutive_failures IS 'Count of consecutive failed health checks (used for incident creation)';
COMMENT ON COLUMN public.api_monitors.consecutive_successes IS 'Count of consecutive successful health checks (used for incident recovery)';