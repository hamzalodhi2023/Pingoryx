/**
 * Alert email rendering for Pingoryx.
 *
 * This module is deliberately pure (no Deno, no network, no database) so the exact
 * production template can be unit tested from Vitest. The monitoring worker fills in
 * `AlertEmailContext` from the incident/check rows and this module produces a branded
 * responsive HTML body plus a plain-text fallback.
 *
 * SECURITY
 * - Every interpolated value is HTML-escaped.
 * - Error text and URLs are redacted before they reach the template: bearer/basic
 *   tokens, authorization/cookie/API-key headers, embedded URL credentials and
 *   sensitive query parameters are removed. Response bodies are never accepted here.
 * - The monitored API URL is rendered as text, never as a clickable link, so a
 *   malicious URL cannot become an XSS/redirect vector in a mail client.
 * - Links only point at the Pingoryx app and are built from a validated http(s) base.
 */

export type AlertEvent = 'down' | 'recovered';

export interface AlertWorkspace {
  id: string;
  name: string;
}

export interface AlertMonitor {
  id: string;
  name: string;
  url: string;
  method: string;
  expectedStatusCode: number | null;
  timeoutSeconds: number | null;
  lastCheckAt: string | null;
  consecutiveFailures: number | null;
  consecutiveSuccesses: number | null;
}

export interface AlertIncident {
  id: string;
  status: string;
  severity: string | null;
  detectedAt: string | null;
  resolvedAt: string | null;
  consecutiveFailures: number | null;
  durationSeconds: number | null;
  lastStatusCode: number | null;
  lastError: string | null;
  description: string | null;
}

export interface AlertCheck {
  status: string | null;
  statusCode: number | null;
  responseTimeMs: number | null;
  errorMessage: string | null;
  checkedAt: string | null;
}

export interface AlertEmailContext {
  event: AlertEvent;
  workspace: AlertWorkspace;
  monitor: AlertMonitor;
  incident: AlertIncident;
  /** The failed check that opened the incident (down alerts). */
  failureCheck: AlertCheck | null;
  /** The successful check that confirmed recovery (recovery alerts). */
  recoveryCheck: AlertCheck | null;
  /** Last successful check before the failure (down alerts). */
  lastSuccess: AlertCheck | null;
  appBaseUrl: string;
}

export interface BuiltAlertEmail {
  subject: string;
  html: string;
  text: string;
}

export interface AlertLinks {
  dashboard: string;
  monitor: string;
  incident: string | null;
  notifications: string;
}

export interface DetailRow {
  label: string;
  value: string;
  mono?: boolean;
  multiline?: boolean;
}

const DEFAULT_APP_BASE_URL = 'https://pingoryx.vercel.app';

const SENSITIVE_QUERY_PARAM =
  /^(api[_-]?key|apikey|key|token|access[_-]?token|refresh[_-]?token|auth|authorization|secret|client[_-]?secret|password|passwd|pwd|sig|signature|credential|credentials)$/i;

/** Redact credential-looking fragments from free text before storing or emailing it. */
export function redactSecrets(value: string): string {
  let text = value;
  text = text.replace(/(https?:\/\/)[^\s/@]+@/gi, '$1[redacted]@');
  text = text.replace(
    /(authorization|proxy-authorization)\s*[:=]\s*(?:bearer|basic)?\s*[A-Za-z0-9._~+/=-]+/gi,
    '$1: [redacted]',
  );
  text = text.replace(/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, '$1 [redacted]');
  text = text.replace(/(cookie|set-cookie)\s*[:=]\s*[^\s,;]+/gi, '$1: [redacted]');
  text = text.replace(/(x-api-key|api-key|apikey)\s*[:=]\s*[^\s,;]+/gi, '$1: [redacted]');
  text = text.replace(
    /\b(api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|passwd|pwd|client[_-]?secret)\b\s*[:=]\s*["']?[^\s"',;&]+/gi,
    '$1: [redacted]',
  );
  text = text.replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '[ip]');
  text = text.replace(/\b(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}\b/gi, '[ip]');
  return text;
}

/** Collapse control characters/whitespace, redact secrets and cap the resulting text. */
export function sanitizeEmailText(value: unknown, maxLength = 500): string {
  if (value === null || value === undefined) return '';
  let text = String(value).replace(/\r\n?/g, '\n');
  // Keep newlines/tabs for readable error messages; drop other control characters.
  text = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
  text = text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  text = redactSecrets(text);
  if (text.length > maxLength) text = `${text.slice(0, Math.max(0, maxLength - 3))}...`;
  return text;
}

