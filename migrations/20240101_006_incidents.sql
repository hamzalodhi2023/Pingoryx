-- Migration: 20240101_006_incidents.sql
-- Description: Incidents table - when monitors detect issues

CREATE TABLE IF NOT EXISTS public.incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id UUID NOT NULL REFERENCES public.api_monitors(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  severity TEXT DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status TEXT DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved', 'closed')),
  detected_at TIMESTAMPTZ DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES public.user_profiles(id),
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS on incidents
ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;

-- Index for monitor lookups
CREATE INDEX IF NOT EXISTS idx_incidents_monitor_id ON public.incidents(monitor_id);

-- Index for organization lookups
CREATE INDEX IF NOT EXISTS idx_incidents_organization_id ON public.incidents(organization_id);

-- Index for status lookups
CREATE INDEX IF NOT EXISTS idx_incidents_status ON public.incidents(status);

-- Index for severity lookups
CREATE INDEX IF NOT EXISTS idx_incidents_severity ON public.incidents(severity);

-- Comment on table
COMMENT ON TABLE public.incidents IS 'Incidents arising from monitor downtime or failures';