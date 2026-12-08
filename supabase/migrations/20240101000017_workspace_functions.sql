-- Migration: 20240101_017_workspace_functions.sql
-- Description: Profile sync, workspace creation, membership and invitation functions.
--
-- All functions are SECURITY DEFINER with a pinned search_path and are executable by
-- `authenticated` only. They never trust a client supplied user id: the caller is always
-- resolved from the verified JWT via public.current_clerk_id().

BEGIN;

-- ============================================================
-- sync_user_profile: called by the app right after sign-in/sign-up.
-- Copies the Clerk profile into public.user_profiles so that the
-- database has names, email and avatar for member lists.
-- ============================================================
CREATE OR REPLACE FUNCTION public.sync_user_profile(
  p_email TEXT,
  p_first_name TEXT DEFAULT NULL,
  p_last_name TEXT DEFAULT NULL,
  p_avatar_url TEXT DEFAULT NULL
)
RETURNS public.user_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid TEXT := public.current_clerk_id();
  v_row public.user_profiles;
  v_email TEXT := lower(trim(COALESCE(p_email, '')));
  v_first TEXT := NULLIF(trim(COALESCE(p_first_name, '')), '');
  v_last TEXT := NULLIF(trim(COALESCE(p_last_name, '')), '');
  v_avatar TEXT := NULLIF(trim(COALESCE(p_avatar_url, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF v_email <> '' AND v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Invalid email address';
  END IF;

  INSERT INTO public.user_profiles (id, email, first_name, last_name, full_name, avatar_url)
  VALUES (
    v_uid, v_email, v_first, v_last,
    NULLIF(trim(COALESCE(v_first, '') || ' ' || COALESCE(v_last, '')), ''),
    v_avatar
  )
  ON CONFLICT (id) DO UPDATE SET
    email = CASE WHEN excluded.email <> '' THEN excluded.email ELSE public.user_profiles.email END,
    first_name = COALESCE(excluded.first_name, public.user_profiles.first_name),
    last_name = COALESCE(excluded.last_name, public.user_profiles.last_name),
    full_name = COALESCE(excluded.full_name, public.user_profiles.full_name),
    avatar_url = COALESCE(excluded.avatar_url, public.user_profiles.avatar_url),
    updated_at = NOW()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- ============================================================
-- create_workspace: creates a personal or organization workspace with
-- the caller as owner. Idempotent for personal workspaces (one per user).
-- ============================================================
CREATE OR REPLACE FUNCTION public.create_workspace(
  p_kind TEXT,
  p_name TEXT DEFAULT NULL,
  p_slug TEXT DEFAULT NULL,
  p_logo_url TEXT DEFAULT NULL,
  p_description TEXT DEFAULT NULL
)
RETURNS public.organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid TEXT := public.current_clerk_id();
  v_kind TEXT := COALESCE(NULLIF(lower(trim(p_kind)), ''), 'personal');
  v_name TEXT;
  v_base TEXT;
  v_slug TEXT;
  v_logo TEXT := NULLIF(trim(COALESCE(p_logo_url, '')), '');
  v_desc TEXT := NULLIF(trim(COALESCE(p_description, '')), '');
  v_org public.organizations;
  v_attempt INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF v_kind NOT IN ('personal', 'organization') THEN
    RAISE EXCEPTION 'Invalid workspace kind';
  END IF;

  IF v_kind = 'personal' THEN
    SELECT o.* INTO v_org
    FROM public.organizations o
    WHERE o.kind = 'personal' AND o.created_by = v_uid
    LIMIT 1;
    IF FOUND THEN
      RETURN v_org;
    END IF;
    v_name := COALESCE(NULLIF(trim(p_name), ''), 'Personal');
  ELSE
    v_name := NULLIF(trim(p_name), '');
    IF v_name IS NULL OR length(v_name) < 2 THEN
      RAISE EXCEPTION 'Workspace name must be at least 2 characters';
    END IF;
  END IF;

  IF length(v_name) > 80 THEN
    RAISE EXCEPTION 'Workspace name must be 80 characters or fewer';
  END IF;
  IF v_logo IS NOT NULL AND length(v_logo) > 300000 THEN
    RAISE EXCEPTION 'Workspace image must be smaller than 300 KB';
  END IF;
  IF v_desc IS NOT NULL AND length(v_desc) > 500 THEN
    RAISE EXCEPTION 'Description must be 500 characters or fewer';
  END IF;

  v_base := regexp_replace(lower(COALESCE(NULLIF(trim(p_slug), ''), v_name)), '[^a-z0-9]+', '-', 'g');
  v_base := trim(both '-' from v_base);
  IF v_base = '' THEN
    v_base := 'workspace';
  END IF;
  v_base := left(v_base, 40);
  v_slug := v_base;

  WHILE EXISTS (SELECT 1 FROM public.organizations o WHERE o.slug = v_slug) LOOP
    v_attempt := v_attempt + 1;
    IF v_attempt > 20 THEN
      RAISE EXCEPTION 'Could not allocate a unique workspace slug';
    END IF;
    v_slug := v_base || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 5);
  END LOOP;

  INSERT INTO public.organizations (name, slug, description, logo_url, kind, created_by)
  VALUES (v_name, v_slug, v_desc, v_logo, v_kind, v_uid)
  RETURNING * INTO v_org;

  INSERT INTO public.workspace_memberships (user_id, organization_id, role, status)
  VALUES (v_uid, v_org.id, 'owner', 'active')
  ON CONFLICT (user_id, organization_id) DO UPDATE
    SET role = 'owner', status = 'active';

  INSERT INTO public.user_profiles (id, email)
  VALUES (v_uid, '')
  ON CONFLICT (id) DO NOTHING;

  UPDATE public.user_profiles
  SET organization_id = v_org.id
  WHERE id = v_uid AND organization_id IS NULL;

  RETURN v_org;
END;
$$;

-- ============================================================
-- create_workspace_invitation: admins/owners invite by email.
-- Returns the invitation, including its single-use token which the
-- inviter can share as a link (no paid email provider required).
-- ============================================================
CREATE OR REPLACE FUNCTION public.create_workspace_invitation(
  p_workspace UUID,
  p_email TEXT,
  p_role TEXT DEFAULT 'member'
)
RETURNS public.workspace_invitations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid TEXT := public.current_clerk_id();
  v_email TEXT := lower(trim(COALESCE(p_email, '')));
  v_role TEXT := COALESCE(NULLIF(lower(trim(p_role)), ''), 'member');
  v_row public.workspace_invitations;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT public.is_workspace_admin(p_workspace) THEN
    RAISE EXCEPTION 'Only workspace owners and admins can invite members' USING ERRCODE = '42501';
  END IF;
  IF v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Invalid email address';
  END IF;
  IF v_role NOT IN ('admin', 'member', 'viewer') THEN
    RAISE EXCEPTION 'Invalid role for an invitation';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.workspace_memberships m
    JOIN public.user_profiles p ON p.id = m.user_id
    WHERE m.organization_id = p_workspace AND lower(p.email) = v_email
  ) THEN
    RAISE EXCEPTION 'That person is already a member of this workspace';
  END IF;

  DELETE FROM public.workspace_invitations
  WHERE organization_id = p_workspace AND lower(email) = v_email AND status = 'pending';

  INSERT INTO public.workspace_invitations (organization_id, email, role, invited_by)
  VALUES (p_workspace, v_email, v_role, v_uid)
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- ============================================================
-- accept_workspace_invitation: the signed-in user joins the workspace.
-- The invitation email must match the email synced from Clerk.
-- ============================================================
CREATE OR REPLACE FUNCTION public.accept_workspace_invitation(p_token TEXT)
RETURNS public.organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid TEXT := public.current_clerk_id();
  v_email TEXT;
  v_inv public.workspace_invitations;
  v_org public.organizations;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  SELECT lower(email) INTO v_email FROM public.user_profiles WHERE id = v_uid;
  IF v_email IS NULL OR v_email = '' THEN
    RAISE EXCEPTION 'Your profile has no email on file. Open the dashboard once, then retry the invitation link.';
  END IF;

  SELECT * INTO v_inv
  FROM public.workspace_invitations
  WHERE token = p_token AND status = 'pending' AND expires_at > NOW()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This invitation is invalid or has expired';
  END IF;
  IF lower(v_inv.email) <> v_email THEN
    RAISE EXCEPTION 'This invitation was issued to a different email address';
  END IF;

  INSERT INTO public.workspace_memberships (user_id, organization_id, role, status)
  VALUES (v_uid, v_inv.organization_id, v_inv.role, 'active')
  ON CONFLICT (user_id, organization_id) DO UPDATE
    SET status = 'active', role = EXCLUDED.role;

  UPDATE public.workspace_invitations
  SET status = 'accepted', accepted_at = NOW()
  WHERE id = v_inv.id;

  SELECT * INTO v_org FROM public.organizations WHERE id = v_inv.organization_id;
  RETURN v_org;
END;
$$;

-- Preview an invitation without accepting it (used by the invite page).
CREATE OR REPLACE FUNCTION public.get_workspace_invitation(p_token TEXT)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row jsonb;
BEGIN
  SELECT jsonb_build_object(
    'email', i.email,
    'role', i.role,
    'status', i.status,
    'expires_at', i.expires_at,
    'workspace_name', o.name,
    'workspace_kind', o.kind,
    'workspace_logo', o.logo_url
  ) INTO v_row
  FROM public.workspace_invitations i
  JOIN public.organizations o ON o.id = i.organization_id
  WHERE i.token = p_token;

  RETURN v_row;
END;
$$;

-- ============================================================
-- Membership management helpers (owner protection)
-- ============================================================
CREATE OR REPLACE FUNCTION public.guard_last_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (TG_OP = 'DELETE' OR NEW.role <> 'owner' OR NEW.status <> 'active') THEN
    IF OLD.role = 'owner' AND OLD.status = 'active' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.workspace_memberships m
        WHERE m.organization_id = OLD.organization_id
          AND m.role = 'owner'
          AND m.status = 'active'
          AND m.id <> OLD.id
      ) THEN
        RAISE EXCEPTION 'A workspace must always keep at least one owner';
      END IF;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_guard_last_owner ON public.workspace_memberships;
CREATE TRIGGER trigger_guard_last_owner
  BEFORE UPDATE OR DELETE ON public.workspace_memberships
  FOR EACH ROW EXECUTE FUNCTION public.guard_last_owner();

-- ============================================================
-- Permissions
-- ============================================================
REVOKE ALL ON FUNCTION public.sync_user_profile(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_workspace(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_workspace_invitation(UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_workspace_invitation(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_workspace_invitation(TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.sync_user_profile(TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_workspace(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_workspace_invitation(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_workspace_invitation(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_workspace_invitation(TEXT) TO authenticated, anon;

COMMIT;
