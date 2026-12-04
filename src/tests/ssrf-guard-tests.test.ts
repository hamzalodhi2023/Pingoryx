import { describe, it, expect } from 'vitest';
import {
  isPrivateIP,
  isBlockedHostname,
  isAllowedPort,
  validateUrlSync,
  sanitizeErrorMessage,
  redactSensitiveHeaders,
} from '../lib/ssrf-guard';

describe('SSRF Guard - IP Address Validation', () => {
  describe('Private IPv4 ranges', () => {
    it('should reject 10.0.0.0/8', () => {
      expect(isPrivateIP('10.0.0.1')).toBe(true);
      expect(isPrivateIP('10.255.255.255')).toBe(true);
    });

    it('should reject 172.16.0.0/12', () => {
      expect(isPrivateIP('172.16.0.1')).toBe(true);
      expect(isPrivateIP('172.31.255.255')).toBe(true);
      expect(isPrivateIP('172.32.0.1')).toBe(false);
      expect(isPrivateIP('172.15.0.1')).toBe(false);
    });

    it('should reject 192.168.0.0/16', () => {
      expect(isPrivateIP('192.168.0.1')).toBe(true);
      expect(isPrivateIP('192.168.255.255')).toBe(true);
      expect(isPrivateIP('192.169.0.1')).toBe(false);
    });

    it('should reject 127.0.0.0/8 (loopback)', () => {
      expect(isPrivateIP('127.0.0.1')).toBe(true);
      expect(isPrivateIP('127.255.255.255')).toBe(true);
    });

    it('should reject 169.254.0.0/16 (link-local)', () => {
      expect(isPrivateIP('169.254.0.1')).toBe(true);
      expect(isPrivateIP('169.254.169.254')).toBe(true);
    });

    it('should reject 224.0.0.0/4 (multicast)', () => {
      expect(isPrivateIP('224.0.0.1')).toBe(true);
      expect(isPrivateIP('239.255.255.255')).toBe(true);
    });

    it('should reject cloud metadata IP 169.254.169.254', () => {
      expect(isPrivateIP('169.254.169.254')).toBe(true);
    });

    it('should reject 100.64.0.0/10 (CGNAT)', () => {
      expect(isPrivateIP('100.64.0.1')).toBe(true);
      expect(isPrivateIP('100.127.255.255')).toBe(true);
      expect(isPrivateIP('100.63.0.1')).toBe(false);
    });

    it('should reject 0.0.0.0/8 (current network)', () => {
      expect(isPrivateIP('0.0.0.1')).toBe(true);
    });

    it('should reject 255.255.255.255 (broadcast)', () => {
      expect(isPrivateIP('255.255.255.255')).toBe(true);
    });

    it('should reject 198.18.0.0/15 (benchmarking)', () => {
      expect(isPrivateIP('198.18.0.1')).toBe(true);
      expect(isPrivateIP('198.19.255.255')).toBe(true);
      expect(isPrivateIP('198.20.0.1')).toBe(false);
    });

    it('should allow public IP addresses', () => {
      expect(isPrivateIP('8.8.8.8')).toBe(false);
      expect(isPrivateIP('1.1.1.1')).toBe(false);
      expect(isPrivateIP('203.0.113.1')).toBe(true); // TEST-NET-3
    });
  });

  describe('IPv6 validation', () => {
    it('should reject ::1 (loopback)', () => {
      expect(isPrivateIP('::1')).toBe(true);
    });

    it('should reject fe80::/10 (link-local)', () => {
      expect(isPrivateIP('fe80::1')).toBe(true);
      expect(isPrivateIP('fe90::1')).toBe(true);
      expect(isPrivateIP('fea0::1')).toBe(true);
      expect(isPrivateIP('feb0::1')).toBe(true);
    });

    it('should reject fc00::/7 (unique local)', () => {
      expect(isPrivateIP('fc00::1')).toBe(true);
      expect(isPrivateIP('fd00::1')).toBe(true);
    });

    it('should reject ff00::/8 (multicast)', () => {
      expect(isPrivateIP('ff00::1')).toBe(true);
      expect(isPrivateIP('ff02::1')).toBe(true);
    });

    it('should reject :: (unspecified)', () => {
      expect(isPrivateIP('::')).toBe(true);
    });

    it('should reject IPv4-mapped IPv6 addresses', () => {
      expect(isPrivateIP('::ffff:127.0.0.1')).toBe(true);
      expect(isPrivateIP('::ffff:10.0.0.1')).toBe(true);
    });
  });

  describe('Invalid IP formats', () => {
    it('should reject invalid IPv4', () => {
      expect(isPrivateIP('256.0.0.1')).toBe(true);
      expect(isPrivateIP('1.2.3')).toBe(true);
      expect(isPrivateIP('1.2.3.4.5')).toBe(true);
    });

    it('should reject unknown formats', () => {
      expect(isPrivateIP('not-an-ip')).toBe(true);
      expect(isPrivateIP('')).toBe(true);
    });
  });
});

