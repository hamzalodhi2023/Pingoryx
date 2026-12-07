/**
 * Pingoryx monitoring worker (Supabase Edge Function, Deno runtime)
 *
 * 100% free: runs on Supabase Edge Functions, scheduled by Supabase Cron (pg_cron /
 * pg_net) or any external scheduler that can send an HTTP request. It is entirely
 * server-side and does not need an open browser tab.
 *
 * SECURITY
 * - Uses the service role key (injected by the Supabase runtime, never sent to clients).
 * - Requests are only accepted with a valid CRON_SECRET header or the service role key.
 * - All user-supplied URLs pass the SSRF guard; redirects are followed manually and each
 *   hop is revalidated. Response bodies are read with a hard size cap.
 * - Request headers/credentials are never logged or returned in the response.
 */

import { supabase, serviceRoleSecret } from '../../_shared/supabaseClient.ts';
import { validateUrlForMonitoring, sanitizeErrorMessage } from '../../_shared/ssrfGuard.ts';
import type { ClaimedMonitor, QueuedAlert, ResponseAssertion } from '../../_shared/types.ts';

const MAX_BODY_BYTES = 128 * 1024;
const MAX_REDIRECTS = 2;
const CONCURRENCY = 5;

const JSON_HEADERS = { 'content-type': 'application/json' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function safeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function isAuthorized(req: Request): Promise<boolean> {
  const provided = req.headers.get('x-cron-secret') ?? '';
  const cronSecret = Deno.env.get('CRON_SECRET') ?? '';
  if (cronSecret.length >= 16 && provided.length > 0 && safeEquals(provided, cronSecret)) {
    return true;
  }

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (token.length > 0 && serviceRoleSecret.length > 0 && safeEquals(token, serviceRoleSecret)) {
    return true;
  }

  // The scheduled job uses the secret generated inside Postgres (see migration 022),
  // which keeps the credential out of the repository and out of project env files.
  if (provided.length >= 16) {
    const { data } = await supabase
      .from('internal_settings')
      .select('value')
      .eq('key', 'cron_secret')
      .maybeSingle();
    const stored = typeof data?.value === 'string' ? (data.value as string) : '';
    if (stored.length >= 16 && safeEquals(provided, stored)) {
      return true;
    }
  }

  return false;
}

/** Build the outgoing headers from the stored (never client-visible) configuration. */
function buildHeaders(monitor: ClaimedMonitor): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(monitor.headers ?? {})) {
    if (typeof value === 'string') headers[key] = value;
  }
  headers['user-agent'] = 'Pingoryx-Monitor/1.0';

  const config = monitor.auth_config ?? {};
  const asString = (key: string): string =>
    typeof config[key] === 'string' ? (config[key] as string) : '';

  if (monitor.auth_type === 'bearer') {
    const token = asString('token') || asString('api_key');
    if (token) headers['authorization'] = `Bearer ${token}`;
  } else if (monitor.auth_type === 'api_key') {
    const name = asString('header') || 'x-api-key';
    const value = asString('value') || asString('api_key');
    if (value) headers[name] = value;
  } else if (monitor.auth_type === 'basic') {
    const username = asString('username');
    const password = asString('password');
    if (username) {
      headers['authorization'] = `Basic ${btoa(`${username}:${password}`)}`;
    }
  }

  return headers;
}

function resolvePath(value: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, segment) => {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      const index = Number.parseInt(segment, 10);
      return Number.isNaN(index) ? undefined : current[index];
    }
    if (typeof current === 'object') {
      return (current as Record<string, unknown>)[segment];
    }
    return undefined;
  }, value);
}

async function readCapped(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';

  const decoder = new TextDecoder();
  let received = 0;
  let text = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_BODY_BYTES) {
      text += decoder.decode(value, { stream: true });
      await reader.cancel();
      return text.slice(0, MAX_BODY_BYTES);
    }
    text += decoder.decode(value, { stream: true });
  }

  return text;
}

interface CheckOutcome {
  status: 'up' | 'down' | 'error' | 'timeout';
  success: boolean;
  statusCode: number | null;
  responseTime: number;
  errorMessage: string | null;
}

