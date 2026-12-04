/**
 * Zod validation schemas for Pingoryx frontend.
 * These schemas validate data at the application layer,
 * ensuring consistency with database constraints and business rules.
 */

import { z } from 'zod';

/** ============================================================
 * User Profile Schemas
 * ============================================================ */

export const userProfileSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  full_name: z.string().optional().nullable(),
  avatar_url: z.string().url().optional().nullable(),
  organization_id: z.string().uuid().optional(),
  role: z.enum(['owner', 'admin', 'member', 'viewer']),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export type UserProfile = z.infer<typeof userProfileSchema>;

// Make role optional with default for insert operations
export const insertUserProfileSchema = userProfileSchema
  .pick({
    email: true,
    full_name: true,
    avatar_url: true,
    organization_id: true,
  })
  .extend({
    role: z.enum(['owner', 'admin', 'member', 'viewer']).default('member'),
  });
export type InsertUserProfile = z.infer<typeof insertUserProfileSchema>;

export const updateUserProfileSchema = userProfileSchema.partial().omit({ id: true, created_at: true, updated_at: true });
export type UpdateUserProfile = z.infer<typeof updateUserProfileSchema>;

/** ============================================================
 * Organization Schemas
 * ============================================================ */

export const organizationSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  slug: z.string().min(1),
  description: z.string().optional().nullable(),
  logo_url: z.string().url().optional().nullable(),
  status: z.enum(['active', 'archived', 'suspended']).default('active'),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export type Organization = z.infer<typeof organizationSchema>;

export const insertOrganizationSchema = organizationSchema.omit({ id: true, created_at: true, updated_at: true });
export type InsertOrganization = z.infer<typeof insertOrganizationSchema>;

export const updateOrganizationSchema = organizationSchema.partial().omit({ id: true, created_at: true, updated_at: true });
export type UpdateOrganization = z.infer<typeof updateOrganizationSchema>;

/** ============================================================
 * Workspace Membership Schemas
 * ============================================================ */

export const workspaceMembershipSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  organization_id: z.string().uuid(),
  role: z.enum(['owner', 'admin', 'member', 'viewer']).default('member'),
  status: z.enum(['active', 'invited', 'suspended', 'left']).default('active'),
  joined_at: z.string().datetime(),
  left_at: z.string().datetime().optional(),
});

export type WorkspaceMembership = z.infer<typeof workspaceMembershipSchema>;

export const insertWorkspaceMembershipSchema = workspaceMembershipSchema.omit({ id: true, joined_at: true, left_at: true });
export type InsertWorkspaceMembership = z.infer<typeof insertWorkspaceMembershipSchema>;

export const updateWorkspaceMembershipSchema = workspaceMembershipSchema.partial().omit({ id: true, joined_at: true, left_at: true });
export type UpdateWorkspaceMembership = z.infer<typeof updateWorkspaceMembershipSchema>;

/** ============================================================
 * API Monitor Schemas
 * ============================================================ */

