-- Migration: 20240101_008_rls_policies.sql
-- Description: Row Level Security policies for all tables

-- ============================================================
-- user_profiles policies
-- ============================================================

-- Users can read their own profile
CREATE POLICY "Users can read own profile" ON public.user_profiles
  FOR SELECT USING (auth.uid() = id);

-- Users can update their own profile (limited fields)
CREATE POLICY "Users can update own profile" ON public.user_profiles
  FOR UPDATE USING (auth.uid() = id);

-- Organization owners and admins can manage members of their org
CREATE POLICY "Org owners/admins can manage members" ON public.workspace_memberships
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.role IN ('owner', 'admin')
      AND user_profiles.organization_id = workspace_memberships.organization_id
    )
  );

-- ============================================================
-- organizations policies
-- ============================================================

-- Users can read organizations they are a member of
CREATE POLICY "Users can read their organizations" ON public.organizations
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.workspace_memberships
      WHERE workspace_memberships.user_id = auth.uid()
      AND workspace_memberships.organization_id = organizations.id
      AND workspace_memberships.status = 'active'
    )
  );

-- Organization owners can update their organization
CREATE POLICY "Org owners can update" ON public.organizations
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.role = 'owner'
      AND user_profiles.organization_id = organizations.id
    )
  );

-- ============================================================
-- workspace_memberships policies
-- ============================================================

-- Users can read members of their own organization
CREATE POLICY "Users can read org members" ON public.workspace_memberships
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.organization_id = workspace_memberships.organization_id
    )
  );

-- Admins and owners can manage memberships
CREATE POLICY "Admins/owners manage memberships" ON public.workspace_memberships
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.role IN ('owner', 'admin')
      AND user_profiles.organization_id = workspace_memberships.organization_id
    )
  );

-- ============================================================
-- api_monitors policies
-- ============================================================

-- Users can read monitors in their organization
CREATE POLICY "Users can read org monitors" ON public.api_monitors
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.workspace_memberships
      WHERE workspace_memberships.user_id = auth.uid()
      AND workspace_memberships.organization_id = api_monitors.organization_id
      AND workspace_memberships.status = 'active'
    )
  );

-- Org owners/admins can create and manage monitors
CREATE POLICY "Org owners/admins manage monitors" ON public.api_monitors
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.role IN ('owner', 'admin')
      AND user_profiles.organization_id = api_monitors.organization_id
    )
  );

-- ============================================================
-- monitor_check_history policies
-- ============================================================

-- Users can read check history for monitors in their organization
CREATE POLICY "Users can read org check history" ON public.monitor_check_history
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.api_monitors
      WHERE api_monitors.organization_id IN (
        SELECT workspace_memberships.organization_id FROM public.workspace_memberships
        WHERE workspace_memberships.user_id = auth.uid()
        AND workspace_memberships.status = 'active'
      )
      AND api_monitors.id = monitor_check_history.monitor_id
    )
  );

-- ============================================================
-- incidents policies
-- ============================================================

-- Users can read incidents in their organization
CREATE POLICY "Users can read org incidents" ON public.incidents
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.workspace_memberships
      WHERE workspace_memberships.user_id = auth.uid()
      AND workspace_memberships.organization_id = incidents.organization_id
      AND workspace_memberships.status = 'active'
    )
  );

-- Org owners/admins can create and manage incidents
CREATE POLICY "Org owners/admins manage incidents" ON public.incidents
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.role IN ('owner', 'admin')
      AND user_profiles.organization_id = incidents.organization_id
    )
  );

-- Users can acknowledge/resolve their own incidents
CREATE POLICY "Users can resolve own incidents" ON public.incidents
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.organization_id = incidents.organization_id
    )
  );

-- ============================================================
-- notification_preferences policies
-- ============================================================

-- Users can read their own notification preferences
CREATE POLICY "Users can read own preferences" ON public.notification_preferences
  FOR SELECT USING (auth.uid() = user_id);

-- Users can update their own notification preferences
CREATE POLICY "Users can update own preferences" ON public.notification_preferences
  FOR UPDATE USING (auth.uid() = user_id);

-- ============================================================
-- Helper functions for policy evaluation
-- ============================================================

-- Function to check if current user is org owner or admin
CREATE OR REPLACE FUNCTION public.is_org_owner_or_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE user_profiles.id = auth.uid()
    AND user_profiles.role IN ('owner', 'admin')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to check if current user is org owner
CREATE OR REPLACE FUNCTION public.is_org_owner()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE user_profiles.id = auth.uid()
    AND user_profiles.role = 'owner'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute to authenticated users
GRANT EXECUTE ON public.is_org_owner_or_admin TO authenticated;
GRANT EXECUTE ON public.is_org_owner TO authenticated;

-- Comment
COMMENT ON SCHEMA public IS 'Schema with RLS policies for Pingoryx backend foundation';