/** Row types mirroring migrations/20240101_015..019. */

export type WorkspaceKind = 'personal' | 'organization';
export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'viewer';
export type CheckStatus = 'up' | 'down' | 'error' | 'timeout';
export type IncidentStatus = 'open' | 'acknowledged' | 'resolved' | 'closed';
export type IncidentSeverity = 'low' | 'medium' | 'high' | 'critical';
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD';
export type AuthType = 'none' | 'bearer' | 'api_key' | 'basic';

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  kind: WorkspaceKind;
  created_by: string | null;
  status: 'active' | 'archived' | 'suspended';
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  avatar_url: string | null;
  organization_id: string | null;
  role: WorkspaceRole;
  created_at: string;
  updated_at: string;
}

export interface ResponseAssertion {
  path: string;
  equals: string;
}

export interface Monitor {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  url: string;
  method: HttpMethod;
  expected_status_code: number;
  timeout_seconds: number;
  check_interval: number;
  response_assertions: ResponseAssertion[];
  is_active: boolean;
  last_check: string | null;
  next_check: string | null;
  consecutive_failures: number;
  consecutive_successes: number;
  created_at: string;
  updated_at: string;
}

export interface Check {
  id: string;
  monitor_id: string;
  check_at: string;
  status_code: number | null;
  response_time_ms: number | null;
  status: CheckStatus;
  error_message: string | null;
  latency_warning: boolean;
  success: boolean;
}

export interface Incident {
  id: string;
  monitor_id: string;
  organization_id: string;
  title: string;
  description: string | null;
  severity: IncidentSeverity;
  status: IncidentStatus;
  detected_at: string;
  resolved_at: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface StatusPage {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  description: string | null;
  is_public: boolean;
  created_at: string;
  updated_at: string;
  monitor_ids?: string[];
}

export interface PublicStatusService {
  name: string;
  status: 'up' | 'down' | 'paused' | 'unknown';
  last_checked_at: string | null;
  uptime_24h: number | null;
  host: string;
}

export interface PublicStatusPage {
  name: string;
  slug: string;
  description: string | null;
  updated_at: string;
  services: PublicStatusService[];
  incidents: Array<{
    title: string;
    severity: IncidentSeverity;
    status: IncidentStatus;
    detected_at: string;
    resolved_at: string | null;
  }>;
}

export interface Member {
  id: string;
  user_id: string;
  organization_id: string;
  role: WorkspaceRole;
  status: 'active' | 'invited' | 'suspended' | 'left';
  joined_at: string;
  profile?: Pick<Profile, 'id' | 'email' | 'full_name' | 'first_name' | 'last_name' | 'avatar_url'> | null;
}

export interface Invitation {
  id: string;
  organization_id: string;
  email: string;
  role: WorkspaceRole;
  token: string;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  invited_by: string | null;
  created_at: string;
  expires_at: string;
}

export interface NotificationPrefs {
  id?: string;
  user_id?: string;
  email_notifications: boolean;
  notify_on_down: boolean;
  notify_on_recovery: boolean;
  notify_on_incident_update: boolean;
  alert_email: string | null;
  webhook_notifications: boolean;
  webhook_url: string | null;
  check_notifications: boolean;
}

export interface AlertHistoryItem {
  id: string;
  organization_id: string;
  monitor_id: string | null;
  channel: string;
  event: string;
  destination: string | null;
  status: string;
  error: string | null;
  created_at: string;
}

export interface AnalyticsTotals {
  total_monitors: number;
  operational_monitors: number;
  down_monitors: number;
  paused_monitors: number;
  unknown_monitors: number;
  total_checks: number;
  successful_checks: number;
  uptime_percentage: number | null;
  failure_rate: number | null;
  avg_response_ms: number | null;
  min_response_ms: number | null;
  max_response_ms: number | null;
  total_incidents: number;
  active_incidents: number;
  avg_resolution_seconds: number | null;
}

export interface AnalyticsBucket {
  bucket: string;
  checks: number;
  successful: number;
  avg_response_ms: number | null;
}

export interface AnalyticsMonitor {
  id: string;
  name: string;
  is_active: boolean;
  check_interval: number;
  last_status: CheckStatus | null;
  last_check: string | null;
  checks: number;
  successes: number;
  uptime_percentage: number | null;
  avg_response_ms: number | null;
  min_response_ms: number | null;
  max_response_ms: number | null;
}

export interface WorkspaceAnalytics {
  from: string;
  to: string;
  bucket: 'hour' | 'day';
  totals: AnalyticsTotals;
  series: AnalyticsBucket[];
  monitors: AnalyticsMonitor[];
}

export interface MonitorSecretStatus {
  configured: boolean;
  auth_type: AuthType;
  header_keys: string[];
  has_body: boolean;
}
