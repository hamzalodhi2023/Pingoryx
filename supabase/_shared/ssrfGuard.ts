/**
 * SSRF Guard for Pingoryx Monitoring Worker
 * 
 * Validates URLs to prevent Server-Side Request Forgery attacks.
 * 
 * IMPORTANT: DNS validation alone does NOT completely prevent DNS rebinding
 * or TOCTOU (Time of Check to Time of Use) attacks. Complete SSRF protection
 * requires network-level egress isolation or DNS pinning, which may not be
 * available in all Supabase Edge Function environments.
 * 
 * This implementation provides best-effort SSRF protection within the
 * constraints of the Supabase Edge Function runtime.
 */

// Allowed ports for monitoring
const ALLOWED_PORTS = [80, 443, 8080, 8443];

// Cloud metadata endpoints to block
const BLOCKED_HOSTNAMES = [
  '169.254.169.254',
  '100.100.100.200',
  'fd00:ec2::254',
  'metadata.google.internal',
  'metadata',
  'kubernetes.default.svc',
  'localhost',
  '127.0.0.1',
  '::1',
  '0.0.0.0',
];

// Cloud metadata paths (for hostname-based blocking)
const BLOCKED_PATH_PATTERNS = [
  /\/latest\/meta-data/i,
  /\/metadata\/v1/i,
  /\/computeMetadata\/v1/i,
  /\/api\/instance/i,
  /\/secrets/i,
];

export interface SSRFValidationResult {
  allowed: boolean;
  error?: string;
  safeUrl?: string;
  resolvedIPs?: string[];
}

/**
 * Check if an IP address is in a private/reserved range
 */
function isPrivateIP(ip: string): boolean {
  // IPv4 checks
  if (ip.includes('.')) {
    const parts = ip.split('.');
    if (parts.length !== 4) return true; // Invalid format

    const octets = parts.map(p => parseInt(p, 10));
    if (octets.some(o => isNaN(o) || o < 0 || o > 255)) return true;

    const [a, b] = octets;

    // 10.0.0.0/8 (private)
    if (a === 10) return true;
    // 172.16.0.0/12 (private)
    if (a === 172 && b >= 16 && b <= 31) return true;
    // 192.168.0.0/16 (private)
    if (a === 192 && b === 168) return true;
    // 127.0.0.0/8 (loopback)
    if (a === 127) return true;
    // 169.254.0.0/16 (link-local)
    if (a === 169 && b === 254) return true;
    // 224.0.0.0/4 (multicast)
    if (a >= 224 && a <= 239) return true;
    // 240.0.0.0/4 (reserved)
    if (a >= 240 && a <= 255) return true;
    // 0.0.0.0/8 (current network)
    if (a === 0) return true;
    // 100.64.0.0/10 (CGNAT)
    if (a === 100 && b >= 64 && b <= 127) return true;
    // 192.0.0.0/24 (IETF protocol assignments)
    if (a === 192 && b === 0 && octets[2] === 0) return true;
    // 192.0.2.0/24 (TEST-NET-1)
    if (a === 192 && b === 0 && octets[2] === 2) return true;
    // 198.51.100.0/24 (TEST-NET-2)
    if (a === 198 && b === 51 && octets[2] === 100) return true;
    // 203.0.113.0/24 (TEST-NET-3)
    if (a === 203 && b === 0 && octets[2] === 113) return true;
    // 198.18.0.0/15 (benchmarking)
    if (a === 198 && (b === 18 || b === 19)) return true;
    // 255.255.255.255 (broadcast)
    if (ip === '255.255.255.255') return true;

    return false;
  }

  // IPv6 checks
  if (ip.includes(':')) {
    const lower = ip.toLowerCase();

    // ::1 (loopback)
    if (lower === '::1' || lower === '0000:0000:0000:0000:0000:0000:0000:0001') return true;
    // :: (unspecified)
    if (lower === '::' || lower === '0000:0000:0000:0000:0000:0000:0000:0000') return true;
    // fe80::/10 (link-local)
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) return true;
    // fc00::/7 (unique local)
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    // ff00::/8 (multicast)
    if (lower.startsWith('ff')) return true;
    // ::ffff:0:0/96 (IPv4-mapped) - check the IPv4 part
    if (lower.startsWith('::ffff:')) {
      const ipv4Part = lower.substring(7);
      return isPrivateIP(ipv4Part);
    }

    return false;
  }

  // Unknown format - reject
  return true;
}

/**
 * Check if a hostname is blocked
 */
