-- Migration: 20240101_003_workspace_memberships.sql
-- Description: User memberships in organizations/workspaces

CREATE TABLE IF NOT EXISTS public.workspace_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  role IN ('owner', 'admin', 'member', 'viewer') NOT NULL DEFAULT 'member',
  status IN ('active', 'invited', 'suspended', 'left') DEFAULT 'active',
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  left_at TIMESTAMPTZ,
  UNIQUE(user_id, organization_id)
);

-- Enable RLS on workspace_memberships
ALTER TABLE public.workspace_memberships ENABLE ROW LEVEL SECURITY;

-- Index for user lookups
CREATE INDEX IF NOT EXISTS idx_workspace_memberships_user_id ON public.workspace_memberships(user_id);

-- Index for organization lookups
CREATE INDEX IF NOT EXISTS idx_workspace_memberships_organization_id ON public.workspace_memberships(organization_id);

-- Constraint: a user can only have one role per organization
COMMENT ON CONSTRAINT workspace_memberships_user_org_unique ON public.workspace_memberships IS 'Ensures a user can only have one membership per organization';

-- Comment on table
COMMENT ON TABLE public.workspace_memberships IS 'Membership links between users and organizations with roles';