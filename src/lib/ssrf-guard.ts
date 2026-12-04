/**
 * SSRF Guard - URL Validation for Pingoryx Monitoring
 * 
 * This module provides URL validation to prevent Server-Side Request Forgery.
 * It is used by the monitoring worker Edge Function.
 * 
 * IMPORTANT: DNS validation alone does NOT completely prevent DNS rebinding
 * or TOCTOU (Time of Check to Time of Use) attacks. Complete SSRF protection
 * requires network-level egress isolation or DNS pinning.
 */

// Allowed ports for monitoring
const ALLOWED_PORTS = [80, 443, 8080, 8443];

// Blocked hostnames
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

// Cloud metadata paths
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
export function isPrivateIP(ip: string): boolean {
  // IPv4 checks
  if (ip.includes('.') && !ip.includes(':')) {
    const parts = ip.split('.');
    if (parts.length !== 4) return true;

    const octets = parts.map(p => parseInt(p, 10));
    if (octets.some(o => isNaN(o) || o < 0 || o > 255)) return true;

    const [a, b, c, d] = octets;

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
    if (a === 192 && b === 0 && c === 0) return true;
    // 192.0.2.0/24 (TEST-NET-1)
    if (a === 192 && b === 0 && c === 2) return true;
    // 198.51.100.0/24 (TEST-NET-2)
    if (a === 198 && b === 51 && c === 100) return true;
    // 203.0.113.0/24 (TEST-NET-3)
    if (a === 203 && b === 0 && c === 113) return true;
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
export function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();

  // Direct match against blocked hostnames
  if (BLOCKED_HOSTNAMES.includes(lower)) {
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
export function isAllowedPort(port: number | null): boolean {
  if (port === null) return true;
  return ALLOWED_PORTS.includes(port);
}

/**
 * Check if a URL path contains blocked patterns
 */
export function isBlockedPath(path: string): boolean {
  for (const pattern of BLOCKED_PATH_PATTERNS) {
    if (pattern.test(path)) {
      return true;
    }
  }
  return false;
}

/**
 * Synchronous URL validation (without DNS resolution)
 * Used for initial validation before DNS checks
 */
export function validateUrlSync(urlString: string): SSRFValidationResult {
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
  if (isBlockedPath(path)) {
    return { allowed: false, error: 'URL path contains blocked pattern' };
  }

  // 6. Check if hostname is an IP address (direct)
  // If it's an IP, check if it's private
  if (hostname.includes('.') && !hostname.includes(':')) {
    const ipParts = hostname.split('.');
    if (ipParts.length === 4 && ipParts.every(p => /^\d+$/.test(p))) {
      if (isPrivateIP(hostname)) {
        return { allowed: false, error: 'IP address is not allowed for monitoring' };
      }
    }
  }

  // 7. Check IPv6 addresses in brackets
  if (hostname.startsWith('[') && hostname.endsWith(']')) {
    const ipv6 = hostname.slice(1, -1);
    if (isPrivateIP(ipv6)) {
      return { allowed: false, error: 'IP address is not allowed for monitoring' };
    }
  }

  return {
    allowed: true,
    safeUrl: parsedUrl.toString(),
  };
}

/**
 * Sanitize error messages to prevent information leakage
 */
export function sanitizeErrorMessage(error: string): string {
  let sanitized = error.replace(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, '[IP REDACTED]');
  sanitized = sanitized.replace(/\b([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}\b/g, '[IP REDACTED]');
  sanitized = sanitized.replace(/https?:\/\/[^:@]+:[^@]+@/g, 'https://[CREDENTIALS REDACTED]@');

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