function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();

  // Direct match against blocked hostnames
  if (BLOCKED_HOSTNAMES.includes(lower)) {
    return true;
  }

  // Check for cloud metadata patterns
  if (lower === 'metadata.google.internal' || lower === 'metadata') {
    return true;
  }

  // Check for localhost variations
  if (lower === 'localhost' || lower.endsWith('.localhost')) {
    return true;
  }

  // Check for .local TLD
  if (lower.endsWith('.local')) {
    return true;
  }

  // Check for internal TLDs
  const internalTLDs = ['.internal', '.corp', '.home', '.local', '.lan', '.intranet'];
  for (const tld of internalTLDs) {
    if (lower.endsWith(tld)) {
      return true;
    }
  }

  return false;
}

/**
 * Check if a port is allowed
 */
function isAllowedPort(port: number | null): boolean {
  if (port === null) return true; // Default port (80/443) will be used
  return ALLOWED_PORTS.includes(port);
}

/**
 * Validate URL for monitoring
 * Returns validation result with error message if rejected
 */
export async function validateUrlForMonitoring(urlString: string): Promise<SSRFValidationResult> {
  let parsedUrl: URL;

  try {
    parsedUrl = new URL(urlString);
  } catch {
    return { allowed: false, error: 'Invalid URL format' };
  }

  // 1. Scheme validation - only HTTP or HTTPS
  const scheme = parsedUrl.protocol.toLowerCase();
  if (scheme !== 'http:' && scheme !== 'https:') {
    return { allowed: false, error: 'Only HTTP and HTTPS URLs are allowed' };
  }

  // Prefer HTTPS, but allow HTTP if explicitly needed
  // (We don't enforce HTTPS-only since users may monitor HTTP endpoints)

  // 2. Block URL credentials
  if (parsedUrl.username || parsedUrl.password) {
    return { allowed: false, error: 'URLs with credentials are not allowed' };
  }

  // 3. Hostname validation
  const hostname = parsedUrl.hostname;

  if (isBlockedHostname(hostname)) {
    return { allowed: false, error: 'Hostname is not allowed for monitoring' };
  }

  // 4. Port validation
  const port = parsedUrl.port ? parseInt(parsedUrl.port, 10) : null;
  if (!isAllowedPort(port)) {
    return { allowed: false, error: `Port ${port} is not allowed for monitoring` };
  }

  // 5. Path validation - block cloud metadata paths
  const path = parsedUrl.pathname + parsedUrl.search;
  for (const pattern of BLOCKED_PATH_PATTERNS) {
    if (pattern.test(path)) {
      return { allowed: false, error: 'URL path contains blocked pattern' };
    }
  }

  // 6. DNS resolution validation
  // This is where we check if the hostname resolves to a public IP
  // Note: This provides TOCTOU protection but is not foolproof against DNS rebinding

  try {
    const ips = await resolveDns(hostname);

    // Check each resolved IP
    for (const ip of ips) {
      if (isPrivateIP(ip)) {
        return { allowed: false, error: 'Hostname resolves to a non-public IP address' };
      }
    }

    return {
      allowed: true,
      safeUrl: parsedUrl.toString(),
      resolvedIPs: ips,
    };
  } catch (dnsError) {
    return { allowed: false, error: 'DNS resolution failed' };
  }
}

/**
 * Resolve DNS for a hostname
 * Returns array of IP addresses (A and AAAA records)
 */
async function resolveDns(hostname: string): Promise<string[]> {
  const ips: string[] = [];

  try {
    // Use Deno's DNS resolver
    const records = await Deno.resolveDns(hostname, 'A');
    ips.push(...records);
  } catch {
    // A records may not exist, try AAAA
  }

  try {
    const records = await Deno.resolveDns(hostname, 'AAAA');
    ips.push(...records);
  } catch {
    // AAAA records may not exist
  }

  if (ips.length === 0) {
    throw new Error('No DNS records found');
  }

  return ips;
}

/**
 * Sanitize error messages to prevent information leakage
 */
export function sanitizeErrorMessage(error: string): string {
  // Remove IP addresses from error messages
  let sanitized = error.replace(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, '[IP REDACTED]');

  // Remove IPv6 addresses
  sanitized = sanitized.replace(/\b([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}\b/g, '[IP REDACTED]');

  // Remove URLs with credentials
  sanitized = sanitized.replace(/https?:\/\/[^:@]+:[^@]+@/g, 'https://[CREDENTIALS REDACTED]@');

  // Truncate to prevent excessive error message length
  if (sanitized.length > 500) {
    sanitized = sanitized.substring(0, 497) + '...';
  }

  return sanitized;
}

/**
 * Redact sensitive headers from logging
 */
export function redactSensitiveHeaders(headers: Record<string, string>): Record<string, string> {
  const redacted: Record<string, string> = {};
  const sensitiveHeaders = ['authorization', 'x-api-key', 'cookie', 'set-cookie', 'proxy-authorization'];

  for (const [key, value] of Object.entries(headers)) {
    if (sensitiveHeaders.includes(key.toLowerCase())) {
      redacted[key] = '[REDACTED]';
    } else {
      redacted[key] = value;
    }
  }

  return redacted;
}