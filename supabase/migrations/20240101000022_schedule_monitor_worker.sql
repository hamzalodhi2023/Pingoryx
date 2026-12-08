-- Migration: 20240101000022_schedule_monitor_worker.sql
-- Description: Schedule the deployed monitor-worker Edge Function with pg_cron + pg_net.
--
-- Free-tier notes (documented, not hidden):
--   * pg_cron on Supabase supports second-level schedules, but every run costs one
--     execution and one Edge Function invocation. A 30-second schedule = 2,880
--     invocations/day (~86k/month), which is inside the free Edge Function quota.
--   * Supabase Edge Functions have a wall-clock limit; each invocation claims at most
--     25 monitors and checks them 5 at a time, so a large fleet needs a faster schedule
--     or a smaller per-run limit.
--
-- The cron credential is generated inside Postgres and stored in a locked table that
-- only the service role can read, so no secret is committed to the repository.

BEGIN;

-- ============================================================
-- Internal settings (worker-only secrets, never exposed through the API)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.internal_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.internal_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.internal_settings FROM PUBLIC;
REVOKE ALL ON TABLE public.internal_settings FROM anon, authenticated;
GRANT ALL ON TABLE public.internal_settings TO service_role;

-- gen_random_uuid() is core Postgres (strong RNG); pgcrypto is not on the default
-- search_path on Supabase, so it is not used here.
INSERT INTO public.internal_settings (key, value)
VALUES (
  'cron_secret',
  replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
)
ON CONFLICT (key) DO NOTHING;

-- ============================================================
-- Extensions: pg_cron and pg_net are pre-enabled on Supabase projects. This migration
-- does not create them, so it is safe to re-run and never fights the platform.
-- ============================================================
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA cron;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RAISE EXCEPTION 'pg_net could not be enabled';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE EXCEPTION 'pg_cron could not be enabled';
  END IF;
END;
$$;

-- ============================================================
-- Schedule: every 30 seconds (matches the minimum monitor interval).
-- ============================================================
DO $$
DECLARE
  v_job BIGINT;
BEGIN
  FOR v_job IN SELECT jobid FROM cron.job WHERE jobname = 'pingoryx-monitor-worker'
  LOOP
    PERFORM cron.unschedule(v_job);
  END LOOP;

  PERFORM cron.schedule(
    'pingoryx-monitor-worker',
    '30 seconds',
    $cron$
    SELECT net.http_post(
      url := 'https://bljyzvuozbewkirxfezp.supabase.co/functions/v1/monitor-worker/check-monitors',
      headers := jsonb_build_object(
        'content-type', 'application/json',
        'x-cron-secret', (SELECT value FROM public.internal_settings WHERE key = 'cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 25000
    );
    $cron$
  );
END;
$$;

COMMENT ON TABLE public.internal_settings IS 'Worker-only secrets. RLS enabled with no policies; service role only.';

COMMIT;
