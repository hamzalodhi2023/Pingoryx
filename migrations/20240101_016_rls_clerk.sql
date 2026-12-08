-- Migration: 20240101_016_rls_clerk.sql
-- Description: Row Level Security for Clerk third-party authentication.
--
-- Supabase verifies Clerk session tokens (Authentication > Sign In / Providers >
-- Clerk) and exposes the claims through auth.jwt(). The Clerk user id is the `sub`
-- claim and is a text value, so policies compare text, never auth.uid().
--
-- Authorization model
--   viewer : read-only member of a workspace
--   member : can create/edit/delete monitors, resolve incidents
--   admin  : member + manage workspace, members, invitations, status pages
--   owner  : admin + delete workspace
-- Every workspace-scoped read requires an active membership; every write requires a
-- permitted role. Helper functions are SECURITY DEFINER so policy evaluation does not
-- recurse through the memberships RLS policy.

BEGIN;

-- ============================================================
-- Identity helpers
-- ============================================================
CREATE OR REPLACE FUNCTION public.current_clerk_id()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(auth.jwt() ->> 'sub', '')
$$;

CREATE OR REPLACE FUNCTION public.is_workspace_member(p_workspace UUID, p_roles TEXT[] DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspace_memberships m
    WHERE m.organization_id = p_workspace
      AND m.user_id = public.current_clerk_id()
      AND m.status = 'active'
      AND (p_roles IS NULL OR m.role = ANY (p_roles))
  )
$$;