export const apiMonitorSchema = z.object({
  id: z.string().uuid(),
  organization_id: z.string().uuid(),
  name: z.string().min(1),
  url: z.string().url(),
  method: z.enum(['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS']).default('GET'),
  headers: z.record(z.string(), z.string()).default({}),
  auth_type: z.enum(['none', 'bearer', 'api_key', 'basic']).default('none'),
  auth_config: z.record(z.string(), z.unknown()).default({}),
  expected_status_code: z.number().int().min(100).max(599).default(200),
  timeout_seconds: z.number().int().positive().default(5),
  check_interval: z.number().int().min(300).default(300),
  is_active: z.boolean().default(true),
  last_check: z.string().datetime().optional(),
  next_check: z.string().datetime().optional(),
  consecutive_failures: z.number().int().default(0),
  consecutive_successes: z.number().int().default(0),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export type ApiMonitor = z.infer<typeof apiMonitorSchema>;

export const insertApiMonitorSchema = apiMonitorSchema.omit({ id: true, created_at: true, updated_at: true });
export type InsertApiMonitor = z.infer<typeof insertApiMonitorSchema>;

export const updateApiMonitorSchema = apiMonitorSchema.partial().omit({ id: true, created_at: true, updated_at: true });
export type UpdateApiMonitor = z.infer<typeof updateApiMonitorSchema>;

/** ============================================================
 * Monitor Check History Schemas
 * ============================================================ */

export const monitorCheckHistorySchema = z.object({
  id: z.string().uuid(),
  monitor_id: z.string().uuid(),
  check_at: z.string().datetime(),
  status_code: z.number().int().optional(),
  response_time_ms: z.number().int().optional(),
  status: z.enum(['up', 'down', 'error', 'timeout']),
  error_message: z.string().optional(),
  latency_warning: z.boolean().default(false),
  success: z.boolean().default(true),
  created_at: z.string().datetime(),
});

export type MonitorCheckHistory = z.infer<typeof monitorCheckHistorySchema>;

export const insertMonitorCheckHistorySchema = monitorCheckHistorySchema.omit({ id: true, check_at: true, created_at: true });
export type InsertMonitorCheckHistory = z.infer<typeof insertMonitorCheckHistorySchema>;

/** ============================================================
 * Incident Schemas
 * ============================================================ */

export const incidentSchema = z.object({
  id: z.string().uuid(),
  monitor_id: z.string().uuid(),
  organization_id: z.string().uuid(),
  title: z.string().min(1),
  description: z.string().optional(),
  severity: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  status: z.enum(['open', 'acknowledged', 'resolved', 'closed']).default('open'),
  detected_at: z.string().datetime(),
  resolved_at: z.string().datetime().optional(),
  resolved_by: z.string().uuid().optional(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export type Incident = z.infer<typeof incidentSchema>;

export const insertIncidentSchema = incidentSchema.omit({ id: true, detected_at: true, resolved_at: true, resolved_by: true, created_at: true, updated_at: true });
export type InsertIncident = z.infer<typeof insertIncidentSchema>;

export const updateIncidentSchema = incidentSchema.partial().omit({ id: true, detected_at: true, created_at: true, updated_at: true });
export type UpdateIncident = z.infer<typeof updateIncidentSchema>;

/** ============================================================
 * Notification Preferences Schemas
 * ============================================================ */

export const notificationPreferencesSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  email_notifications: z.boolean().default(true),
  sms_notifications: z.boolean().default(false),
  webhook_notifications: z.boolean().default(false),
  webhook_url: z.string().url().optional(),
  incident_severity_levels: z.array(z.enum(['low', 'medium', 'high', 'critical'])).default(['low', 'medium', 'high', 'critical']),
  check_notifications: z.boolean().default(true),
  quiet_hours_start: z.string().datetime().optional(),
  quiet_hours_end: z.string().datetime().optional(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;

export const insertNotificationPreferencesSchema = notificationPreferencesSchema.omit({ id: true, created_at: true, updated_at: true });
export type InsertNotificationPreferences = z.infer<typeof insertNotificationPreferencesSchema>;

export const updateNotificationPreferencesSchema = notificationPreferencesSchema.partial().omit({ id: true, created_at: true, updated_at: true });
export type UpdateNotificationPreferences = z.infer<typeof updateNotificationPreferencesSchema>;

/** ============================================================
 * Query/Filter Schemas
 * ============================================================ */

export const organizationFiltersSchema = z.object({
  status: z.enum(['active', 'archived', 'suspended']).optional(),
  search: z.string().optional(),
});

export type OrganizationFilters = z.infer<typeof organizationFiltersSchema>;

export const monitorFiltersSchema = z.object({
  organization_id: z.string().uuid().optional(),
  is_active: z.boolean().optional(),
  search: z.string().optional(),
});

export type MonitorFilters = z.infer<typeof monitorFiltersSchema>;

export const incidentFiltersSchema = z.object({
  severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  status: z.enum(['open', 'acknowledged', 'resolved', 'closed']).optional(),
  organization_id: z.string().uuid().optional(),
});

export type IncidentFilters = z.infer<typeof incidentFiltersSchema>;

/** ============================================================
 * Default values for insertion when not specified
 * ============================================================ */

// Default values for insertion when not specified
export const defaultInsertUserProfile: Partial<InsertUserProfile> = { role: 'member' };
export const defaultInsertApiMonitor: Partial<InsertApiMonitor> = {
  method: 'GET',
  headers: {},
  auth_type: 'none',
  expected_status_code: 200,
  timeout_seconds: 5,
  check_interval: 300,
  is_active: true,
};
export const defaultInsertIncident: Partial<InsertIncident> = {
  severity: 'medium',
  status: 'open',
};
export const defaultInsertNotificationPreferences: Partial<InsertNotificationPreferences> = {
  email_notifications: true,
  sms_notifications: false,
  webhook_notifications: false,
  incident_severity_levels: ['low', 'medium', 'high', 'critical'],
  check_notifications: true,
};