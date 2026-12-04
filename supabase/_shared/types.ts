/**
 * Shared types for Pingoryx Edge Functions
 */

export interface MonitorRecord {
  id: string;
  organization_id: string;
  name: string;
  url: string;
  method: string;
  headers: Record<string, string>;
  auth_type: string;
  auth_config: Record<string, unknown>;
  expected_status_code: number;
  timeout_seconds: number;
  check_interval: number;
  is_active: boolean;
  last_check: string | null;
  next_check: string | null;
  consecutive_failures: number;
  consecutive_successes: number;
}

export interface MonitorCheckResult {
  monitorId: string;
  url: string;
  status: 'up' | 'down' | 'error' | 'timeout';
  success: boolean;
  statusCode: number | null;
  responseTime: number;
  errorMessage?: string;
  latencyWarning: boolean;
}

export interface SSRFValidationResult {
  allowed: boolean;
  error?: string;
  safeUrl?: string;
  resolvedIPs?: string[];
}

export interface HTTPCheckConfig {
  url: string;
  method: string;
  headers: Record<string, string>;
  timeoutSeconds: number;
  expectedStatusCode: number;
  maxResponseSize: number;
}