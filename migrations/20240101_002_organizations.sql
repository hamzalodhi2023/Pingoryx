-- Migration: 20240101_002_organizations.sql
-- Description: Organizations (workspaces) table

CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT,
  logo_url TEXT,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'archived', 'suspended')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS on organizations
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

-- Index for slug lookups
CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_slug ON public.organizations(slug);

-- Index for status lookups
CREATE INDEX IF NOT EXISTS idx_organizations_status ON public.organizations(status);

-- Comment on table
COMMENT ON TABLE public.organizations IS 'Organizations/workspaces that users can belong to';