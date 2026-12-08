# Pingoryx setup and deployment

Everything here runs on free tiers: Supabase (database + edge functions + pg_cron),
Clerk (authentication), Vite/React and Resend's free email tier (3,000 emails/month,
100/day, no card). Webhook alerts work without any email provider.

## 1. Environment variables

The frontend reads the repository-root `.env.local` (Vite is configured with
`envDir: '..'`). Copy `.env.example` and fill in:

| Variable | Where it is used | Safe in the browser |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | frontend | yes |
| `VITE_SUPABASE_ANON_KEY` | frontend (anon key only) | yes |
| `VITE_CLERK_PUBLISHABLE_KEY` | frontend | yes |

Edge function secrets (set with `supabase secrets set`, never in a `VITE_` variable and
never in git):

| Variable | Purpose |
| --- | --- |
| `CRON_SECRET` | shared secret the scheduler sends as `x-cron-secret` |
| `RESEND_API_KEY` | required for email alerts; Resend API key (free tier) |
| `ALERT_FROM_EMAIL` | required for email alerts; sender, e.g. `Pingoryx <onboarding@resend.dev>` |
| `APP_BASE_URL` | public frontend URL used for Dashboard / monitor / incident links in emails |
| `ALERT_TEST_TO` | optional default recipient for the `test-email` route |

The service role key is provided to edge functions by Supabase itself as
`SUPABASE_SERVICE_ROLE_KEY`. It must never appear in the frontend, in `.env.local` as a
`VITE_` variable, or in this repository.

## 2. Clerk + Supabase authentication

Supabase verifies Clerk's session token itself; there is no Supabase Auth user table in
play. Policies read the Clerk user id from `auth.jwt() ->> 'sub'`, which is text.

One-time dashboard steps. Both are required; the CLI's `config push` does not cover
`auth.third_party.clerk` (verified: `supabase config diff` ignores the section), so this
must be done in the dashboards.

1. Clerk Dashboard → <https://dashboard.clerk.com/setup/supabase> → **Activate**. This
   adds the `"role": "authenticated"` claim to session tokens and shows the Clerk
   domain. Manually: **Sessions → Customize session token** → add `{"role": "authenticated"}`.
2. Supabase Dashboard → **Authentication → Sign In / Providers → Third-Party Auth** →
   **Add provider → Clerk** → domain **without** a scheme and **without** a trailing
   slash, for this project: `sure-elk-3452.clerk.accounts.dev`.

Without step 2 every authenticated request fails with HTTP 401
`PGRST301 / "No suitable key or wrong key type"`, because PostgREST has no Clerk JWKS to
verify the token against. The app now recognises that code and lists these two steps.

Verify the pull-from-CLI view of the setting:

```bash
cd /tmp && mkdir cfgcheck && cd cfgcheck && supabase init --yes
supabase link --project-ref <ref> && supabase config pull
sed -n '/\[auth.third_party.clerk\]/,+3p' supabase/config.toml   # enabled = true
```

`sub` from the Clerk session token is what every RLS policy compares against; the token
is the default session token (no JWT template), so `auth.jwt() ->> 'sub'` is the Clerk
user id.

## 3. Database migrations

The authoritative schema is `migrations/20240101_015…021`. Migrations `001…014` are the
legacy files kept for history; they are broken (`001` references `organizations` before
`002` creates it, `014` comments a table that does not exist) and must not be applied.

Migrations `015…023` are applied to the linked Supabase project (`bljyzvuozbewkirxfezp`).
The CLI only reads `supabase/migrations` and needs 14-digit versions, so that directory
holds copies named `20240101000015_…` through `20240101000023_…`. **When adding a
migration, add it in both places** (`migrations/20240101_024_x.sql` and
`supabase/migrations/20240101000024_x.sql`) and push:

```bash
npx supabase db push --linked --yes
```

The copy step is not cosmetic: `db push` refuses to run when remote versions are missing
locally, and applying the legacy `001…014` files would break the schema.

`supabase link --project-ref <ref>` needs only the CLI login (`supabase login`); `db push`
uses a short-lived login role, so no database password has to be stored.

Local verification (no cloud needed): apply `015…021` to a scratch PostgreSQL database
that stubs `auth.jwt()` and then run the RLS assertions. The schema is written to be
idempotent, so re-running the files is safe.

## 4. Monitoring worker

Already deployed and scheduled on the linked project:

```bash
npx supabase functions deploy monitor-worker \
  --project-ref bljyzvuozbewkirxfezp --no-verify-jwt
```

`--no-verify-jwt` is required because the scheduler does not send a Supabase JWT; the
worker authenticates every call itself with a shared cron secret.

Scheduling lives in migration `022` and needs no manual step. It creates a cron job
`pingoryx-monitor-worker` that POSTs to
`/functions/v1/monitor-worker/check-monitors` **every 30 seconds** via `pg_net`. The cron
secret is generated inside Postgres and stored in `public.internal_settings` (RLS on, no
policies, service role only), so it never appears in the repository or in project env
files. The worker compares the `x-cron-secret` header with that row, or with an optional
`CRON_SECRET` function secret.

Inspect the schedule and its runs from a terminal:

```bash
npx supabase db query --linked \
  "select jobname, schedule, active from cron.job;"
npx supabase db query --linked \
  "select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;"
npx supabase db query --linked \
  "select check_at, status, status_code, response_time_ms from public.monitor_check_history order by check_at desc limit 5;"
```

