-- Migration: 20240101_020_leave_workspace.sql
-- Description: Let a member leave a workspace without breaking owner protection.
--
-- A plain member cannot delete their own membership under the RLS policies (member
-- management is admin-only), so leaving is exposed as a definer function that can only
-- remove the caller's own membership. Personal workspaces owned by the caller are
-- deleted instead, which cascades to their monitors, checks and incidents.
--
-- Deleting a personal workspace cascades into workspace_memberships, which would trip
-- guard_last_owner(): the workspace is going away, so its last owner is not "lost".
-- The purge queue below is the narrowly scoped escape hatch for that one case. It has
-- no grants for anon/authenticated and RLS enabled with no policies, so only the
-- SECURITY DEFINER functions in this file (running as the table owner) can write it.

BEGIN;

-- ============================================================
-- 1. Purge queue (workspace ids that are being deleted on purpose)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.workspace_purge_queue (
  organization_id UUID PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.workspace_purge_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.workspace_purge_queue FROM PUBLIC;
REVOKE ALL ON TABLE public.workspace_purge_queue FROM anon, authenticated;

-- ============================================================
-- 2. Owner guard ignores memberships of a workspace being purged
-- ============================================================
CREATE OR REPLACE FUNCTION public.guard_last_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- A workspace that is being deleted takes its memberships with it; requiring an
  -- owner there would make deletion impossible.
  IF EXISTS (
    SELECT 1 FROM public.workspace_purge_queue q
    WHERE q.organization_id = OLD.organization_id
  ) THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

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
-- 3. leave_workspace
-- ============================================================
CREATE OR REPLACE FUNCTION public.leave_workspace(p_workspace UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid TEXT := public.current_clerk_id();
  v_org public.organizations;
  v_membership public.workspace_memberships;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_org FROM public.organizations WHERE id = p_workspace;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workspace not found';
  END IF;

  SELECT * INTO v_membership
  FROM public.workspace_memberships
  WHERE organization_id = p_workspace AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You are not a member of this workspace';
  END IF;

  -- A personal workspace belongs to exactly one person: leaving deletes it.
  IF v_org.kind = 'personal' AND v_org.created_by = v_uid THEN
    INSERT INTO public.workspace_purge_queue (organization_id)
    VALUES (p_workspace)
    ON CONFLICT (organization_id) DO NOTHING;

    DELETE FROM public.organizations WHERE id = p_workspace;

    DELETE FROM public.workspace_purge_queue WHERE organization_id = p_workspace;
    RETURN;
  END IF;

  IF v_membership.role = 'owner' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.workspace_memberships m
      WHERE m.organization_id = p_workspace
        AND m.role = 'owner'
        AND m.status = 'active'
        AND m.id <> v_membership.id
    ) THEN
      RAISE EXCEPTION 'Promote another owner before leaving this workspace';
    END IF;
  END IF;

  DELETE FROM public.workspace_memberships WHERE id = v_membership.id;
END;
$$;

REVOKE ALL ON FUNCTION public.leave_workspace(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.leave_workspace(UUID) TO authenticated;

COMMIT;
