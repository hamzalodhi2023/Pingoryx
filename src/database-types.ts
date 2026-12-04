/**
 * Database types for Pingoryx backend.
 * These types keep database and application types consistent.
 * Auto-generated from Supabase SQL migrations.
 * 
 * NOTE: Keep in sync with the SQL migration files in migrations/ directory.
 */

export interface UserProfile {
  id: string; // UUID stored as string
  email: string;
  full_name?: string | null;
  avatar_url?: string | null;
  organization_id?: string | null; // UUID | null
  role: 'owner' | 'admin' | 'member' | 'viewer';
  created_at: string; // ISO timestamp
  updated_at: string; // ISO timestamp
}

export interface Organization {
  id: string; // UUID stored as string
  name: string;
  slug: string;
  description?: string | null;
  logo_url?: string | null;
  status: 'active' | 'archived' | 'suspended';
  created_at: string; // ISO timestamp
  updated_at: string; // ISO timestamp
}

export interface WorkspaceMembership {
  id: string; // UUID stored as string
  user_id: string; // UUID
  organization_id: string; // UUID
  role: 'owner' | 'admin' | 'member' | 'viewer';
  status: 'active' | 'invited' | 'suspended' | 'left';
  joined_at: string; // ISO timestamp
  left_at?: string | null; // ISO timestamp | null
}

export interface ApiMonitor {
  id: string; // UUID stored as string
  organization_id: string; // UUID
  name: string;
  url: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'HEAD' | 'OPTIONS';
  headers: Record<string, string>;
  auth_type: 'none' | 'bearer' | 'api_key' | 'basic';
  auth_config: Record<string, unknown>;
  expected_status_code: number;
  timeout_seconds: number;
  check_interval: number;
  is_active: boolean;
  last_check?: string | null; // ISO timestamp
  next_check?: string | null; // ISO timestamp
  consecutive_failures?: number;
  consecutive_successes?: number;
  created_at: string; // ISO timestamp
  updated_at: string; // ISO timestamp
}

export interface MonitorCheckHistory {
  id: string; // UUID stored as string
  monitor_id: string; // UUID
  check_at: string; // ISO timestamp
  status_code?: number | null;
  response_time_ms?: number | null;
  status: 'up' | 'down' | 'error' | 'timeout';
  error_message?: string | null;
  latency_warning: boolean;
  success: boolean;
  created_at: string; // ISO timestamp
}

export interface Incident {
  id: string; // UUID stored as string
  monitor_id: string; // UUID
  organization_id: string; // UUID
  title: string;
  description?: string | null;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'acknowledged' | 'resolved' | 'closed';
  detected_at: string; // ISO timestamp
  resolved_at?: string | null; // ISO timestamp | null
  resolved_by?: string | null; // UUID | null
  metadata: Record<string, unknown>;
  created_at: string; // ISO timestamp
  updated_at: string; // ISO timestamp
}

export interface NotificationPreferences {
  id: string; // UUID stored as string
  user_id: string; // UUID
  email_notifications: boolean;
  sms_notifications: boolean;
  webhook_notifications: boolean;
  webhook_url?: string | null;
  incident_severity_levels: ('low' | 'medium' | 'high' | 'critical')[];
  check_notifications: boolean;
  quiet_hours_start?: string | null; // ISO timestamp | null
  quiet_hours_end?: string | null; // ISO timestamp | null
  created_at: string; // ISO timestamp
  updated_at: string; // ISO timestamp
}

/** ============================================================
 * Insert Types (for creating new records)
 * ============================================================ */

export interface InsertUserProfile {
  id?: string;
  email: string;
  full_name?: string | null;
  avatar_url?: string | null;
  organization_id?: string | null;
  role?: 'owner' | 'admin' | 'member' | 'viewer';
}

export interface InsertOrganization {
  id?: string;
  name: string;
  slug: string;
  description?: string | null;
  logo_url?: string | null;
  status?: 'active' | 'archived' | 'suspended';
}

export interface InsertWorkspaceMembership {
  id?: string;
  user_id: string;
  organization_id: string;
  role?: 'owner' | 'admin' | 'member' | 'viewer';
  status?: 'active' | 'invited' | 'suspended' | 'left';
}

export interface InsertApiMonitor {
  id?: string;
  organization_id: string;
  name: string;
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'HEAD' | 'OPTIONS';
  headers?: Record<string, string>;
  auth_type?: 'none' | 'bearer' | 'api_key' | 'basic';
  auth_config?: Record<string, unknown>;
  expected_status_code?: number;
  timeout_seconds?: number;
  check_interval?: number;
  is_active?: boolean;
  last_check?: string | null;
  next_check?: string | null;
  consecutive_failures?: number;
  consecutive_successes?: number;
}

export interface InsertMonitorCheckHistory {
  id?: string;
  monitor_id: string;
  check_at?: string;
  status_code?: number;
  response_time_ms?: number;
  status?: 'up' | 'down' | 'error' | 'timeout';
  error_message?: string;
  latency_warning?: boolean;
  success?: boolean;
}

export interface InsertIncident {
  id?: string;
  monitor_id: string;
  organization_id: string;
  title: string;
  description?: string | null;
  severity?: 'low' | 'medium' | 'high' | 'critical';
  status?: 'open' | 'acknowledged' | 'resolved' | 'closed';
}

export interface InsertNotificationPreferences {
  id?: string;
  user_id: string;
  email_notifications?: boolean;
  sms_notifications?: boolean;
  webhook_notifications?: boolean;
  webhook_url?: string | null;
  incident_severity_levels?: ('low' | 'medium' | 'high' | 'critical')[];
  check_notifications?: boolean;
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
}

/** ============================================================
 * Update Types
 * ============================================================ */

export interface UpdateUserProfile {
  full_name?: string | null;
  avatar_url?: string | null;
  organization_id?: string | null;
  role?: 'owner' | 'admin' | 'member' | 'viewer';
}

export interface UpdateOrganization {
  name?: string;
  description?: string | null;
  logo_url?: string | null;
  status?: 'active' | 'archived' | 'suspended';
}

export interface UpdateWorkspaceMembership {
  role?: 'owner' | 'admin' | 'member' | 'viewer';
  status?: 'active' | 'invited' | 'suspended' | 'left';
}

export interface UpdateApiMonitor {
  name?: string;
  url?: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'HEAD' | 'OPTIONS';
  headers?: Record<string, string>;
  auth_type?: 'none' | 'bearer' | 'api_key' | 'basic';
  auth_config?: Record<string, unknown>;
  expected_status_code?: number;
  timeout_seconds?: number;
  check_interval?: number;
  is_active?: boolean;
}

export interface UpdateIncident {
  title?: string;
  description?: string | null;
  severity?: 'low' | 'medium' | 'high' | 'critical';
  status?: 'open' | 'acknowledged' | 'resolved' | 'closed';
  resolved_at?: string | null;
  resolved_by?: string | null;
}

/** ============================================================
 * Query/Filter Types
 * ============================================================ */

export interface OrganizationFilters {
  status?: 'active' | 'archived' | 'suspended';
  search?: string;
}

export interface MonitorFilters {
  organization_id?: string;
  is_active?: boolean;
  search?: string;
}

export interface IncidentFilters {
  severity?: 'low' | 'medium' | 'high' | 'critical';
  status?: 'open' | 'acknowledged' | 'resolved' | 'closed';
  organization_id?: string;
}