-- Migration: 20240101_009_clerk_integration.sql
-- Description: Supabase + Clerk third-party authentication integration
-- 
-- This migration sets up the integration between Clerk authentication
-- and Supabase's Row Level Security.
--
-- IMPORTANT: To complete the integration, you must:
-- 1. In Supabase Dashboard: Go to Authentication > Providers > Third-party Auth
-- 2. Add Clerk as a third-party provider
-- 3. Configure the Clerk Frontend API URL and Secret Key
-- 4. Set the JWT issuer to your Clerk instance URL (e.g., https://your-clerk-instance.clerk.accounts.dev)
-- 5. Set the JWT audience to your Clerk application ID

-- ============================================================
-- Clerk JWT Verification Function
-- ============================================================

-- Function to extract Clerk user ID from JWT
-- This function is used by RLS policies to get the authenticated user's ID
-- when using Clerk as the third-party auth provider.
--
-- When Clerk is integrated with Supabase, the auth.uid() function
-- will automatically return the Clerk user ID from the JWT.
-- This function provides a fallback for custom scenarios.

CREATE OR REPLACE FUNCTION public.get_clerk_user_id()
RETURNS TEXT AS $$
BEGIN
  -- With Clerk integration, auth.uid() returns the Clerk user ID
  -- This function is a helper for any custom logic needed
  RETURN auth.uid()::TEXT;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute to authenticated users
GRANT EXECUTE ON public.get_clerk_user_id TO authenticated;

-- ============================================================
-- Sync Clerk users to Supabase auth.users (optional)
-- ============================================================

-- This function creates a Supabase auth user record from Clerk data
-- Can be called from a webhook or edge function when a new Clerk user signs up
CREATE OR REPLACE FUNCTION public.handle_new_clerk_user()
RETURNS TRIGGER AS $$
BEGIN
  -- This is a trigger function that can be used to sync Clerk users
  -- to Supabase auth.users when using a custom approach
  -- With third-party auth, this is typically handled automatically
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================
-- User Profile Creation Trigger
-- ============================================================

-- Function to automatically create user profile when a new user signs up
-- This function is called when a new row is inserted into auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.user_profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    NEW.raw_user_meta_data->>'full_name',
    'member'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to create user profile on new user signup
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- Security Notes
-- ============================================================
--
-- 1. Never store Clerk secret keys in the database
-- 2. Always use RLS policies to enforce access control
-- 3. The auth.uid() function returns the Clerk user ID when using
--    third-party authentication integration
-- 4. All user-facing tables have RLS enabled
-- 5. Service-role key should only be used in edge functions
--    and never exposed to the frontend
--
-- ============================================================
-- Comment
-- ============================================================
COMMENT ON FUNCTION public.get_clerk_user_id() IS 'Returns the Clerk user ID from the current auth context';