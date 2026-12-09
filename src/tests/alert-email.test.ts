/**
 * Alert email tests.
 *
 * These import the exact template module the Edge Function deploys
 * (`supabase/_shared/alertEmails.ts`). They cover the failure/recovery content,
 * workspace-scoped links, HTML escaping/secret redaction, recipient de-duplication,
 * provider error classification, tenant isolation and the database-level retry/unique
 * safeguards from migration 023.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import {
  buildAppLinks,
  buildEmailIdempotencyKey,
  buildFailureEmail,
  buildRecoveryEmail,
  classifyProviderFailure,
  dedupeEmailRecipients,
  escapeHtml,
  isAlertContextConsistent,
  normalizeBaseUrl,
  redactSecrets,
  redactUrlForDisplay,
  sanitizeEmailText,
  type AlertCheck,
  type AlertEmailContext,
} from '../../supabase/_shared/alertEmails.ts';

const baseContext: AlertEmailContext = {
  event: 'down',
  workspace: { id: 'ws-1', name: 'Acme Workspace' },
  monitor: {
    id: 'mon-1',
    name: 'Acme API',
    url: 'https://api.example.com/health',
    method: 'GET',
    expectedStatusCode: 200,
    timeoutSeconds: 10,
    lastCheckAt: '2026-12-08T12:00:00.000Z',
    consecutiveFailures: 2,
    consecutiveSuccesses: 0,
  },
  incident: {
    id: 'inc-1',
    status: 'open',
    severity: 'high',
    detectedAt: '2026-12-08T12:00:00.000Z',
    resolvedAt: null,
    consecutiveFailures: 2,
    durationSeconds: null,
    lastStatusCode: 500,
    lastError: 'Expected status 200, received 500',
    description: null,
  },
  failureCheck: {
    status: 'down',
    statusCode: 500,
    responseTimeMs: 432,
    errorMessage: 'Expected status 200, received 500',
    checkedAt: '2026-12-08T12:00:00.000Z',
  },
  recoveryCheck: null,
  lastSuccess: {
    status: 'up',
    statusCode: 200,
    responseTimeMs: 120,
    errorMessage: null,
    checkedAt: '2026-12-08T11:55:00.000Z',
  },
  appBaseUrl: 'https://app.pingoryx.test',
};

interface ContextOverrides {
  event?: AlertEmailContext['event'];
  workspace?: Partial<AlertEmailContext['workspace']>;
  monitor?: Partial<AlertEmailContext['monitor']>;
  incident?: Partial<AlertEmailContext['incident']>;
  failureCheck?: AlertCheck | null;
  recoveryCheck?: AlertCheck | null;
  lastSuccess?: AlertCheck | null;
  appBaseUrl?: string;
}

function makeContext(overrides: ContextOverrides = {}): AlertEmailContext {
  return {
    event: overrides.event ?? baseContext.event,
    workspace: { ...baseContext.workspace, ...overrides.workspace },
    monitor: { ...baseContext.monitor, ...overrides.monitor },
    incident: { ...baseContext.incident, ...overrides.incident },
    failureCheck:
      overrides.failureCheck !== undefined ? overrides.failureCheck : baseContext.failureCheck,
    recoveryCheck:
      overrides.recoveryCheck !== undefined ? overrides.recoveryCheck : baseContext.recoveryCheck,
    lastSuccess:
      overrides.lastSuccess !== undefined ? overrides.lastSuccess : baseContext.lastSuccess,
    appBaseUrl: overrides.appBaseUrl ?? baseContext.appBaseUrl,
  };
}

describe('failure email', () => {
  it('includes every requested HTTP 500 detail and workspace-scoped links', () => {
    const email = buildFailureEmail(
      makeContext({
        monitor: {
          name: 'Acme API',
          url: 'https://api.example.com/v1/users?api_key=super-secret&page=2',
          method: 'POST',
          expectedStatusCode: 200,
          timeoutSeconds: 10,
        },
        incident: {
          id: '11111111-1111-4111-8111-111111111111',
          status: 'open',
          detectedAt: '2026-12-08T12:00:00.000Z',
        },
        failureCheck: {
          status: 'down',
          statusCode: 500,
          responseTimeMs: 432,
          errorMessage: 'Expected status 200, received 500',
          checkedAt: '2026-12-08T12:00:00.000Z',
        },
      }),
    );

    expect(email.subject).toBe('[Pingoryx] DOWN: Acme API');
    for (const body of [email.html, email.text]) {
      const decoded = body.replace(/&amp;/g, '&');
      expect(body).toContain('Acme API');
      expect(body).toContain('POST');
      expect(body).toContain('HTTP 500');
      expect(body).toContain('Expected status 200, received 500');
      expect(body).toContain('432 ms');
      expect(body).toContain('10 s (10000 ms)');
      expect(body).toContain('2026-12-08 12:00:00 UTC');
      expect(body).toContain('11111111-1111-4111-8111-111111111111');
      expect(body).toContain('open');
      expect(body).toContain('2026-12-08 11:55:00 UTC');
      expect(decoded).toContain('/dashboard?workspace=ws-1');
      expect(decoded).toContain('/monitors/mon-1?workspace=ws-1');
      expect(decoded).toContain('/incidents?workspace=ws-1&incident=11111111-1111-4111-8111-111111111111');
    }

    expect(email.html).toContain('api_key=[redacted]');
    expect(email.text).toContain('api_key=[redacted]&page=2');
    expect(email.html).not.toContain('super-secret');
    expect(email.text).not.toContain('super-secret');
  });

  it('describes a timeout, its configured limit and the lack of an HTTP response', () => {
    const email = buildFailureEmail(
      makeContext({
        incident: { lastStatusCode: null, lastError: 'Request timed out after 10000ms' },
        failureCheck: {
          status: 'timeout',
          statusCode: null,
          responseTimeMs: 10000,
          errorMessage: 'Request timed out after 10000ms',
          checkedAt: '2026-12-08T12:00:00.000Z',
        },
      }),
    );

    expect(email.subject).toContain('DOWN');
    for (const body of [email.html, email.text]) {
      expect(body).toContain('Request timed out');
      expect(body).toContain('Not available (no HTTP response)');
      expect(body).toContain('10000 ms');
      expect(body).toContain('10 s (10000 ms)');
    }
  });

  it('classifies DNS/network failures and removes IPs and bearer tokens', () => {
    const email = buildFailureEmail(
      makeContext({
        incident: { lastStatusCode: null, lastError: null },
        failureCheck: {
          status: 'error',
          statusCode: null,
          responseTimeMs: 12,
          errorMessage:
            'getaddrinfo ENOTFOUND api.internal 192.168.1.10 (Authorization: Bearer sk_live_secret123)',
          checkedAt: '2026-12-08T12:00:00.000Z',
        },
      }),
    );

    for (const body of [email.html, email.text]) {
      expect(body).toContain('Network or DNS failure');
      expect(body).toContain('[ip]');
      expect(body).not.toContain('192.168.1.10');
      expect(body).not.toContain('sk_live_secret123');
      expect(body.toLowerCase()).toContain('[redacted]');
    }
  });

  it('shows "Not available" when neither the check nor the incident has a status code', () => {
    const email = buildFailureEmail(
      makeContext({
        failureCheck: null,
        incident: { lastStatusCode: null, lastError: 'No response from the endpoint' },
      }),
    );

    for (const body of [email.html, email.text]) {
      expect(body).toContain('Not available (no HTTP response)');
    }
  });

  it('escapes HTML and keeps javascript: URLs out of href attributes', () => {
    const email = buildFailureEmail(
      makeContext({
        workspace: { name: 'Acme & Sons' },
        monitor: { name: '<script>alert("xss")</script>', url: "javascript:alert('xss')" },
        incident: { lastError: '<img src=x onerror=alert(1)> token=abc123' },
        failureCheck: {
          status: 'down',
          statusCode: 500,
          responseTimeMs: 10,
          errorMessage: '<img src=x onerror=alert(1)> token=abc123',
          checkedAt: '2026-12-08T12:00:00.000Z',
        },
        lastSuccess: null,
      }),
    );

    expect(email.html).not.toContain('<script>');
    expect(email.html).not.toContain('<img src=x');
    expect(email.html).not.toMatch(/href="javascript:/i);
    expect(email.html).toContain('&lt;script&gt;');
    expect(email.html).toContain('&amp; Sons');
    expect(email.html).not.toContain('abc123');
    expect(email.text).not.toContain('abc123');
  });
});

describe('recovery email', () => {
  it('includes recovery status, response time, downtime and links', () => {
    const email = buildRecoveryEmail(
      makeContext({
        event: 'recovered',
        incident: {
          status: 'resolved',
          detectedAt: '2026-12-08T12:00:00.000Z',
          resolvedAt: '2026-12-08T12:01:30.000Z',
          durationSeconds: 90,
        },
        failureCheck: null,
        recoveryCheck: {
          status: 'up',
          statusCode: 200,
          responseTimeMs: 120,
          errorMessage: null,
          checkedAt: '2026-12-08T12:01:29.000Z',
        },
        lastSuccess: {
          status: 'up',
          statusCode: 200,
          responseTimeMs: 120,
          errorMessage: null,
          checkedAt: '2026-12-08T12:01:29.000Z',
        },
      }),
    );

    expect(email.subject).toBe('[Pingoryx] RECOVERED: Acme API');
    for (const body of [email.html, email.text]) {
      const decoded = body.replace(/&amp;/g, '&');
      expect(body).toContain('has recovered');
      expect(body).toContain('Recovery HTTP status');
      expect(body).toContain('HTTP 200');
      expect(body).toContain('Recovery response time');
      expect(body).toContain('120 ms');
      expect(body).toContain('Total downtime');
      expect(body).toContain('1m 30s');
      expect(body).toContain('2026-12-08 12:01:30 UTC');
      expect(decoded).toContain('/monitors/mon-1?workspace=ws-1');
      expect(decoded).toContain('/incidents?workspace=ws-1&incident=inc-1');
    }
  });
});

describe('tenant isolation', () => {
  it('accepts matching workspace and monitor identities', () => {
    expect(
      isAlertContextConsistent({
        alertOrganizationId: 'ws-1',
        alertMonitorId: 'mon-1',
        alertIncidentId: 'inc-1',
        monitorOrganizationId: 'ws-1',
        incidentOrganizationId: 'ws-1',
        incidentMonitorId: 'mon-1',
      }),
    ).toBe(true);
  });

  it('rejects a monitor or incident from another workspace', () => {
    const base = {
      alertOrganizationId: 'ws-1',
      alertMonitorId: 'mon-1',
      alertIncidentId: 'inc-1',
      monitorOrganizationId: 'ws-1',
      incidentOrganizationId: 'ws-1',
      incidentMonitorId: 'mon-1',
    };
    expect(isAlertContextConsistent({ ...base, monitorOrganizationId: 'ws-2' })).toBe(false);
    expect(isAlertContextConsistent({ ...base, incidentOrganizationId: 'ws-2' })).toBe(false);
    expect(isAlertContextConsistent({ ...base, incidentMonitorId: 'mon-2' })).toBe(false);
    expect(isAlertContextConsistent({ ...base, alertMonitorId: null })).toBe(false);
    expect(isAlertContextConsistent({ ...base, alertIncidentId: null })).toBe(false);
  });
});

describe('duplicate prevention and idempotency', () => {
  it('builds a stable, recipient-scoped key that never contains the address', () => {
    const first = buildEmailIdempotencyKey('alert-123', 'User@Example.com');
    const same = buildEmailIdempotencyKey('alert-123', 'user@example.com');
    const otherRecipient = buildEmailIdempotencyKey('alert-123', 'other@example.com');
    const otherAlert = buildEmailIdempotencyKey('alert-456', 'user@example.com');

    expect(first).toBe(same);
    expect(first).not.toBe(otherRecipient);
    expect(first).not.toBe(otherAlert);
    expect(first).not.toContain('user@example.com');
    expect(first.length).toBeLessThanOrEqual(256);
  });

  it('normalises and de-duplicates shared alert inboxes', () => {
    expect(
      dedupeEmailRecipients(['A@x.com', 'a@x.com', ' b@x.com ', 'b@x.com', '']),
    ).toEqual(['a@x.com', 'b@x.com']);
  });

  it('keeps the database unique-per-incident/event index and three-attempt retry', () => {
    const migration = readFileSync(
      fileURLToPath(new URL('../../migrations/20240101_023_alert_delivery_hardening.sql', import.meta.url)),
      'utf8',
    );
    expect(migration).toContain('CREATE UNIQUE INDEX IF NOT EXISTS idx_alert_queue_incident_event');
    expect(migration).toContain('ON public.alert_queue(incident_id, event)');
    expect(migration).toContain('FOR UPDATE SKIP LOCKED');
    expect(migration).toContain('claimed_at');
    expect(migration).toMatch(/p_status = 'failed' AND v_alert\.attempts < 3/);
    expect(migration).toContain('claimed_at = NULL');
  });

  it('wires the deployed worker to the claim, context check, HTML template and idempotency key', () => {
    const worker = readFileSync(
      fileURLToPath(new URL('../../supabase/functions/monitor-worker/index.ts', import.meta.url)),
      'utf8',
    );
    expect(worker).toContain('claim_pending_alerts');
    expect(worker).toContain('isAlertContextConsistent');
    expect(worker).toContain('buildAlertEmail');
    expect(worker).toContain("headers['idempotency-key']");
    expect(worker).toContain('emailConfigMissing');
  });
});

describe('provider failure classification', () => {
  it('treats 429 and 5xx as retryable', () => {
    expect(classifyProviderFailure(500, { message: 'internal error' }).retryable).toBe(true);
    expect(classifyProviderFailure(429, { message: 'daily_quota_exceeded' }).retryable).toBe(true);
  });

  it('treats other 4xx responses as configuration errors but keeps the provider message', () => {
    const failure = classifyProviderFailure(403, { message: 'domain is not verified' });
    expect(failure.retryable).toBe(false);
    expect(failure.message).toContain('403');
    expect(failure.message).toContain('domain is not verified');
  });

  it('redacts credentials from a provider error body before storing it', () => {
    const failure = classifyProviderFailure(401, null, 'Authorization: Bearer re_secret123');
    expect(failure.message).not.toContain('re_secret123');
    expect(failure.message).toContain('[redacted]');
  });
});

describe('sanitisation and URL handling', () => {
  it('escapes HTML text and attribute characters', () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&amp;&#39;',
    );
  });

  it('removes URL credentials and sensitive query values from display text', () => {
    const display = redactUrlForDisplay(
      'https://user:pass@api.example.com/v1?token=abc123&page=2&api_key=xyz',
    );
    expect(display).toContain('api.example.com');
    expect(display).not.toContain('user:pass');
    expect(display).not.toContain('abc123');
    expect(display).not.toContain('xyz');
    expect(display).toContain('token=[redacted]');
    expect(display).toContain('api_key=[redacted]');
    expect(display).toContain('page=2');
  });

  it('redacts common secret fragments from free text', () => {
    const text = redactSecrets(
      'Authorization: Bearer abc123 cookie=session=1 api_key=xyz password=hunter2 10.0.0.1',
    );
    expect(text).not.toContain('abc123');
    expect(text).not.toContain('session=1');
    expect(text).not.toContain('xyz');
    expect(text).not.toContain('hunter2');
    expect(text).not.toContain('10.0.0.1');
    expect(text).toContain('[redacted]');
    expect(text).toContain('[ip]');
  });

  it('caps and normalises stored error text', () => {
    expect(sanitizeEmailText('  a\r\n\r\n\r\nb  ')).toBe('a\n\nb');
    expect(sanitizeEmailText('123456789012', 10)).toBe('1234567...');
    expect(sanitizeEmailText(null)).toBe('');
  });

  it('validates the app base URL and refuses non-http schemes', () => {
    expect(normalizeBaseUrl('https://app.example.com/')).toBe('https://app.example.com');
    expect(normalizeBaseUrl('https://app.example.com/base/')).toBe('https://app.example.com/base');
    expect(normalizeBaseUrl('javascript:alert(1)')).toBe('https://pingoryx.vercel.app');
    expect(normalizeBaseUrl('')).toBe('https://pingoryx.vercel.app');
  });

  it('builds links only for the validated app base and encodes identifiers', () => {
    const links = buildAppLinks(
      makeContext({
        appBaseUrl: 'https://app.example.com/',
        workspace: { id: 'ws 1' },
        monitor: { id: 'mon/1' },
        incident: { id: 'inc 1' },
      }),
    );
    expect(links.dashboard).toBe('https://app.example.com/dashboard?workspace=ws%201');
    expect(links.monitor).toBe('https://app.example.com/monitors/mon%2F1?workspace=ws%201');
    expect(links.incident).toBe(
      'https://app.example.com/incidents?workspace=ws%201&incident=inc%201',
    );
    expect(links.notifications).toBe('https://app.example.com/notifications?workspace=ws%201');
  });
});
