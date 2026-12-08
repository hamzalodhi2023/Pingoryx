-- Migration: 20240101_015_workspace_schema.sql
-- Description: Authoritative schema for Pingoryx workspaces (personal + organization).
--
-- WHY THIS MIGRATION EXISTS
-- The earlier migrations modelled users as `uuid` rows in `auth.users` (Supabase Auth).
-- Pingoryx authenticates with Clerk, whose user identifiers are strings such as
-- `user_2abc...`. `auth.uid()` casts the JWT `sub` claim to uuid, so with Clerk it is
-- always NULL and every policy in 008_rls_policies.sql denied access. `auth.uid()` also
-- cannot represent a Clerk id at all.
--
-- This migration (and 016-019) is the supported schema for Clerk + Supabase third-party
-- auth: identity columns are TEXT holding the Clerk user id and RLS reads
-- `auth.jwt() ->> 'sub'`.
--
-- Applying it to a database that already ran 001-014 upgrades the identity columns in
-- place (UUID -> TEXT) without dropping data. Applying it to a fresh database creates
-- everything. It is safe to re-run.

BEGIN;

-- ============================================================
-- 0. Remove legacy policies so identity columns can be retyped
-- ============================================================
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

-- ============================================================
-- 1. Organizations (= workspaces). A personal workspace is an
--    organization row with kind = 'personal' so that all existing
--    foreign keys, indexes and queries keep working unchanged.
-- ============================================================
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT,
  logo_url TEXT,
  kind TEXT NOT NULL DEFAULT 'organization',
  created_by TEXT,
  status TEXT DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'organization',
  ADD COLUMN IF NOT EXISTS created_by TEXT,
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organizations_kind_check') THEN
    ALTER TABLE public.organizations
      ADD CONSTRAINT organizations_kind_check CHECK (kind IN ('personal', 'organization'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organizations_status_check') THEN
    ALTER TABLE public.organizations
      ADD CONSTRAINT organizations_status_check CHECK (status IN ('active', 'archived', 'suspended'));
  END IF;
END $$;

-- ============================================================
-- 2. User profiles. `id` is the Clerk user id (text).
-- ============================================================
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL DEFAULT '',
  first_name TEXT,
  last_name TEXT,
  full_name TEXT,
  avatar_url TEXT,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  role TEXT DEFAULT 'owner',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 3. Workspace memberships
-- ============================================================
CREATE TABLE IF NOT EXISTS public.workspace_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  status TEXT DEFAULT 'active',
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  left_at TIMESTAMPTZ
);

-- ============================================================
-- 4. API monitors
-- ============================================================
CREATE TABLE IF NOT EXISTS public.api_monitors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  url TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'GET',
  expected_status_code INTEGER DEFAULT 200,
  timeout_seconds INTEGER DEFAULT 10,
  check_interval INTEGER DEFAULT 300,
  response_assertions JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN DEFAULT TRUE,
  last_check TIMESTAMPTZ,
  next_check TIMESTAMPTZ,
  consecutive_failures INTEGER DEFAULT 0,
  consecutive_successes INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 5. Monitor check history
-- ============================================================
CREATE TABLE IF NOT EXISTS public.monitor_check_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id UUID NOT NULL REFERENCES public.api_monitors(id) ON DELETE CASCADE,
  check_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status_code INTEGER,
  response_time_ms INTEGER,
  status TEXT DEFAULT 'up',
  error_message TEXT,
  latency_warning BOOLEAN DEFAULT FALSE,
  success BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 6. Incidents
-- ============================================================
CREATE TABLE IF NOT EXISTS public.incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id UUID NOT NULL REFERENCES public.api_monitors(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  severity TEXT DEFAULT 'medium',
  status TEXT DEFAULT 'open',
  detected_at TIMESTAMPTZ DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  resolved_by TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 7. Notification preferences
-- ============================================================
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  email_notifications BOOLEAN DEFAULT TRUE,
  notify_on_down BOOLEAN DEFAULT TRUE,
  notify_on_recovery BOOLEAN DEFAULT TRUE,
  notify_on_incident_update BOOLEAN DEFAULT TRUE,
  alert_email TEXT,
  webhook_notifications BOOLEAN DEFAULT FALSE,
  webhook_url TEXT,
  check_notifications BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 8. Workspace invitations (email + link, no paid service)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.workspace_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  -- 64 hex chars from two v4 UUIDs: no pgcrypto extension needed.
  token TEXT NOT NULL UNIQUE DEFAULT (
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
  ),
  status TEXT NOT NULL DEFAULT 'pending',
  invited_by TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '14 days',
  accepted_at TIMESTAMPTZ
);

-- ============================================================
-- 9. Monitor secrets. Kept out of api_monitors on purpose so that
--    request headers / auth credentials can never be returned by a
--    normal PostgREST select. No RLS policy grants access to
--    authenticated: only SECURITY DEFINER RPCs (write) and the
--    service role worker (read) can touch this table.
-- ============================================================
CREATE TABLE IF NOT EXISTS public.monitor_secrets (
  monitor_id UUID PRIMARY KEY REFERENCES public.api_monitors(id) ON DELETE CASCADE,
  headers JSONB NOT NULL DEFAULT '{}'::jsonb,
  request_body TEXT,
  auth_type TEXT NOT NULL DEFAULT 'none',
  auth_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.monitor_secrets ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 10. Status pages
-- ============================================================
CREATE TABLE IF NOT EXISTS public.status_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.status_page_monitors (
  status_page_id UUID NOT NULL REFERENCES public.status_pages(id) ON DELETE CASCADE,
  monitor_id UUID NOT NULL REFERENCES public.api_monitors(id) ON DELETE CASCADE,
  PRIMARY KEY (status_page_id, monitor_id)
);

-- ============================================================
-- 11. Alert queue + delivery history
-- ============================================================
CREATE TABLE IF NOT EXISTS public.alert_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  monitor_id UUID REFERENCES public.api_monitors(id) ON DELETE CASCADE,
  incident_id UUID REFERENCES public.incidents(id) ON DELETE SET NULL,
  event TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.alert_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  monitor_id UUID REFERENCES public.api_monitors(id) ON DELETE SET NULL,
  channel TEXT NOT NULL,
  event TEXT NOT NULL,
  destination TEXT,
  status TEXT NOT NULL,
  error TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 12. Audit log
-- ============================================================
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id UUID,
  old_data JSONB,
  new_data JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 13. Upgrade legacy UUID identity columns to TEXT (Clerk ids)
-- ============================================================
DO $$
DECLARE
  v_table TEXT;
  v_col TEXT;
  v_default TEXT;
BEGIN
  -- Dependents first, user_profiles last: altering user_profiles.id requires that no
  -- foreign key from another table still references it.
  FOR v_table, v_col IN
    SELECT * FROM (VALUES
      ('workspace_memberships', 'user_id'),
      ('incidents', 'resolved_by'),
      ('notification_preferences', 'user_id'),
      ('audit_logs', 'user_id'),
      ('user_profiles', 'id')
    ) AS t(tbl, col)
  LOOP
    -- Drop any FK that points at auth.users (legacy Supabase Auth identity).
    DECLARE
      c RECORD;
    BEGIN
      FOR c IN
        SELECT con.conname, con.conrelid::regclass::text AS tbl
        FROM pg_constraint con
        WHERE con.contype = 'f'
          AND con.conrelid = format('public.%I', v_table)::regclass
          AND (
            con.confrelid = 'public.user_profiles'::regclass
            OR con.confrelid = (
              SELECT c2.oid FROM pg_class c2
              JOIN pg_namespace n2 ON n2.oid = c2.relnamespace
              WHERE n2.nspname = 'auth' AND c2.relname = 'users'
            )
          )
      LOOP
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', c.tbl, c.conname);
      END LOOP;
    EXCEPTION WHEN undefined_table THEN NULL;
    END;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = v_table
        AND column_name = v_col AND data_type = 'uuid'
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I DROP DEFAULT', v_table, v_col);
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I TYPE text USING %I::text', v_table, v_col, v_col);
      RAISE NOTICE 'Converted %.% to text', v_table, v_col;
    END IF;
  END LOOP;
END $$;

-- New profile columns (legacy databases)
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS first_name TEXT,
  ADD COLUMN IF NOT EXISTS last_name TEXT;
ALTER TABLE public.user_profiles ALTER COLUMN email SET DEFAULT '';

ALTER TABLE public.api_monitors
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS response_assertions JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS notify_on_down BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS notify_on_recovery BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS notify_on_incident_update BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS alert_email TEXT;

-- ============================================================
-- 14. Constraints and indexes
-- ============================================================
CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_memberships_user_org
  ON public.workspace_memberships(user_id, organization_id);
CREATE INDEX IF NOT EXISTS idx_workspace_memberships_user_id ON public.workspace_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_workspace_memberships_organization_id ON public.workspace_memberships(organization_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_profiles_email ON public.user_profiles(lower(email)) WHERE email <> '';
CREATE INDEX IF NOT EXISTS idx_user_profiles_organization_id ON public.user_profiles(organization_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_slug ON public.organizations(slug);
CREATE INDEX IF NOT EXISTS idx_organizations_kind ON public.organizations(kind);

CREATE INDEX IF NOT EXISTS idx_api_monitors_organization_id ON public.api_monitors(organization_id);
CREATE INDEX IF NOT EXISTS idx_api_monitors_is_active ON public.api_monitors(is_active);
CREATE INDEX IF NOT EXISTS idx_api_monitors_next_check ON public.api_monitors(next_check) WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_monitor_check_history_monitor_check_at
  ON public.monitor_check_history(monitor_id, check_at DESC);
CREATE INDEX IF NOT EXISTS idx_monitor_check_history_check_at ON public.monitor_check_history(check_at DESC);

CREATE INDEX IF NOT EXISTS idx_incidents_organization_id ON public.incidents(organization_id);
CREATE INDEX IF NOT EXISTS idx_incidents_monitor_status ON public.incidents(monitor_id, status);
CREATE INDEX IF NOT EXISTS idx_incidents_detected_at ON public.incidents(detected_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_preferences_user_id
  ON public.notification_preferences(user_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_status_pages_slug ON public.status_pages(slug);
CREATE INDEX IF NOT EXISTS idx_status_pages_organization_id ON public.status_pages(organization_id);

CREATE INDEX IF NOT EXISTS idx_workspace_invitations_email ON public.workspace_invitations(lower(email));
CREATE INDEX IF NOT EXISTS idx_workspace_invitations_organization_id ON public.workspace_invitations(organization_id);

CREATE INDEX IF NOT EXISTS idx_alert_queue_unprocessed ON public.alert_queue(created_at) WHERE processed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_alert_history_organization_id ON public.alert_history(organization_id, created_at DESC);

-- One personal workspace per user
CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_one_personal_per_user
  ON public.organizations(created_by)
  WHERE kind = 'personal';

-- ============================================================
-- 15. updated_at trigger
-- ============================================================
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'user_profiles', 'organizations', 'api_monitors', 'incidents',
    'notification_preferences', 'status_pages', 'monitor_secrets'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trigger_%s_updated_at ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER trigger_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at()',
      t, t
    );
  END LOOP;
END $$;

-- ============================================================
-- 16. RLS enabled everywhere (policies live in 016)
-- ============================================================
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'user_profiles', 'organizations', 'workspace_memberships', 'api_monitors',
    'monitor_check_history', 'incidents', 'notification_preferences',
    'workspace_invitations', 'status_pages', 'status_page_monitors',
    'alert_queue', 'alert_history', 'audit_logs', 'monitor_secrets'
  ]
  LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = t) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    END IF;
  END LOOP;
END $$;

-- Role grants. RLS still decides which rows are visible.
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
REVOKE ALL ON public.monitor_secrets FROM authenticated;

COMMIT;