/** Escape a value for HTML text and attribute contexts. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Validate and normalise the app base URL used for clickable links. */
export function normalizeBaseUrl(raw: string | null | undefined, fallback = DEFAULT_APP_BASE_URL): string {
  const candidate = (raw ?? '').trim();
  const value = candidate || fallback;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return fallback;
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    url.pathname = url.pathname.replace(/\/+$/, '');
    const normalized = url.toString().replace(/\/+$/, '');
    return normalized || fallback;
  } catch {
    return fallback;
  }
}

function cleanUrlText(value: string, maxLength: number): string {
  let text = value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (text.length > maxLength) text = `${text.slice(0, maxLength - 3)}...`;
  return text;
}

function redactDisplayIps(value: string): string {
  return value
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '[ip]')
    .replace(/\b(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}\b/gi, '[ip]');
}

/**
 * Human-readable URL for the monitored endpoint. Credentials and sensitive query
 * parameters are replaced with `[redacted]`. This is display-only; it is never used
 * as an `href`. The URL is parsed before redaction so a secret query value cannot
 * corrupt the readable query string.
 */
export function redactUrlForDisplay(rawUrl: string, maxLength = 300): string {
  const cleaned = cleanUrlText(rawUrl, maxLength * 3);
  if (!cleaned) return 'Not available';
  try {
    const url = new URL(cleaned);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return sanitizeEmailText(cleaned, maxLength);
    }
    url.username = '';
    url.password = '';
    const query: string[] = [];
    for (const [key, value] of url.searchParams.entries()) {
      query.push(
        `${encodeURIComponent(key)}=${SENSITIVE_QUERY_PARAM.test(key) ? '[redacted]' : encodeURIComponent(value)}`,
      );
    }
    const suffix = query.length > 0 ? `?${query.join('&')}` : '';
    const display = redactDisplayIps(`${url.origin}${url.pathname}${suffix}${url.hash}`);
    return display.length > maxLength ? `${display.slice(0, maxLength - 3)}...` : display;
  } catch {
    return sanitizeEmailText(cleaned, maxLength);
  }
}

export function formatUtc(value: string | null | undefined): string {
  if (!value) return 'Not available';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not available';
  return date.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return 'Not available';
  }
  const total = Math.round(seconds);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (secs > 0 || parts.length === 0) parts.push(`${secs}s`);
  return parts.join(' ');
}

export function formatMs(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Not available';
  return `${Math.round(value)} ms`;
}

export function formatTimeout(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return 'Not available';
  return `${Math.round(seconds)} s (${Math.round(seconds * 1000)} ms)`;
}

export function formatStatusCode(code: number | null | undefined): string {
  return code === null || code === undefined || !Number.isFinite(code)
    ? 'Not available (no HTTP response)'
    : `HTTP ${code}`;
}

export function describeFailure(context: AlertEmailContext): string {
  const check = context.failureCheck;
  const message = `${check?.errorMessage ?? ''} ${context.incident.lastError ?? ''}`;
  const status = check?.status ?? null;
  const code = check?.statusCode ?? context.incident.lastStatusCode ?? null;

  if (status === 'timeout' || /\btimed?\s*out\b/i.test(message)) return 'Request timed out';
  if (
    status === 'error' ||
    (code === null && /network|dns|fetch|connect|socket|econn|enotfound|getaddrinfo|tls/i.test(message))
  ) {
    return 'Network or DNS failure';
  }
  if (code !== null && context.monitor.expectedStatusCode !== null && code !== context.monitor.expectedStatusCode) {
    return `Unexpected HTTP status (expected ${context.monitor.expectedStatusCode}, received ${code})`;
  }
  if (/assert/i.test(message)) return 'Response assertion failed';
  if (code !== null) return `HTTP ${code} response`;
  return 'Health check failed';
}

/** Build the workspace-scoped links embedded in an alert. Only http(s) app URLs. */
export function buildAppLinks(
  context: Pick<AlertEmailContext, 'appBaseUrl' | 'workspace' | 'monitor' | 'incident'>,
): AlertLinks {
  const base = normalizeBaseUrl(context.appBaseUrl);
  const workspace = encodeURIComponent(context.workspace.id);
  const monitor = encodeURIComponent(context.monitor.id);
  const incidentId = context.incident.id ? encodeURIComponent(context.incident.id) : null;
  return {
    dashboard: `${base}/dashboard?workspace=${workspace}`,
    monitor: `${base}/monitors/${monitor}?workspace=${workspace}`,
    incident: incidentId ? `${base}/incidents?workspace=${workspace}&incident=${incidentId}` : null,
    notifications: `${base}/notifications?workspace=${workspace}`,
  };
}

