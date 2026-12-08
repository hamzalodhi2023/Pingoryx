-- Migration: 20240101_004_api_monitors.sql
-- Description: API monitors table - the APIs being monitored

CREATE TABLE IF NOT EXISTS public.api_monitors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  url TEXT NOT NULL CHECK (url != ''),
  method TEXT NOT NULL DEFAULT 'GET' CHECK (method IN ('GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS')),
  headers JSONB DEFAULT '{}',
  auth_type TEXT DEFAULT 'none' CHECK (auth_type IN ('none', 'bearer', 'api_key', 'basic')),
  auth_config JSONB DEFAULT '{}',
  expected_status_code INTEGER DEFAULT 200 CHECK (expected_status_code >= 100 AND expected_status_code <= 599),
  timeout_seconds INTEGER DEFAULT 30 CHECK (timeout_seconds > 0),
  check_interval INTEGER DEFAULT 60 CHECK (check_interval > 0),
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS on api_monitors
ALTER TABLE public.api_monitors ENABLE ROW LEVEL SECURITY;

-- Index for organization lookups
CREATE INDEX IF NOT EXISTS idx_api_monitors_organization_id ON public.api_monitors(organization_id);

-- Index for active lookups
CREATE INDEX IF NOT EXISTS idx_api_monitors_is_active ON public.api_monitors(is_active);

-- Index for name lookups within organization
CREATE INDEX IF NOT EXISTS idx_api_monitors_org_name ON public.api_monitors(organization_id, name);

-- Comment on table
COMMENT ON TABLE public.api_monitors IS 'API endpoints being monitored for health and uptime';