describe('SSRF Guard - Hostname Validation', () => {
  it('should reject localhost', () => {
    expect(isBlockedHostname('localhost')).toBe(true);
    expect(isBlockedHostname('LOCALHOST')).toBe(true);
    expect(isBlockedHostname('sub.localhost')).toBe(true);
  });

  it('should reject cloud metadata endpoints', () => {
    expect(isBlockedHostname('169.254.169.254')).toBe(true);
    expect(isBlockedHostname('metadata.google.internal')).toBe(true);
    expect(isBlockedHostname('metadata')).toBe(true);
  });

  it('should reject internal TLDs', () => {
    expect(isBlockedHostname('foo.local')).toBe(true);
    expect(isBlockedHostname('foo.internal')).toBe(true);
    expect(isBlockedHostname('foo.corp')).toBe(true);
    expect(isBlockedHostname('foo.home')).toBe(true);
    expect(isBlockedHostname('foo.lan')).toBe(true);
    expect(isBlockedHostname('foo.intranet')).toBe(true);
  });

  it('should allow public hostnames', () => {
    expect(isBlockedHostname('example.com')).toBe(false);
    expect(isBlockedHostname('api.example.com')).toBe(false);
    expect(isBlockedHostname('google.com')).toBe(false);
  });
});

describe('SSRF Guard - Port Validation', () => {
  it('should allow standard ports', () => {
    expect(isAllowedPort(80)).toBe(true);
    expect(isAllowedPort(443)).toBe(true);
    expect(isAllowedPort(8080)).toBe(true);
    expect(isAllowedPort(8443)).toBe(true);
    expect(isAllowedPort(null)).toBe(true);
  });

  it('should reject non-standard ports', () => {
    expect(isAllowedPort(22)).toBe(false);
    expect(isAllowedPort(3306)).toBe(false);
    expect(isAllowedPort(6379)).toBe(false);
    expect(isAllowedPort(5432)).toBe(false);
    expect(isAllowedPort(27017)).toBe(false);
    expect(isAllowedPort(9200)).toBe(false);
  });
});