function detailRowsFailure(context: AlertEmailContext): DetailRow[] {
  const check = context.failureCheck;
  const code = check?.statusCode ?? context.incident.lastStatusCode ?? null;
  const message = check?.errorMessage ?? context.incident.lastError ?? '';
  const failures = context.incident.consecutiveFailures ?? context.monitor.consecutiveFailures;

  const rows: DetailRow[] = [
    { label: 'Monitor', value: context.monitor.name },
    { label: 'Endpoint', value: redactUrlForDisplay(context.monitor.url), mono: true },
    { label: 'Method', value: context.monitor.method || 'GET' },
    { label: 'HTTP status', value: formatStatusCode(code) },
    {
      label: 'Expected status',
      value: formatStatusCode(context.monitor.expectedStatusCode),
    },
    { label: 'Failure reason', value: describeFailure(context) },
    {
      label: 'Error message',
      value: sanitizeEmailText(message, 500) || 'No error message was returned.',
      multiline: true,
    },
    { label: 'Response time', value: formatMs(check?.responseTimeMs) },
    { label: 'Timeout', value: formatTimeout(context.monitor.timeoutSeconds) },
    {
      label: 'Failed at (UTC)',
      value: formatUtc(context.incident.detectedAt ?? check?.checkedAt),
    },
    {
      label: 'Consecutive failures',
      value: failures === null || failures === undefined ? 'Not available' : String(failures),
    },
    { label: 'Incident ID', value: context.incident.id || 'Not available', mono: true },
    { label: 'Incident status', value: context.incident.status || 'Unknown' },
    {
      label: 'Last successful check (UTC)',
      value: context.lastSuccess?.checkedAt
        ? formatUtc(context.lastSuccess.checkedAt)
        : 'No successful check recorded',
    },
  ];

  if (context.incident.severity) rows.push({ label: 'Severity', value: context.incident.severity });
  return rows;
}

function detailRowsRecovery(context: AlertEmailContext): DetailRow[] {
  const check = context.recoveryCheck;
  const rows: DetailRow[] = [
    { label: 'Monitor', value: context.monitor.name },
    { label: 'Endpoint', value: redactUrlForDisplay(context.monitor.url), mono: true },
    { label: 'Method', value: context.monitor.method || 'GET' },
    { label: 'Recovery HTTP status', value: formatStatusCode(check?.statusCode) },
    { label: 'Recovery response time', value: formatMs(check?.responseTimeMs) },
    {
      label: 'Recovered at (UTC)',
      value: formatUtc(context.incident.resolvedAt ?? check?.checkedAt),
    },
    {
      label: 'Failure started (UTC)',
      value: formatUtc(context.incident.detectedAt),
    },
    { label: 'Incident ID', value: context.incident.id || 'Not available', mono: true },
    { label: 'Incident status', value: context.incident.status || 'Unknown' },
  ];

  if (context.incident.durationSeconds !== null && context.incident.durationSeconds !== undefined) {
    rows.splice(6, 0, {
      label: 'Total downtime',
      value: formatDuration(context.incident.durationSeconds),
    });
  }

  return rows;
}

function renderDetailValue(row: DetailRow): string {
  const styles = [
    'font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif',
    'font-size:14px',
    'line-height:1.55',
    'color:#111827',
    'vertical-align:top',
    'word-break:break-word',
  ];
  if (row.mono) styles.push('font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace', 'font-size:13px');
  if (row.multiline) styles.push('white-space:pre-wrap');
  return `<td style="${styles.join(';')}">${escapeHtml(row.value)}</td>`;
}

function renderDetailsTable(rows: DetailRow[]): string {
  return rows
    .map(
      (row) => `
        <tr>
          <td style="padding:10px 12px;border-top:1px solid #eef1f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:#6b7280;vertical-align:top;width:38%;">${escapeHtml(row.label)}</td>
          ${renderDetailValue(row)}
        </tr>`,
    )
    .join('');
}

