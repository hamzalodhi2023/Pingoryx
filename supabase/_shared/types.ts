/** Shared types for Pingoryx Edge Functions. */

export interface ClaimedMonitor {
  id: string;
  organization_id: string;
  name: string;
  url: string;
  method: string;
  headers: Record<string, string> | null;
  request_body: string | null;
  auth_type: 'none' | 'bearer' | 'api_key' | 'basic';
  auth_config: Record<string, unknown> | null;
  expected_status_code: number;
  timeout_seconds: number;
  check_interval: number;
  response_assertions: ResponseAssertion[] | null;
  consecutive_failures: number;
  consecutive_successes: number;
}

export interface ResponseAssertion {
  /** Dot path into the JSON body, e.g. "status" or "data.items.0.id". */
  path: string;
  /** Expected JSON string value (compared as text). */
  equals: string;
}

export interface MonitorCheckResult {
  monitorId: string;
  status: 'up' | 'down' | 'error' | 'timeout';
  success: boolean;
  statusCode: number | null;
  responseTime: number;
  errorMessage?: string;
}

export interface QueuedAlert {
  id: string;
  organization_id: string;
  monitor_id: string | null;
  incident_id: string | null;
  event: 'down' | 'recovered';
  attempts: number;
  created_at?: string;
  claimed_at?: string | null;
  last_error?: string | null;
}
