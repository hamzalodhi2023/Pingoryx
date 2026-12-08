-- Migration: 20240101_010_updated_at_triggers.sql
-- Description: Automatic updated_at timestamp triggers for all tables
-- 
-- This migration creates triggers to automatically update the updated_at
-- column whenever a row is modified.

-- ============================================================
-- Function to update updated_at timestamp
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- Triggers for each table
-- ============================================================

-- user_profiles
DROP TRIGGER IF EXISTS trigger_user_profiles_updated_at ON public.user_profiles;
CREATE TRIGGER trigger_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- organizations
DROP TRIGGER IF EXISTS trigger_organizations_updated_at ON public.organizations;
CREATE TRIGGER trigger_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- api_monitors
DROP TRIGGER IF EXISTS trigger_api_monitors_updated_at ON public.api_monitors;
CREATE TRIGGER trigger_api_monitors_updated_at
  BEFORE UPDATE ON public.api_monitors
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- incidents
DROP TRIGGER IF EXISTS trigger_incidents_updated_at ON public.incidents;
CREATE TRIGGER trigger_incidents_updated_at
  BEFORE UPDATE ON public.incidents
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- notification_preferences
DROP TRIGGER IF EXISTS trigger_notification_preferences_updated_at ON public.notification_preferences;
CREATE TRIGGER trigger_notification_preferences_updated_at
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- Comment
COMMENT ON FUNCTION public.handle_updated_at() IS 'Automatically updates the updated_at timestamp on row modification';