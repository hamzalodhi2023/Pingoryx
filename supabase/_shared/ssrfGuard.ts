/**
 * Pingoryx SSRF guard (Edge Function runtime).
 *
 * Blocks loopback, private, link-local, CGNAT, multicast, reserved and cloud-metadata
 * destinations; only http/https; rejects embedded credentials; restricts ports; and
 * resolves DNS, rejecting hostnames that resolve to non-public addresses.
 *
 * LIMITATION (documented, not hidden): DNS validation is a check-then-use (TOCTOU)
 * pattern, so it reduces but does not eliminate DNS-rebinding risk. Full protection
 * requires network-level egress filtering, which shared Supabase Edge Functions do not
 * provide. Redirects are therefore not followed automatically: every hop is revalidated
 * by the caller with `validateUrlForMonitoring`.
 */

export const ALLOWED_PORTS = [80, 443, 8080, 8443];

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
  'kubernetes.default',
  'kubernetes.default.svc',
  'instance-data',
  '169.254.169.254',
  '100.100.100.200',
  'fd00:ec2::254',
]);

const BLOCKED_PATH_PATTERNS = [
  /\/latest\/meta-data/i,
  /\/metadata\/v1/i,
  /\/computeMetadata\/v1/i,
  /\/api\/instance/i,
];

/** Header names that carry credentials for the monitored API. */
const CREDENTIAL_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'apikey',
  'api-key',
  'x-auth-token',
]);

export interface SSRFValidationResult {
  allowed: boolean;
  error?: string;
  safeUrl?: string;
  resolvedIPs?: string[];
}

export function isPrivateIP(ip: string): boolean {
  const value = ip.trim().toLowerCase();

  if (value.includes('.') && !value.includes(':')) {
    const parts = value.split('.');
    if (parts.length !== 4) return true;
    const octets = parts.map((p) => Number.parseInt(p, 10));
    if (octets.some((o) => Number.isNaN(o) || o < 0 || o > 255)) return true;

    const [a, b, c] = octets;
    if (a === 0) return true;                                   // 0.0.0.0/8
    if (a === 10) return true;                                  // 10/8
    if (a === 127) return true;                                 // loopback
    if (a === 169 && b === 254) return true;                    // link-local + metadata
    if (a === 172 && b >= 16 && b <= 31) return true;           // 172.16/12
    if (a === 192 && b === 168) return true;                    // 192.168/16
    if (a === 100 && b >= 64 && b <= 127) return true;          // CGNAT
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;       // benchmarking
    if (a === 198 && b === 51 && c === 100) return true;        // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true;         // TEST-NET-3
    if (a >= 224) return true;                                  // multicast + reserved
    return false;
  }

  if (value.includes(':')) {
    // Parse the literal into bytes instead of pattern-matching text: a DNS server may
    // hand back any valid rendering ("0:0:0:0:0:ffff:127.0.0.1" instead of
    // "::ffff:7f00:1"), and text patterns miss those forms.
    const bytes = ipv6ToBytes(value);
    if (!bytes) return true; // unparseable IPv6 literal: fail closed

    if (bytes.every((b) => b === 0)) return true;                             // ::
    if (bytes.slice(0, 15).every((b) => b === 0) && bytes[15] === 1) return true; // ::1
    if (bytes[0] === 0xfe && (bytes[1] & 0xc0) === 0x80) return true;         // fe80::/10
    if ((bytes[0] & 0xfe) === 0xfc) return true;                             // fc00::/7
    if (bytes[0] === 0xff) return true;                                      // ff00::/8

    // IPv4 embedded in the low 32 bits: ::ffff:0:0/96 (mapped), ::/96 (compatible)
    // and 64:ff9b::/96 (NAT64).
    const mappedPrefix =
      bytes.slice(0, 10).every((b) => b === 0) && bytes[10] === 0xff && bytes[11] === 0xff;
    const compatiblePrefix = bytes.slice(0, 12).every((b) => b === 0);
    const nat64Prefix =
      bytes[0] === 0x00 && bytes[1] === 0x64 && bytes[2] === 0xff && bytes[3] === 0x9b &&
      bytes.slice(4, 12).every((b) => b === 0);
    if (mappedPrefix || compatiblePrefix || nat64Prefix) {
      const ipv4 = `${bytes[12]}.${bytes[13]}.${bytes[14]}.${bytes[15]}`;
      if (isPrivateIP(ipv4)) return true;
    }

    return false;
  }

  return true;
}

