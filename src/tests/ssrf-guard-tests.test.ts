/**
 * SSRF guard tests.
 *
 * These run against the guard the Edge Function actually deploys
 * (`supabase/_shared/ssrfGuard.ts`), not a copy. The previous suite imported a
 * duplicate implementation under `src/lib/`, so the tests passed while the deployed
 * code diverged; that duplicate has been removed.
 *
 * `validateUrlForMonitoring` resolves DNS through `Deno.resolveDns`. The tests shim it
 * so hostname resolution (including the private-address check) is exercised offline.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  isPrivateIP,
  isBlockedHostname,
  isAllowedPort,
  isBlockedPath,
  headersForRedirect,
  validateUrlForMonitoring,
  sanitizeErrorMessage,
  redactSensitiveHeaders,
} from '../../supabase/_shared/ssrfGuard.ts';

const DNS: Record<string, string[]> = {
  'example.com': ['93.184.216.34'],
  'api.example.com': ['93.184.216.34'],
  // A public-looking hostname that resolves into a private range.
  'rebind.example': ['10.1.2.3'],
  'v6public.example': ['2606:2800:220:1:248:1893:25c8:1946'],
  'v6private.example': ['fd00::1'],
};

beforeEach(() => {
  (globalThis as unknown as { Deno: unknown }).Deno = {
    resolveDns: async (hostname: string) => {
      const records = DNS[hostname];
      if (!records) throw new Error('ENOTFOUND');
      return records;
    },
  };
});

describe('SSRF guard - private IPv4 ranges', () => {
  it('blocks RFC1918, loopback, link-local, CGNAT, multicast and reserved', () => {
    for (const ip of [
      '10.0.0.1',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.0.1',
      '127.0.0.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '240.0.0.1',
      '192.0.2.5',
      '198.18.0.1',
      '203.0.113.9',
    ]) {
      expect(isPrivateIP(ip), ip).toBe(true);
    }
  });

  it('allows public addresses', () => {
    expect(isPrivateIP('8.8.8.8')).toBe(false);
    expect(isPrivateIP('93.184.216.34')).toBe(false);
    expect(isPrivateIP('172.32.0.1')).toBe(false);
  });

  it('rejects malformed values', () => {
    expect(isPrivateIP('256.0.0.1')).toBe(true);
    expect(isPrivateIP('1.2.3')).toBe(true);
    expect(isPrivateIP('not-an-ip')).toBe(true);
    expect(isPrivateIP('')).toBe(true);
  });
});

describe('SSRF guard - IPv6', () => {
  it('blocks loopback, unspecified, ULA, link-local and multicast', () => {
    for (const ip of ['::1', '::', 'fe80::1', 'fd00::1', 'fc00::1', 'ff02::1']) {
      expect(isPrivateIP(ip), ip).toBe(true);
    }
  });

  it('blocks IPv4 embedded in the low 32 bits, in every notation', () => {
    for (const ip of [
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '0:0:0:0:0:ffff:127.0.0.1',
      '64:ff9b::7f00:1',
      '64:ff9b::a9fe:a9fe',
    ]) {
      expect(isPrivateIP(ip), ip).toBe(true);
    }
  });

  it('allows public IPv6', () => {
    expect(isPrivateIP('2606:2800:220:1:248:1893:25c8:1946')).toBe(false);
  });
});

describe('SSRF guard - hostnames, ports and paths', () => {
  it('blocks localhost, metadata and internal TLDs', () => {
    for (const host of [
      'localhost',
      'LOCALHOST',
      'sub.localhost',
      'metadata',
      'metadata.google.internal',
      'kubernetes.default.svc',
      'db.internal',
      'printer.local',
      'nas.lan',
    ]) {
      expect(isBlockedHostname(host), host).toBe(true);
    }
    expect(isBlockedHostname('example.com')).toBe(false);
  });

  it('allows only web ports', () => {
    expect(isAllowedPort(null)).toBe(true);
    expect(isAllowedPort(80)).toBe(true);
    expect(isAllowedPort(443)).toBe(true);
    expect(isAllowedPort(8080)).toBe(true);
    for (const port of [22, 3306, 5432, 6379, 9200, 27017]) {
      expect(isAllowedPort(port), String(port)).toBe(false);
    }
  });

  it('blocks cloud metadata paths', () => {
    expect(isBlockedPath('/latest/meta-data/iam/')).toBe(true);
    expect(isBlockedPath('/computeMetadata/v1/')).toBe(true);
    expect(isBlockedPath('/health')).toBe(false);
  });
});

describe('SSRF guard - URL validation', () => {
  it('rejects non-HTTP schemes and embedded credentials', async () => {
    for (const url of ['file:///etc/passwd', 'gopher://example.com', 'ftp://example.com']) {
      expect((await validateUrlForMonitoring(url)).allowed, url).toBe(false);
    }
    const creds = await validateUrlForMonitoring('https://user:pass@example.com/');
    expect(creds.allowed).toBe(false);
    expect(creds.error).toMatch(/credentials/i);
  });

  it('rejects metadata and loopback literals before any request', async () => {
    for (const url of [
      'http://169.254.169.254/latest/meta-data/',
      'http://localhost/',
      'http://127.0.0.1/',
      'http://[::1]/',
      'http://[::ffff:127.0.0.1]/',
      'http://[0:0:0:0:0:ffff:127.0.0.1]/',
      'http://2130706433/',
      'http://0177.0.0.1/',
    ]) {
      const result = await validateUrlForMonitoring(url);
      expect(result.allowed, url).toBe(false);
    }
  });

  it('rejects disallowed ports and DNS names that resolve private', async () => {
    expect((await validateUrlForMonitoring('https://example.com:22/')).allowed).toBe(false);
    const rebind = await validateUrlForMonitoring('https://rebind.example/');
    expect(rebind.allowed).toBe(false);
    expect(rebind.error).toMatch(/private or reserved/);
    const v6 = await validateUrlForMonitoring('https://v6private.example/');
    expect(v6.allowed).toBe(false);
  });

  it('allows public HTTP/HTTPS URLs', async () => {
    for (const url of ['https://example.com/health', 'http://api.example.com/v1']) {
      const result = await validateUrlForMonitoring(url);
      expect(result.allowed, url).toBe(true);
      expect(result.safeUrl).toBe(url);
    }
  });
});

describe('SSRF guard - redirect handling', () => {
  const headers = {
    authorization: 'Bearer secret-token',
    cookie: 'session=abc',
    'x-api-key': 'secret-key',
    'user-agent': 'Pingoryx-Monitor/1.0',
    accept: 'application/json',
  };

  it('keeps credentials on a same-origin redirect', () => {
    const out = headersForRedirect(headers, 'https://api.example.com/a', 'https://api.example.com/b');
    expect(out.authorization).toBe('Bearer secret-token');
    expect(out.cookie).toBe('session=abc');
    expect(out['x-api-key']).toBe('secret-key');
  });

  it('drops credentials on a cross-origin redirect', () => {
    const out = headersForRedirect(headers, 'https://api.example.com/a', 'https://evil.example/b');
    expect(out.authorization).toBeUndefined();
    expect(out.cookie).toBeUndefined();
    expect(out['x-api-key']).toBeUndefined();
    expect(out.accept).toBe('application/json');
    expect(out['user-agent']).toBe('Pingoryx-Monitor/1.0');
  });

  it('treats a scheme or port change as cross-origin', () => {
    const scheme = headersForRedirect(headers, 'https://api.example.com/a', 'http://api.example.com/b');
    expect(scheme.authorization).toBeUndefined();
    const port = headersForRedirect(headers, 'https://api.example.com/a', 'https://api.example.com:8443/b');
    expect(port.authorization).toBeUndefined();
  });

  it('fails closed on an unparseable URL', () => {
    expect(headersForRedirect(headers, 'https://api.example.com/a', 'not a url')).toEqual({});
  });

  it('is wired into the worker redirect path', async () => {
    const { readFileSync } = await import('node:fs');
    const worker = readFileSync(new URL('../..//supabase/functions/monitor-worker/index.ts', import.meta.url), 'utf8');
    expect(worker).toContain('headersForRedirect(headers, url, nextUrl)');
    expect(worker).toContain('hasBody = false');
  });
});

describe('SSRF guard - log hygiene', () => {
  it('redacts IPs, credentials and bearer tokens', () => {
    const message = sanitizeErrorMessage('connect to 10.0.0.5 failed: https://u:p@host authorization bearer abc.def');
    expect(message).not.toContain('10.0.0.5');
    expect(message).not.toContain('u:p@');
    expect(message).not.toContain('abc.def');
  });

  it('redacts sensitive headers case-insensitively', () => {
    const redacted = redactSensitiveHeaders({
      Authorization: 'Bearer x',
      AUTHORIZATION: 'Bearer y',
      'X-API-Key': 'k',
      Accept: 'text/html',
    });
    expect(redacted.Authorization).toBe('[redacted]');
    expect(redacted.AUTHORIZATION).toBe('[redacted]');
    expect(redacted['X-API-Key']).toBe('[redacted]');
    expect(redacted.Accept).toBe('text/html');
  });
});
