-- Migration: 20240101_007_notification_preferences.sql
-- Description: Notification preferences per user

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  email_notifications BOOLEAN DEFAULT TRUE,
  sms_notifications BOOLEAN DEFAULT FALSE,
  webhook_notifications BOOLEAN DEFAULT FALSE,
  webhook_url TEXT,
  incident_severity_levels JSONB DEFAULT '["low","medium","high","critical"]',
  check_notifications BOOLEAN DEFAULT TRUE,
  quiet_hours_start TIMESTAMPTZ,
  quiet_hours_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS on notification_preferences
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

-- Index for user lookups (unique)
CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_preferences_user_id ON public.notification_preferences(user_id);

-- Comment on table
COMMENT ON TABLE public.notification_preferences IS 'User notification preferences for incidents and checks';