/** Expand any valid IPv6 literal (including a dotted-quad tail) into 16 bytes. */
function ipv6ToBytes(value: string): number[] | null {
  let v = value.trim().toLowerCase();
  if (v.startsWith('[') && v.endsWith(']')) v = v.slice(1, -1);
  if (v.includes('%')) v = v.split('%')[0]; // drop a zone id

  const lastColon = v.lastIndexOf(':');
  if (lastColon < 0) return null;
  const tail = v.slice(lastColon + 1);
  if (tail.includes('.')) {
    const parts = tail.split('.');
    if (parts.length !== 4) return null;
    const nums = parts.map((p) => Number.parseInt(p, 10));
    if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
    // Rewrite the dotted-quad tail as two hex groups, then expand normally.
    const hi = ((nums[0] << 8) | nums[1]).toString(16);
    const lo = ((nums[2] << 8) | nums[3]).toString(16);
    v = `${v.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = v.split('::');
  if (halves.length > 2) return null;
  const parse = (s: string) => (s === '' ? [] : s.split(':'));
  let groups = parse(halves[0]);
  if (halves.length === 2) {
    const right = parse(halves[1]);
    const missing = 8 - groups.length - right.length;
    if (missing < 0) return null;
    groups = [...groups, ...Array(missing).fill('0'), ...right];
  }
  if (groups.length !== 8) return null;

  const bytes: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    const n = Number.parseInt(group, 16);
    bytes.push((n >> 8) & 0xff, n & 0xff);
  }
  return bytes;
}

export function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(lower)) return true;
  if (lower.endsWith('.localhost') || lower.endsWith('.local')) return true;
  if (lower.endsWith('.internal') || lower.endsWith('.corp') || lower.endsWith('.home')) return true;
  if (lower.endsWith('.lan') || lower.endsWith('.intranet') || lower.endsWith('.svc')) return true;
  return false;
}

function normalizeIpLiteral(hostname: string): string | null {
  const unquoted = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname;
  return /^[0-9.]+$/.test(unquoted) || unquoted.includes(':') ? unquoted : null;
}

export function isAllowedPort(port: number | null): boolean {
  return port === null || ALLOWED_PORTS.includes(port);
}

export function isBlockedPath(path: string): boolean {
  return BLOCKED_PATH_PATTERNS.some((pattern) => pattern.test(path));
}

/**
 * Headers to send on a redirect. A redirect to a different origin must not receive the
 * monitor's stored credentials (or the Host/Content-Length of the previous request):
 * otherwise an API that redirects to a third party leaks its key. Same-origin redirects
 * keep every header so ordinary trailing-slash redirects still work.
 */
export function headersForRedirect(
  headers: Record<string, string>,
  fromUrl: string,
  toUrl: string,
): Record<string, string> {
  let sameOrigin: boolean;
  try {
    sameOrigin = new URL(fromUrl).origin === new URL(toUrl).origin;
  } catch {
    // Unparseable URL: fail closed and send no headers at all.
    return {};
  }
  if (sameOrigin) return headers;

  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    const name = key.toLowerCase();
    if (CREDENTIAL_HEADERS.has(name) || name === 'host' || name === 'content-length') continue;
    out[key] = value;
  }
  return out;
}

/**
 * Validate a URL before a request. Returns `allowed: false` with a client-safe reason.
 */
export async function validateUrlForMonitoring(rawUrl: string): Promise<SSRFValidationResult> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { allowed: false, error: 'Invalid URL format' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { allowed: false, error: 'Only HTTP and HTTPS URLs are allowed' };
  }
  if (parsed.username || parsed.password) {
    return { allowed: false, error: 'URLs must not embed credentials' };
  }
  if (parsed.hostname.length === 0) {
    return { allowed: false, error: 'URL has no hostname' };
  }
  if (isBlockedHostname(parsed.hostname)) {
    return { allowed: false, error: 'Destination hostname is not allowed' };
  }

  const port = parsed.port ? Number.parseInt(parsed.port, 10) : null;
  if (port !== null && !ALLOWED_PORTS.includes(port)) {
    return { allowed: false, error: `Port ${port} is not allowed for monitoring` };
  }

  const path = parsed.pathname + parsed.search;
  if (BLOCKED_PATH_PATTERNS.some((pattern) => pattern.test(path))) {
    return { allowed: false, error: 'URL path is blocked' };
  }

  const literal = normalizeIpLiteral(parsed.hostname);
  if (literal && isPrivateIP(literal)) {
    return { allowed: false, error: 'Private, loopback and metadata addresses are blocked' };
  }

  let resolved: string[] = [];
  try {
    resolved = await resolveDns(parsed.hostname);
  } catch {
    return { allowed: false, error: 'DNS resolution failed' };
  }
  if (resolved.length === 0) {
    return { allowed: false, error: 'Hostname did not resolve' };
  }
  for (const ip of resolved) {
    if (isPrivateIP(ip)) {
      return { allowed: false, error: 'Hostname resolves to a private or reserved address' };
    }
  }

  return { allowed: true, safeUrl: parsed.toString(), resolvedIPs: resolved };
}

async function resolveDns(hostname: string): Promise<string[]> {
  const ips: string[] = [];

  const literal = normalizeIpLiteral(hostname);
  if (literal) return [literal];

  try {
    for (const record of await Deno.resolveDns(hostname, 'A')) ips.push(record);
  } catch {
    // no A record
  }
  try {
    for (const record of await Deno.resolveDns(hostname, 'AAAA')) ips.push(record);
  } catch {
    // no AAAA record
  }

  return ips;
}

/** Remove destinations, credentials and IPs from error text before storing it. */
export function sanitizeErrorMessage(error: string): string {
  let sanitized = error.replace(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, '[ip]');
  sanitized = sanitized.replace(/\b([0-9a-f]{1,4}:){7}[0-9a-f]{1,4}\b/gi, '[ip]');
  sanitized = sanitized.replace(/(https?:\/\/)[^\s@]*@/gi, '$1[redacted]@');
  sanitized = sanitized.replace(/bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'bearer [redacted]');
  if (sanitized.length > 400) sanitized = `${sanitized.slice(0, 397)}...`;
  return sanitized;
}

/** Header names that must never be written to logs or error messages. */
export function redactSensitiveHeaders(headers: Record<string, string>): Record<string, string> {
  const sensitive = new Set([
    'authorization',
    'proxy-authorization',
    'x-api-key',
    'apikey',
    'api-key',
    'cookie',
    'set-cookie',
  ]);
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    out[key] = sensitive.has(key.toLowerCase()) ? '[redacted]' : value;
  }
  return out;
}
