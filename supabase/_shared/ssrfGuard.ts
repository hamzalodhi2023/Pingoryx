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

const ALLOWED_PORTS = [80, 443, 8080, 8443];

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
    if (value === '::' || value === '::1') return true;
    if (/^0{0,4}:0{0,4}:0{0,4}:0{0,4}:0{0,4}:0{0,4}:0{0,4}:0{0,4}$/.test(value)) return true;
    if (/^fe[89ab][0-9a-f]:/.test(value)) return true;          // fe80::/10
    if (/^f[cd][0-9a-f]{2}:/.test(value)) return true;          // fc00::/7
    if (/^ff[0-9a-f]{2}:/.test(value)) return true;             // ff00::/8
    if (value.startsWith('::ffff:')) return isPrivateIP(value.slice(7));
    // IPv4 embedded in the last 32 bits (e.g. 64:ff9b::7f00:1)
    const tail = value.split(':').slice(-2).join(':');
    if (/^[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(tail)) {
      const [hi, lo] = tail.split(':').map((h) => Number.parseInt(h, 16));
      const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      if (isPrivateIP(ipv4)) return true;
    }
    return false;
  }

  return true;
}

function isBlockedHostname(hostname: string): boolean {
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
