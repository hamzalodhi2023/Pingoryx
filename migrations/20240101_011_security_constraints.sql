-- Migration: 20240101_011_security_constraints.sql
-- Description: Additional security constraints and protections
--
-- Security measures implemented:
-- 1. Prevent deletion of organizations with active members
-- 2. Prevent deletion of monitors with active incidents
-- 3. Enforce data integrity constraints
-- 4. Add audit logging capability

-- ============================================================
-- Prevent orphaned data: organization deletion protection
-- ============================================================

-- Prevent deleting an organization that has active monitors
CREATE OR REPLACE FUNCTION public.prevent_org_deletion_with_monitors()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.api_monitors WHERE organization_id = OLD.id AND is_active = TRUE) THEN
    RAISE EXCEPTION 'Cannot delete organization with active monitors. Disable or delete monitors first.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.incidents WHERE organization_id = OLD.id AND status IN ('open', 'acknowledged')) THEN
    RAISE EXCEPTION 'Cannot delete organization with open or acknowledged incidents. Resolve incidents first.';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS prevent_org_deletion ON public.organizations;
CREATE TRIGGER prevent_org_deletion
  BEFORE DELETE ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_org_deletion_with_monitors();

-- ============================================================
-- Prevent monitor deletion with open incidents
-- ============================================================

CREATE OR REPLACE FUNCTION public.prevent_monitor_deletion_with_incidents()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.incidents WHERE monitor_id = OLD.id AND status IN ('open', 'acknowledged')) THEN
    RAISE EXCEPTION 'Cannot delete monitor with open or acknowledged incidents. Resolve incidents first.';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS prevent_monitor_deletion ON public.api_monitors;
CREATE TRIGGER prevent_monitor_deletion
  BEFORE DELETE ON public.api_monitors
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_monitor_deletion_with_incidents();

-- ============================================================
-- Audit log table (for tracking security-relevant changes)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.user_profiles(id),
  organization_id UUID REFERENCES public.organizations(id),
  action TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id UUID,
  old_data JSONB,
  new_data JSONB,
  ip_address INET,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS on audit_logs
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Only org owners can read audit logs
CREATE POLICY "Org owners can read audit logs" ON public.audit_logs
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.role = 'owner'
      AND user_profiles.organization_id = audit_logs.organization_id
    )
  );

-- Audit logs can only be inserted by system/triggers
CREATE POLICY "System can insert audit logs" ON public.audit_logs
  FOR INSERT WITH CHECK (FALSE); -- Only service role can insert

-- Index for audit log queries
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_organization_id ON public.audit_logs(organization_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_table_name ON public.audit_logs(table_name);

-- ============================================================
-- Comment
-- ============================================================
COMMENT ON TABLE public.audit_logs IS 'Security audit trail for tracking data changes';