function renderButton(href: string, label: string, primary: boolean): string {
  const background = primary ? '#0f766e' : '#ffffff';
  const color = primary ? '#ffffff' : '#0f766e';
  const border = primary ? '#0f766e' : '#cbd5e1';
  return `<a class="stack" href="${escapeHtml(href)}" style="display:inline-block;margin:0 8px 10px 0;padding:11px 16px;border-radius:8px;border:1px solid ${border};background:${background};color:${color};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;font-weight:700;text-decoration:none;text-align:center;">${escapeHtml(label)}</a>`;
}

function renderHtmlEmail(
  context: AlertEmailContext,
  subject: string,
  statusLabel: string,
  statusColor: string,
  statusBackground: string,
  heading: string,
  intro: string,
  rows: DetailRow[],
  links: AlertLinks,
): string {
  const workspaceName = escapeHtml(context.workspace.name || 'Workspace');
  const preheader = escapeHtml(`${context.monitor.name} — ${statusLabel}`);
  const incidentButton = links.incident ? renderButton(links.incident, 'View incident', false) : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>${escapeHtml(subject)}</title>
  <style>
    body { margin:0; padding:0; background:#f4f6fb; }
    .container { width:100%; max-width:640px; margin:0 auto; }
    .card { background:#ffffff; border:1px solid #e5e9f2; border-radius:14px; overflow:hidden; }
    .px { padding-left:28px; padding-right:28px; }
    .label { font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; }
    @media (max-width:600px) {
      .px { padding-left:18px !important; padding-right:18px !important; }
      .stack { display:block !important; width:100% !important; margin:0 0 10px 0 !important; text-align:center !important; box-sizing:border-box !important; }
      .hide-mobile { display:none !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f4f6fb;">
  <div style="display:none;font-size:1px;color:#f4f6fb;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${preheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f6fb;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" class="container" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;">
          <tr>
            <td style="padding:0 4px 14px 4px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:19px;font-weight:800;color:#111827;letter-spacing:-0.02em;">Pingoryx</td>
                  <td align="right" class="hide-mobile" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;color:#6b7280;">API monitoring</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="card">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td class="px" style="background:${statusBackground};padding-top:18px;padding-bottom:18px;">
                    <span style="display:inline-block;padding:6px 10px;border-radius:999px;background:${statusColor};color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;font-weight:800;letter-spacing:0.08em;">${escapeHtml(statusLabel)}</span>
                    <span style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;font-weight:600;color:#374151;">${workspaceName}</span>
                  </td>
                </tr>
                <tr>
                  <td class="px" style="padding-top:28px;padding-bottom:28px;">
                    <h1 style="margin:0 0 8px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:22px;line-height:1.3;color:#111827;">${escapeHtml(heading)}</h1>
                    <p style="margin:0 0 20px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.65;color:#4b5563;">${escapeHtml(intro)}</p>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%;">
                      ${renderDetailsTable(rows)}
                    </table>
                    <div style="margin-top:24px;">
                      ${renderButton(links.monitor, 'Open monitor', true)}
                      ${incidentButton}
                      ${renderButton(links.dashboard, 'Dashboard', false)}
                    </div>
                    <p style="margin:18px 0 0 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#6b7280;">Pingoryx confirms incidents and recoveries from the monitoring lifecycle, not from a single request. This alert was sent to active workspace members with ${context.event === 'down' ? 'failure' : 'recovery'} notifications enabled.</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 8px 0 8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;line-height:1.6;color:#9ca3af;">
              Sent by Pingoryx for ${workspaceName}. <a href="${escapeHtml(links.notifications)}" style="color:#6b7280;text-decoration:underline;">Manage notification settings</a>.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderTextEmail(
  context: AlertEmailContext,
  statusLabel: string,
  heading: string,
  intro: string,
  rows: DetailRow[],
  links: AlertLinks,
): string {
  const lines: string[] = [
    'Pingoryx',
    `API ${statusLabel}`,
    '',
    heading,
    intro,
    '',
    'Details',
    '-------',
  ];
  for (const row of rows) lines.push(`${row.label}: ${row.value}`);
  lines.push('', 'Links', '-----');
  lines.push(`Open monitor: ${links.monitor}`);
  if (links.incident) lines.push(`View incident: ${links.incident}`);
  lines.push(`Dashboard: ${links.dashboard}`);
  lines.push('', `Sent by Pingoryx for ${context.workspace.name || 'Workspace'}.`);
  lines.push(`Manage notification settings: ${links.notifications}`);
  lines.push('Pingoryx confirms incidents and recoveries from the monitoring lifecycle, not from a single request.');
  return lines.join('\n');
}

function buildEmail(context: AlertEmailContext): BuiltAlertEmail {
  const links = buildAppLinks(context);
  const monitorName = sanitizeEmailText(context.monitor.name, 120) || 'API monitor';
  const isDown = context.event === 'down';
  const statusLabel = isDown ? 'DOWN' : 'RECOVERED';
  const subject = `[Pingoryx] ${statusLabel}: ${monitorName}`;
  const heading = isDown ? `${monitorName} is down` : `${monitorName} has recovered`;
  const intro = isDown
    ? `${monitorName} failed the configured health checks and an incident was opened. Checks keep running; a recovery email is sent when the monitoring lifecycle confirms recovery.`
    : `${monitorName} is responding normally again. The monitoring lifecycle confirmed recovery after the required consecutive successful checks.`;
  const rows = isDown ? detailRowsFailure(context) : detailRowsRecovery(context);
  const statusColor = isDown ? '#b91c1c' : '#15803d';
  const statusBackground = isDown ? '#fef2f2' : '#f0fdf4';

  return {
    subject,
    html: renderHtmlEmail(context, subject, statusLabel, statusColor, statusBackground, heading, intro, rows, links),
    text: renderTextEmail(context, statusLabel, heading, intro, rows, links),
  };
}

export function buildFailureEmail(context: AlertEmailContext): BuiltAlertEmail {
  return buildEmail({ ...context, event: 'down' });
}

export function buildRecoveryEmail(context: AlertEmailContext): BuiltAlertEmail {
  return buildEmail({ ...context, event: 'recovered' });
}

export function buildAlertEmail(context: AlertEmailContext): BuiltAlertEmail {
  return context.event === 'down' ? buildFailureEmail(context) : buildRecoveryEmail(context);
}

/**
 * Verify the alert, monitor and incident all belong to the same workspace and monitor.
 * The worker uses this before sending anything: a service-role query must never turn a
 * corrupted queue row into a cross-tenant email.
 */
export interface AlertContextIdentity {
  alertOrganizationId: string;
  alertMonitorId: string | null;
  alertIncidentId: string | null;
  monitorOrganizationId: string | null;
  incidentOrganizationId: string | null;
  incidentMonitorId: string | null;
}

export function isAlertContextConsistent(identity: AlertContextIdentity): boolean {
  if (!identity.alertMonitorId || !identity.alertIncidentId) return false;
  if (identity.monitorOrganizationId !== identity.alertOrganizationId) return false;
  if (identity.incidentOrganizationId !== identity.alertOrganizationId) return false;
  if (identity.incidentMonitorId !== identity.alertMonitorId) return false;
  return true;
}

function stableHash(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Stable per-alert/per-recipient idempotency key. A retry after a timeout uses the
 * same key, so Resend can deduplicate a request it already accepted. The recipient is
 * hashed rather than embedded so the key never contains an email address.
 */
export function buildEmailIdempotencyKey(alertId: string, recipient: string): string {
  const alert = alertId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || 'alert';
  const recipientHash = stableHash(recipient.trim().toLowerCase());
  return `pingoryx-${alert}-${recipientHash}`;
}

/** Normalise and de-duplicate recipients while preserving first-seen order. */
export function dedupeEmailRecipients(emails: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const email of emails) {
    const normalized = email.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

export interface ProviderFailure {
  retryable: boolean;
  message: string;
}

function extractProviderMessage(payload: unknown, rawBody: string): string {
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    if (typeof record.message === 'string') return sanitizeEmailText(record.message, 300);
    if (typeof record.error === 'string') return sanitizeEmailText(record.error, 300);
  }
  return sanitizeEmailText(rawBody, 300);
}

/**
 * Classify a Resend error. 429 and 5xx are transient and worth the existing
 * three-attempt retry; other 4xx responses (bad key, unverified domain, invalid
 * recipient) will not succeed until configuration changes.
 */
export function classifyProviderFailure(status: number, payload: unknown, rawBody = ''): ProviderFailure {
  const providerMessage = extractProviderMessage(payload, rawBody);
  const retryable = status === 429 || status >= 500;
  return {
    retryable,
    message: `Email provider responded with ${status}${providerMessage ? `: ${providerMessage}` : ''}`,
  };
}