The worker also accepts a `SUPABASE_SERVICE_ROLE_KEY` bearer token (used when invoking it
manually), leases due checks so two runs cannot check the same monitor twice, revalidates
every redirect hop against the SSRF guard, caps responses at 128 KB, and drains the alert
queue to webhooks and (when configured) email. Alerts are leased atomically by
`claim_pending_alerts` (migration 023), so overlapping cron runs cannot deliver the same
email twice, and a unique index allows only one `down` and one `recovered` alert per
incident.

### Email alerts (free)

Email is delivered through Resend's HTTP API from the worker; the key never reaches the
browser. Every alert includes a responsive branded HTML body and a plain-text fallback,
with the monitor name, endpoint, method, status/reason, response time, incident details
and workspace-scoped Dashboard / monitor / incident links.

Required secrets: `RESEND_API_KEY` and `ALERT_FROM_EMAIL`. `APP_BASE_URL` is required for
links to point at your deployment. If the email secrets are missing, the worker logs the
exact missing variable names and email-only alerts stay pending (the claim expires after
five minutes) so they are not lost; after seven days an unconfigured alert is closed with
an explicit reason in `alert_history`.

1. Create a free Resend account at <https://resend.com> (no card) and an API key with
   **Sending access** at <https://resend.com/api-keys>. Use the email address that should
   receive alerts: until a domain is verified, Resend's shared `onboarding@resend.dev`
   sender only delivers to that address.
2. Store the key as an Edge Function secret (never in `.env.local`, never in git):

   ```bash
   npx supabase secrets set RESEND_API_KEY=re_... \
     "ALERT_FROM_EMAIL=Pingoryx <onboarding@resend.dev>" \
     APP_BASE_URL=https://your-app.example.com \
     --project-ref bljyzvuozbewkirxfezp
   npx supabase functions deploy monitor-worker \
     --project-ref bljyzvuozbewkirxfezp --no-verify-jwt
   ```

3. Verify configuration and delivery. The worker requires `x-cron-secret`, which lives in
   `internal_settings`; the query below reads it inside Postgres so it is never printed or
   committed. `pg_net` sends the request asynchronously and stores the response:

   ```bash
   npx supabase db query --linked "select net.http_post(
     url := 'https://bljyzvuozbewkirxfezp.supabase.co/functions/v1/monitor-worker/email-status',
     headers := jsonb_build_object('content-type','application/json',
       'x-cron-secret',(select value from public.internal_settings where key='cron_secret')),
     body := '{}'::jsonb);"
   npx supabase db query --linked "select status_code, content from net._http_response order by created desc limit 1;"

   npx supabase db query --linked "select net.http_post(
     url := 'https://bljyzvuozbewkirxfezp.supabase.co/functions/v1/monitor-worker/test-email',
     headers := jsonb_build_object('content-type','application/json',
       'x-cron-secret',(select value from public.internal_settings where key='cron_secret')),
     body := jsonb_build_object('to','you@example.com'));"
   npx supabase db query --linked "select status_code, content from net._http_response order by created desc limit 1;"
   ```

   `email-status` returns `configured: true`, the masked sender, `app_base_url` and the
   exact `required_secrets` list. `test-email` renders the real DOWN template (with a
   sample incident and `api_key=[redacted]` URL) and returns the Resend message id on
   success, or Resend's exact error (invalid key, unverified domain, test-domain
   recipient restriction, quota exceeded) on failure. A 200 from the worker alone is
   *not* proof of delivery — check the inbox and Resend → Logs.

4. To send to arbitrary recipients, verify a domain in Resend → Domains and change
   `ALERT_FROM_EMAIL` to an address at that domain. The free tier still applies.

Known free-tier limits: 3,000 emails/month and 100/day (UTC reset, sent and received
emails both count, each recipient counts separately), 3 domains, 30-day log retention,
10 requests/second. Resend returns `429 daily_quota_exceeded` or
`monthly_quota_exceeded`; the worker treats 429/5xx as retryable and retries the alert
up to the existing three-attempt limit, recording the exact provider message in
`alert_history`. Non-retryable 4xx errors (invalid key, unverified domain) are surfaced
with a configuration hint.

## 5. Local development

```bash
npm install
npm --prefix frontend install
npm run dev      # http://127.0.0.1:5173
npm run build    # typecheck + production bundle
npm test         # schema and validation tests
```

## 6. Known free-tier limits

- The scheduler runs every 30 seconds, which matches the minimum monitor interval. Each
  run consumes one Edge Function invocation: ~2,880/day, about 86k/month, inside the free
  plan's invocation quota. A 30-second interval is best-effort: a slow or cold-starting
  invocation delays the next check, so expect occasional gaps of a few seconds.
- Each invocation claims at most 25 due monitors and checks them 5 at a time; a larger
  fleet needs a faster schedule or a smaller batch.
- Supabase free projects include a small database and storage budget. Check history is
  pruned by `prune_monitor_history` (30-day retention by default).
- Free Supabase projects pause after a week of inactivity.
- Edge functions have a short wall-clock budget; the worker caps per-check timeouts and
  the number of monitors per invocation.
- Email alerts need a provider key; without it alerts are recorded as `skipped` (visible
  in the UI) rather than silently dropped.
- SSRF protection is enforced in code, including DNS revalidation on every hop; it is not
  a network-level egress firewall.