async function performCheck(monitor: ClaimedMonitor): Promise<CheckOutcome> {
  const validation = await validateUrlForMonitoring(monitor.url);
  if (!validation.allowed || !validation.safeUrl) {
    return {
      status: 'error',
      success: false,
      statusCode: null,
      responseTime: 0,
      errorMessage: validation.error ?? 'URL rejected by SSRF policy',
    };
  }

  const timeoutMs = Math.min(Math.max(monitor.timeout_seconds || 10, 1), 20) * 1000;
  const headers = buildHeaders(monitor);
  const method = (monitor.method || 'GET').toUpperCase();
  const hasBody = monitor.request_body !== null && !['GET', 'HEAD'].includes(method);
  if (hasBody && !('content-type' in headers)) {
    headers['content-type'] = 'application/json';
  }

  let url = validation.safeUrl;
  const started = performance.now();
  const deadline = started + timeoutMs;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const remaining = deadline - performance.now();
    if (remaining <= 0) {
      return {
        status: 'timeout',
        success: false,
        statusCode: null,
        responseTime: timeoutMs,
        errorMessage: `Request timed out after ${timeoutMs}ms`,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remaining);

    try {
      const response = await fetch(url, {
        method,
        headers,
        body: hasBody ? monitor.request_body ?? undefined : undefined,
        signal: controller.signal,
        redirect: 'manual',
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        await response.body?.cancel();

        if (!location) {
          return {
            status: 'down',
            success: false,
            statusCode: response.status,
            responseTime: Math.round(performance.now() - started),
            errorMessage: `Redirect (${response.status}) without a Location header`,
          };
        }

        const next = new URL(location, url);
        // Every redirect target is revalidated: no open redirect to internal networks.
        const nextValidation = await validateUrlForMonitoring(next.toString());
        if (!nextValidation.allowed) {
          return {
            status: 'down',
            success: false,
            statusCode: response.status,
            responseTime: Math.round(performance.now() - started),
            errorMessage: 'Redirect target rejected by SSRF policy',
          };
        }
        url = nextValidation.safeUrl ?? next.toString();
        continue;
      }

      const assertions: ResponseAssertion[] = Array.isArray(monitor.response_assertions)
        ? monitor.response_assertions
        : [];

      let assertionError: string | null = null;
      if (assertions.length > 0) {
        const body = await readCapped(response);
        let parsed: unknown;
        try {
          parsed = JSON.parse(body);
        } catch {
          assertionError = 'Response body is not valid JSON, so assertions failed';
        }
        if (assertionError === null) {
          for (const assertion of assertions.slice(0, 10)) {
            const actual = resolvePath(parsed, String(assertion.path ?? ''));
            const expected = String(assertion.equals ?? '');
            if (actual === undefined || String(actual) !== expected) {
              assertionError = `Assertion failed at "${assertion.path}": expected "${expected}"`;
              break;
            }
          }
        }
      } else {
        await response.body?.cancel();
      }

      const responseTime = Math.round(performance.now() - started);
      const expectedStatus = monitor.expected_status_code || 200;
      const latencyWarning = responseTime > Math.min(timeoutMs, 3000);

      if (response.status !== expectedStatus) {
        return {
          status: 'down',
          success: false,
          statusCode: response.status,
          responseTime,
          errorMessage: `Expected status ${expectedStatus}, received ${response.status}`,
        };
      }
      if (assertionError) {
        return {
          status: 'down',
          success: false,
          statusCode: response.status,
          responseTime,
          errorMessage: assertionError,
        };
      }

      return {
        status: 'up',
        success: true,
        statusCode: response.status,
        responseTime,
        errorMessage: latencyWarning ? `Slow response (${responseTime}ms)` : null,
      };
    } catch (error) {
      const aborted = (error as Error)?.name === 'AbortError';
      return {
        status: aborted ? 'timeout' : 'error',
        success: false,
        statusCode: null,
        responseTime: Math.round(performance.now() - started),
        errorMessage: aborted
          ? `Request timed out after ${timeoutMs}ms`
          : sanitizeErrorMessage((error as Error)?.message ?? 'Network error'),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    status: 'down',
    success: false,
    statusCode: null,
    responseTime: Math.round(performance.now() - started),
    errorMessage: `Too many redirects (limit ${MAX_REDIRECTS})`,
  };
}

async function runCheck(monitor: ClaimedMonitor): Promise<void> {
  const outcome = await performCheck(monitor);
  const now = new Date().toISOString();

  const { error: recordError } = await supabase.rpc('update_monitor_check_result', {
    p_monitor_id: monitor.id,
    p_check_at: now,
    p_success: outcome.success,
    p_status_code: outcome.statusCode,
    p_response_time_ms: outcome.responseTime,
    p_status: outcome.status,
    p_error_message: outcome.errorMessage,
    p_latency_warning: outcome.responseTime > 3000 && outcome.success,
  });

  if (recordError) {
    console.error(`Failed to record check for monitor ${monitor.id}: ${recordError.message}`);
    return;
  }

  const { error: incidentError } = await supabase.rpc('manage_incident_lifecycle', {
    p_monitor_id: monitor.id,
    p_organization_id: monitor.organization_id,
    p_success: outcome.success,
    p_consecutive_failures: outcome.success ? 0 : monitor.consecutive_failures + 1,
    p_consecutive_successes: outcome.success ? monitor.consecutive_successes + 1 : 0,
    p_error_message: outcome.errorMessage,
    p_status_code: outcome.statusCode,
  });

  if (incidentError) {
    console.error(`Failed to update incident state for monitor ${monitor.id}: ${incidentError.message}`);
  }
}

async function checkMonitors(): Promise<Response> {
  const { data: monitors, error } = await supabase.rpc('claim_due_monitors', {
    p_limit: 25,
    p_now: new Date().toISOString(),
  });

  if (error) {
    console.error(`claim_due_monitors failed: ${error.message}`);
    return json({ error: 'Failed to claim monitors' }, 500);
  }

  const claimed = (monitors ?? []) as ClaimedMonitor[];
  if (claimed.length === 0) {
    return json({ processed: 0 });
  }

  for (let i = 0; i < claimed.length; i += CONCURRENCY) {
    await Promise.all(claimed.slice(i, i + CONCURRENCY).map((monitor) => runCheck(monitor)));
  }

  return json({ processed: claimed.length });
}

interface DeliveryPreference {
  email: string | null;
  webhookUrl: string | null;
}

async function loadPreferences(alert: QueuedAlert): Promise<DeliveryPreference[]> {
  const { data: members } = await supabase
    .from('workspace_memberships')
    .select('user_id, role')
    .eq('organization_id', alert.organization_id)
    .eq('status', 'active');

  const userIds = (members ?? []).map((m) => m.user_id as string);
  if (userIds.length === 0) return [];

  const [{ data: prefs }, { data: profiles }] = await Promise.all([
    supabase
      .from('notification_preferences')
      .select('user_id, email_notifications, notify_on_down, notify_on_recovery, alert_email, webhook_notifications, webhook_url')
      .in('user_id', userIds),
    supabase.from('user_profiles').select('id, email').in('id', userIds),
  ]);

  const profileEmail = new Map<string, string>();
  for (const profile of profiles ?? []) {
    if (typeof profile.email === 'string' && profile.email.length > 0) {
      profileEmail.set(profile.id as string, profile.email);
    }
  }

  const emailEnabled = alert.event === 'down' ? 'notify_on_down' : 'notify_on_recovery';
  const deliveries: DeliveryPreference[] = [];

  for (const pref of prefs ?? []) {
    const wantsEmail = pref.email_notifications !== false && pref[emailEnabled] !== false;
    const address = (pref.alert_email as string | null) || profileEmail.get(pref.user_id as string) || null;
    const webhookUrl = pref.webhook_notifications ? (pref.webhook_url as string | null) : null;
    if (wantsEmail || webhookUrl) {
      deliveries.push({ email: wantsEmail ? address : null, webhookUrl: webhookUrl || null });
    }
  }

  return deliveries;
}

async function sendWebhook(url: string, payload: unknown): Promise<{ ok: boolean; error?: string }> {
  const validation = await validateUrlForMonitoring(url);
  if (!validation.allowed || !validation.safeUrl) {
    return { ok: false, error: validation.error ?? 'Webhook URL rejected' };
  }
  try {
    const response = await fetch(validation.safeUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': 'Pingoryx-Alerts/1.0' },
      body: JSON.stringify(payload),
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
    await response.body?.cancel();
    return response.status >= 200 && response.status < 300
      ? { ok: true }
      : { ok: false, error: `Webhook responded with ${response.status}` };
  } catch (error) {
    return { ok: false, error: sanitizeErrorMessage((error as Error).message) };
  }
}

async function sendEmail(
  to: string,
  subject: string,
  text: string,
): Promise<{ ok: boolean; error?: string; skipped?: boolean }> {
  const apiKey = Deno.env.get('RESEND_API_KEY') ?? '';
  const from = Deno.env.get('ALERT_FROM_EMAIL') ?? '';

  if (!apiKey || !from) {
    return {
      ok: false,
      skipped: true,
      error: 'Email delivery is not configured (RESEND_API_KEY / ALERT_FROM_EMAIL missing)',
    };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to, subject, text }),
      signal: AbortSignal.timeout(10000),
    });
    await response.body?.cancel();
    return response.ok
      ? { ok: true }
      : { ok: false, error: `Email provider responded with ${response.status}` };
  } catch (error) {
    return { ok: false, error: sanitizeErrorMessage((error as Error).message) };
  }
}

