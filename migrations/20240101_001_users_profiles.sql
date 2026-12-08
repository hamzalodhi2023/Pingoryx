-- Migration: 20240101_001_users_profiles.sql
-- Description: User profiles table extending Supabase auth.users
-- Note: This migration assumes Supabase auth.users exists.
-- We extend the built-in auth with additional profile data.

-- Create user profiles table linked to auth.users
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  avatar_url TEXT,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  role IN ('owner', 'admin', 'member', 'viewer') DEFAULT 'member',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS on user_profiles
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

-- Index for organization lookups
CREATE INDEX IF NOT EXISTS idx_user_profiles_organization_id ON public.user_profiles(organization_id);

-- Index for role lookups
CREATE INDEX IF NOT EXISTS idx_user_profiles_role ON public.user_profiles(role);

-- Comment on table
COMMENT ON TABLE public.user_profiles IS 'Extended user profile data linked to Supabase auth.users';