CREATE OR REPLACE FUNCTION public.is_workspace_writer(p_workspace UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.is_workspace_member(p_workspace, ARRAY['owner', 'admin', 'member'])
$$;

CREATE OR REPLACE FUNCTION public.is_workspace_admin(p_workspace UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.is_workspace_member(p_workspace, ARRAY['owner', 'admin'])
$$;

CREATE OR REPLACE FUNCTION public.shares_workspace_with(p_user TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspace_memberships mine
    JOIN public.workspace_memberships theirs
      ON theirs.organization_id = mine.organization_id
    WHERE mine.user_id = public.current_clerk_id()
      AND mine.status = 'active'
      AND theirs.user_id = p_user
      AND theirs.status = 'active'
  )
$$;

CREATE OR REPLACE FUNCTION public.is_monitor_member(p_monitor UUID, p_roles TEXT[] DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.api_monitors mon
    WHERE mon.id = p_monitor
      AND public.is_workspace_member(mon.organization_id, p_roles)
  )
$$;

REVOKE ALL ON FUNCTION public.current_clerk_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_workspace_member(UUID, TEXT[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_workspace_writer(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_workspace_admin(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.shares_workspace_with(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_monitor_member(UUID, TEXT[]) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.current_clerk_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_workspace_member(UUID, TEXT[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_workspace_writer(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_workspace_admin(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.shares_workspace_with(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_monitor_member(UUID, TEXT[]) TO authenticated;

-- ============================================================
-- Drop every policy so this migration is idempotent
-- ============================================================
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT schemaname, tablename, policyname FROM pg_policies WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

-- ============================================================
-- user_profiles
-- ============================================================
CREATE POLICY "profiles_select_own_or_coworker" ON public.user_profiles
  FOR SELECT TO authenticated
  USING (id = public.current_clerk_id() OR public.shares_workspace_with(id));

CREATE POLICY "profiles_insert_own" ON public.user_profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = public.current_clerk_id());

CREATE POLICY "profiles_update_own" ON public.user_profiles
  FOR UPDATE TO authenticated
  USING (id = public.current_clerk_id())
  WITH CHECK (id = public.current_clerk_id());

-- ============================================================
-- organizations (workspaces)
-- ============================================================
CREATE POLICY "workspaces_select_member" ON public.organizations
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(id));

CREATE POLICY "workspaces_update_admin" ON public.organizations
  FOR UPDATE TO authenticated
  USING (public.is_workspace_admin(id))
  WITH CHECK (public.is_workspace_admin(id));

CREATE POLICY "workspaces_delete_owner" ON public.organizations
  FOR DELETE TO authenticated
  USING (public.is_workspace_member(id, ARRAY['owner']));

-- Workspace creation goes through create_workspace(); a direct insert would allow
-- creating an organization without an owner membership, so it is not permitted.
CREATE POLICY "workspaces_no_direct_insert" ON public.organizations
  FOR INSERT TO authenticated
  WITH CHECK (false);

-- ============================================================
-- workspace_memberships
-- ============================================================
CREATE POLICY "memberships_select_member" ON public.workspace_memberships
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(organization_id));

CREATE POLICY "memberships_insert_admin" ON public.workspace_memberships
  FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_admin(organization_id));

CREATE POLICY "memberships_update_admin" ON public.workspace_memberships
  FOR UPDATE TO authenticated
  USING (public.is_workspace_admin(organization_id))
  WITH CHECK (public.is_workspace_admin(organization_id));

CREATE POLICY "memberships_delete_admin" ON public.workspace_memberships
  FOR DELETE TO authenticated
  USING (public.is_workspace_admin(organization_id));

-- ============================================================
-- api_monitors
-- ============================================================
CREATE POLICY "monitors_select_member" ON public.api_monitors
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(organization_id));

CREATE POLICY "monitors_insert_writer" ON public.api_monitors
  FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_writer(organization_id));

CREATE POLICY "monitors_update_writer" ON public.api_monitors
  FOR UPDATE TO authenticated
  USING (public.is_workspace_writer(organization_id))
  WITH CHECK (public.is_workspace_writer(organization_id));

CREATE POLICY "monitors_delete_writer" ON public.api_monitors
  FOR DELETE TO authenticated
  USING (public.is_workspace_writer(organization_id));

-- ============================================================
-- monitor_check_history (read-only for humans, written by the worker)
-- ============================================================
CREATE POLICY "checks_select_member" ON public.monitor_check_history
  FOR SELECT TO authenticated
  USING (public.is_monitor_member(monitor_id));

CREATE POLICY "checks_no_client_insert" ON public.monitor_check_history
  FOR INSERT TO authenticated
  WITH CHECK (false);

-- ============================================================
-- incidents
-- ============================================================
CREATE POLICY "incidents_select_member" ON public.incidents
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(organization_id));

CREATE POLICY "incidents_update_member" ON public.incidents
  FOR UPDATE TO authenticated
  USING (public.is_workspace_writer(organization_id))
  WITH CHECK (public.is_workspace_writer(organization_id));

CREATE POLICY "incidents_no_client_insert" ON public.incidents
  FOR INSERT TO authenticated
  WITH CHECK (false);

CREATE POLICY "incidents_no_client_delete" ON public.incidents
  FOR DELETE TO authenticated
  USING (false);

-- ============================================================
-- notification_preferences
-- ============================================================
CREATE POLICY "prefs_select_own" ON public.notification_preferences
  FOR SELECT TO authenticated
  USING (user_id = public.current_clerk_id());

CREATE POLICY "prefs_insert_own" ON public.notification_preferences
  FOR INSERT TO authenticated
  WITH CHECK (user_id = public.current_clerk_id());

CREATE POLICY "prefs_update_own" ON public.notification_preferences
  FOR UPDATE TO authenticated
  USING (user_id = public.current_clerk_id())
  WITH CHECK (user_id = public.current_clerk_id());

-- ============================================================
-- workspace_invitations
-- ============================================================
CREATE POLICY "invitations_select_admin" ON public.workspace_invitations
  FOR SELECT TO authenticated
  USING (public.is_workspace_admin(organization_id));

CREATE POLICY "invitations_delete_admin" ON public.workspace_invitations
  FOR DELETE TO authenticated
  USING (public.is_workspace_admin(organization_id));

-- Invitations are created/accepted only through SECURITY DEFINER functions.

-- ============================================================
-- status_pages
-- ============================================================
CREATE POLICY "status_pages_select_member" ON public.status_pages
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(organization_id));

CREATE POLICY "status_pages_insert_admin" ON public.status_pages
  FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_admin(organization_id));

CREATE POLICY "status_pages_update_admin" ON public.status_pages
  FOR UPDATE TO authenticated
  USING (public.is_workspace_admin(organization_id))
  WITH CHECK (public.is_workspace_admin(organization_id));

CREATE POLICY "status_pages_delete_admin" ON public.status_pages
  FOR DELETE TO authenticated
  USING (public.is_workspace_admin(organization_id));

CREATE POLICY "status_page_monitors_select_member" ON public.status_page_monitors
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.status_pages sp
    WHERE sp.id = status_page_monitors.status_page_id
      AND public.is_workspace_member(sp.organization_id)
  ));

CREATE POLICY "status_page_monitors_write_admin" ON public.status_page_monitors
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.status_pages sp
    WHERE sp.id = status_page_monitors.status_page_id
      AND public.is_workspace_admin(sp.organization_id)
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.status_pages sp
    WHERE sp.id = status_page_monitors.status_page_id
      AND public.is_workspace_admin(sp.organization_id)
  ));

-- ============================================================
-- alert history / queue (read-only for members; written by the worker)
-- ============================================================
CREATE POLICY "alert_history_select_member" ON public.alert_history
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(organization_id));

CREATE POLICY "alert_queue_select_member" ON public.alert_queue
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(organization_id));

-- ============================================================
-- audit_logs
-- ============================================================
CREATE POLICY "audit_select_admin" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (organization_id IS NOT NULL AND public.is_workspace_admin(organization_id));

-- ============================================================
-- monitor_secrets: intentionally has NO policy.
-- RLS is enabled and no policy grants access, so authenticated clients can never
-- read request headers, bodies or credentials. Definer RPCs write; the service
-- role worker reads.
-- ============================================================
COMMENT ON TABLE public.monitor_secrets IS
  'Monitor request headers/body/credentials. RLS enabled with no policies: only SECURITY DEFINER functions and the service role may access it.';

COMMIT;