function maskEmail(address: string): string {
  const [local, domain] = address.split('@');
  if (!domain) return '[invalid]';
  const visible = local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(local.length - 2, 1))}@${domain}`;
}

function maskUrl(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '[invalid url]';
  }
}

async function drainAlerts(): Promise<Response> {
  const { data: alerts, error } = await supabase
    .from('alert_queue')
    .select('id, organization_id, monitor_id, incident_id, event, attempts')
    .is('processed_at', null)
    .order('created_at', { ascending: true })
    .limit(20);

  if (error) {
    console.error(`Failed to read alert queue: ${error.message}`);
    return json({ error: 'Failed to read alert queue' }, 500);
  }

  if (!alerts || alerts.length === 0) {
    return json({ delivered: 0 });
  }

  let delivered = 0;

  for (const alert of alerts as QueuedAlert[]) {
    const [{ data: monitor }, { data: workspace }] = await Promise.all([
      alert.monitor_id
        ? supabase.from('api_monitors').select('name, url').eq('id', alert.monitor_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase.from('organizations').select('name').eq('id', alert.organization_id).maybeSingle(),
    ]);

    const monitorName = (monitor?.name as string | undefined) ?? 'API monitor';
    const workspaceName = (workspace?.name as string | undefined) ?? 'Workspace';
    const isDown = alert.event === 'down';
    const subject = isDown
      ? `[Pingoryx] ${monitorName} is down`
      : `[Pingoryx] ${monitorName} recovered`;
    const text = isDown
      ? `${monitorName} in ${workspaceName} failed consecutive health checks and an incident was opened.`
      : `${monitorName} in ${workspaceName} is responding normally again. The incident was resolved.`;

    const payload = {
      event: alert.event,
      workspace: workspaceName,
      monitor: monitorName,
      incident_id: alert.incident_id,
      message: text,
      occurred_at: new Date().toISOString(),
    };

    const deliveries = await loadPreferences(alert);
    let attempted = false;

    for (const delivery of deliveries) {
      if (delivery.webhookUrl) {
        attempted = true;
        const result = await sendWebhook(delivery.webhookUrl, payload);
        await supabase.rpc('record_alert_result', {
          p_alert_id: alert.id,
          p_channel: 'webhook',
          p_destination: maskUrl(delivery.webhookUrl),
          p_status: result.ok ? 'sent' : 'failed',
          p_error: result.error ?? null,
        });
        if (result.ok) delivered += 1;
      }

      if (delivery.email) {
        attempted = true;
        const result = await sendEmail(delivery.email, subject, text);
        await supabase.rpc('record_alert_result', {
          p_alert_id: alert.id,
          p_channel: 'email',
          p_destination: maskEmail(delivery.email),
          p_status: result.ok ? 'sent' : result.skipped ? 'skipped' : 'failed',
          p_error: result.error ?? null,
        });
        if (result.ok) delivered += 1;
      }
    }

    if (!attempted) {
      await supabase.rpc('record_alert_result', {
        p_alert_id: alert.id,
        p_channel: 'none',
        p_destination: null,
        p_status: 'skipped',
        p_error: 'No notification channel enabled for this workspace member',
      });
    }
  }

  return json({ delivered });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: { 'access-control-allow-headers': 'authorization, x-cron-secret, content-type' } });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }
  if (!(await isAuthorized(req))) {
    return json({ error: 'Unauthorized' }, 401);
  }

  const { pathname } = new URL(req.url);
  const route = pathname.replace(/^.*\/monitor-worker/, '') || '/';

  try {
    if (route === '/check-monitors' || route === '/') {
      const checks = await checkMonitors();
      if (checks.status !== 200) return checks;
      const alerts = await drainAlerts();
      const checksBody = await checks.json();
      const alertsBody = alerts.status === 200 ? await alerts.json() : { delivered: 0 };
      return json({ ...checksBody, ...alertsBody });
    }

    if (route === '/drain-alerts') {
      return await drainAlerts();
    }

    if (route === '/prune') {
      const { data, error } = await supabase.rpc('prune_monitor_history', { p_retain_days: 30 });
      if (error) return json({ error: 'Prune failed' }, 500);
      return json({ deleted: data });
    }

    if (route === '/health') {
      return json({ status: 'ok', service: 'monitor-worker' });
    }

    return json({ error: 'Not found' }, 404);
  } catch (error) {
    console.error(`Worker error: ${(error as Error)?.name ?? 'unknown'}`);
    return json({ error: 'Worker failure' }, 500);
  }
});
