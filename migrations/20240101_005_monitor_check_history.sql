-- Migration: 20240101_005_monitor_check_history.sql
-- Description: Monitor check history table - results of each health check

CREATE TABLE IF NOT EXISTS public.monitor_check_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id UUID NOT NULL REFERENCES public.api_monitors(id) ON DELETE CASCADE,
  check_at TIMESTAMPTZ DEFAULT NOW(),
  status_code INTEGER,
  response_time_ms INTEGER,
  status TEXT DEFAULT 'up' CHECK (status IN ('up', 'down', 'error', 'timeout')),
  error_message TEXT,
  latency_warning BOOLEAN DEFAULT FALSE,
  success BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS on monitor_check_history
ALTER TABLE public.monitor_check_history ENABLE ROW LEVEL SECURITY;

-- Index for monitor lookups
CREATE INDEX IF NOT EXISTS idx_monitor_check_history_monitor_id ON public.monitor_check_history(monitor_id);

-- Index for time range queries (most recent first)
CREATE INDEX IF NOT EXISTS idx_monitor_check_history_check_at ON public.monitor_check_history(check_at DESC);

-- Index for status lookups
CREATE INDEX IF NOT EXISTS idx_monitor_check_history_status ON public.monitor_check_history(status);

-- Comment on table
COMMENT ON TABLE public.monitor_check_history IS 'Historical record of each monitor check execution';