describe('SSRF Guard - URL Validation', () => {
  it('should reject invalid URL formats', () => {
    const result = validateUrlSync('not-a-url');
    expect(result.allowed).toBe(false);
    expect(result.error).toBe('Invalid URL format');
  });

  it('should reject non-HTTP schemes', () => {
    const schemes = ['ftp://example.com', 'file:///etc/passwd', 'gopher://example.com', 'mailto:test@example.com'];
    for (const scheme of schemes) {
      const result = validateUrlSync(scheme);
      expect(result.allowed).toBe(false);
      expect(result.error).toBe('Only HTTP and HTTPS URLs are allowed');
    }
  });

  it('should allow HTTP and HTTPS', () => {
    const httpResult = validateUrlSync('http://example.com');
    expect(httpResult.allowed).toBe(true);

    const httpsResult = validateUrlSync('https://example.com');
    expect(httpsResult.allowed).toBe(true);
  });

  it('should reject URLs with credentials', () => {
    const result = validateUrlSync('https://user:pass@example.com');
    expect(result.allowed).toBe(false);
    expect(result.error).toBe('URLs with credentials are not allowed');
  });

  it('should reject localhost', () => {
    const result = validateUrlSync('https://localhost/health');
    expect(result.allowed).toBe(false);
    expect(result.error).toBe('Hostname is not allowed for monitoring');
  });

  it('should reject cloud metadata endpoints', () => {
    const result = validateUrlSync('http://169.254.169.254/latest/meta-data/');
    expect(result.allowed).toBe(false);
  });

  it('should reject non-standard ports', () => {
    const result = validateUrlSync('https://example.com:22/health');
    expect(result.allowed).toBe(false);
    expect(result.error).toBe('Port 22 is not allowed for monitoring');
  });

  it('should reject private IP addresses', () => {
    const privateIPs = ['10.0.0.1', '172.16.0.1', '192.168.1.1'];
    for (const ip of privateIPs) {
      const result = validateUrlSync(`https://${ip}/health`);
      expect(result.allowed).toBe(false);
      expect(result.error).toBe('IP address is not allowed for monitoring');
    }
    // 127.0.0.1 is caught by hostname validation first
    const loopback = validateUrlSync('https://127.0.0.1/health');
    expect(loopback.allowed).toBe(false);
  });

  it('should reject cloud metadata paths', () => {
    const paths = [
      'https://example.com/latest/meta-data/',
      'https://example.com/metadata/v1',
      'https://example.com/computeMetadata/v1',
    ];
    for (const path of paths) {
      const result = validateUrlSync(path);
      expect(result.allowed).toBe(false);
      expect(result.error).toBe('URL path contains blocked pattern');
    }
  });

  it('should allow public URLs', () => {
    const result = validateUrlSync('https://example.com/health');
    expect(result.allowed).toBe(true);
    expect(result.safeUrl).toBe('https://example.com/health');
  });

  it('should reject IPv6 loopback', () => {
    const result = validateUrlSync('https://[::1]/health');
    expect(result.allowed).toBe(false);
    expect(result.error).toBe('IP address is not allowed for monitoring');
  });
});

describe('SSRF Guard - Error Sanitization', () => {
  it('should redact IP addresses', () => {
    const result = sanitizeErrorMessage('Connection failed to 192.168.1.1:443');
    expect(result).not.toContain('192.168.1.1');
    expect(result).toContain('[IP REDACTED]');
  });

  it('should redact credentials in URLs', () => {
    const result = sanitizeErrorMessage('Failed to connect to https://user:pass@example.com');
    expect(result).not.toContain('user:pass');
    expect(result).toContain('[CREDENTIALS REDACTED]');
  });

  it('should truncate long messages', () => {
    const longMessage = 'A'.repeat(600);
    const result = sanitizeErrorMessage(longMessage);
    expect(result.length).toBeLessThanOrEqual(500);
    expect(result.endsWith('...')).toBe(true);
  });
});

describe('SSRF Guard - Header Redaction', () => {
  it('should redact sensitive headers', () => {
    const headers = {
      'Authorization': 'Bearer secret-token',
      'X-API-Key': 'secret-key',
      'Content-Type': 'application/json',
      'Accept': 'text/html',
    };
    const redacted = redactSensitiveHeaders(headers);
    expect(redacted['Authorization']).toBe('[REDACTED]');
    expect(redacted['X-API-Key']).toBe('[REDACTED]');
    expect(redacted['Content-Type']).toBe('application/json');
    expect(redacted['Accept']).toBe('text/html');
  });

  it('should handle case-insensitive header names', () => {
    const headers = {
      'authorization': 'Bearer token',
      'AUTHORIZATION': 'Bearer token2',
      'x-api-key': 'key',
    };
    const redacted = redactSensitiveHeaders(headers);
    expect(redacted['authorization']).toBe('[REDACTED]');
    expect(redacted['AUTHORIZATION']).toBe('[REDACTED]');
    expect(redacted['x-api-key']).toBe('[REDACTED]');
  });
});