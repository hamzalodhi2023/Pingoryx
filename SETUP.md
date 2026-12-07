# Pingoryx setup and deployment

Everything here runs on free tiers: Supabase (database + edge functions + pg_cron),
Clerk (authentication) and Vite/React. No paid service is required; the only optional
paid-ish piece is transactional email, and webhook alerts work without it.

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
| `RESEND_API_KEY` | optional, enables email alerts |
| `ALERT_FROM_EMAIL` | optional, verified sender for email alerts |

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

Migrations `015…021` have been applied to the linked Supabase project
(`bljyzvuozbewkirxfezp`, table names listed in the final report). To apply future ones:

```bash
# The Supabase CLI only reads supabase/migrations and needs 14-digit timestamps,
# so copy the new file with a padded version before pushing.
mkdir -p supabase/migrations
cp migrations/20240101_022_my_change.sql supabase/migrations/20240101000022_my_change.sql
npx supabase db push --linked --include-all
rm -rf supabase/migrations        # keep the repository layout canonical
```

`supabase link --project-ref <ref>` needs only the CLI login (`supabase login`); `db push`
uses a short-lived login role, so no database password has to be stored.

Local verification (no cloud needed): apply `015…021` to a scratch PostgreSQL database
that stubs `auth.jwt()` and then run the RLS assertions. The schema is written to be
idempotent, so re-running the files is safe.

## 4. Monitoring worker

```bash
npx supabase functions deploy monitor-worker --project-ref bljyzvuozbewkirxfezp
npx supabase secrets set CRON_SECRET=<random-string>
```

Schedule it about once a minute. In the SQL editor:

```sql
select cron.schedule(
  'pingoryx-monitor-worker',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://bljyzvuozbewkirxfezp.supabase.co/functions/v1/monitor-worker',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{}'::jsonb
  );
  $$
);
```

The worker also accepts a `SUPABASE_SERVICE_ROLE_KEY` bearer token (used when invoking it
manually), leases due checks so two runs cannot check the same monitor twice, revalidates
every redirect hop against the SSRF guard, caps responses at 128 KB, and drains the alert
queue to webhooks and (when configured) email.

## 5. Local development

```bash
npm install
npm --prefix frontend install
npm run dev      # http://127.0.0.1:5173
npm run build    # typecheck + production bundle
npm test         # schema and validation tests
```

## 6. Known free-tier limits

- pg_cron runs at most once a minute, so a 30-second interval is a floor, not a promise.
- Free Supabase projects pause after a week of inactivity.
- Edge functions have a short wall-clock budget; the worker caps per-check timeouts and
  the number of monitors per invocation.
- Email alerts need a provider key; without it alerts are recorded as `skipped` (visible
  in the UI) rather than silently dropped.
- SSRF protection is enforced in code, including DNS revalidation on every hop; it is not
  a network-level egress firewall.
