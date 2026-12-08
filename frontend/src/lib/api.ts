/**
 * Typed data access for Pingoryx. Every call runs through RLS with the Clerk session
 * token attached by the client, so the database — not the browser — decides what the
 * caller may read or write.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AlertHistoryItem,
  AuthType,
  Check,
  HttpMethod,
  Incident,
  Invitation,
  Member,
  Monitor,
  MonitorSecretStatus,
  NotificationPrefs,
  Profile,
  PublicStatusPage,
  ResponseAssertion,
  StatusPage,
  Workspace,
  WorkspaceAnalytics,
  WorkspaceKind,
  WorkspaceRole,
} from './types';

type QueryResult<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;

async function unwrap<T>(query: QueryResult<T>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as T;
}

export interface MonitorInput {
  name: string;
  description: string | null;
  url: string;
  method: HttpMethod;
  expected_status_code: number;
  timeout_seconds: number;
  check_interval: number;
  response_assertions: ResponseAssertion[];
  is_active: boolean;
}

export interface MonitorSecretsInput {
  headers: Record<string, string>;
  request_body: string | null;
  auth_type: AuthType;
  auth_config: Record<string, string>;
}

/* ------------------------------------------------------------------ profile */

export function syncProfile(
  client: SupabaseClient,
  data: { email: string; firstName?: string | null; lastName?: string | null; avatarUrl?: string | null },
): Promise<Profile> {
  return unwrap(
    client.rpc('sync_user_profile', {
      p_email: data.email,
      p_first_name: data.firstName ?? null,
      p_last_name: data.lastName ?? null,
      p_avatar_url: data.avatarUrl ?? null,
    }),
  );
}

export function updateProfile(
  client: SupabaseClient,
  userId: string,
  patch: { first_name?: string | null; last_name?: string | null; full_name?: string | null },
): Promise<Profile> {
  return unwrap(client.from('user_profiles').update(patch).eq('id', userId).select().single());
}

/* --------------------------------------------------------------- workspaces */

export const fetchWorkspaces = (client: SupabaseClient): Promise<Workspace[]> =>
  unwrap(client.from('organizations').select('*').order('created_at', { ascending: true }));

export const fetchMemberships = (
  client: SupabaseClient,
): Promise<Array<{ organization_id: string; role: WorkspaceRole; status: string }>> =>
  unwrap(client.from('workspace_memberships').select('organization_id, role, status'));

export function createWorkspace(
  client: SupabaseClient,
  kind: WorkspaceKind,
  data: { name?: string | null; slug?: string | null; logoUrl?: string | null; description?: string | null },
): Promise<Workspace> {
  return unwrap(
    client.rpc('create_workspace', {
      p_kind: kind,
      p_name: data.name ?? null,
      p_slug: data.slug ?? null,
      p_logo_url: data.logoUrl ?? null,
      p_description: data.description ?? null,
    }),
  );
}

export function updateWorkspace(
  client: SupabaseClient,
  id: string,
  patch: Partial<Pick<Workspace, 'name' | 'description' | 'logo_url'>>,
): Promise<Workspace> {
  return unwrap(client.from('organizations').update(patch).eq('id', id).select().single());
}

export function deleteWorkspace(client: SupabaseClient, id: string): Promise<null> {
  return unwrap(client.from('organizations').delete().eq('id', id).select().maybeSingle());
}

/* ------------------------------------------------------------------ members */

export async function fetchMembers(client: SupabaseClient, workspaceId: string): Promise<Member[]> {
  const memberships = await unwrap<Member[]>(
    client
      .from('workspace_memberships')
      .select('*')
      .eq('organization_id', workspaceId)
      .order('joined_at', { ascending: true }),
  );

  if (memberships.length === 0) return [];

  const profiles = await unwrap<NonNullable<Member['profile']>[]>(
    client
      .from('user_profiles')
      .select('id, email, full_name, first_name, last_name, avatar_url')
      .in('id', memberships.map((m) => m.user_id))
      .returns<NonNullable<Member['profile']>[]>(),
  );

  const byId = new Map(profiles.map((p) => [p.id, p]));
  return memberships.map((m) => ({ ...m, profile: byId.get(m.user_id) ?? null }));
}

export function updateMemberRole(
  client: SupabaseClient,
  membershipId: string,
  role: WorkspaceRole,
): Promise<Member> {
  return unwrap(client.from('workspace_memberships').update({ role }).eq('id', membershipId).select().single());
}

export function removeMember(client: SupabaseClient, membershipId: string): Promise<null> {
  return unwrap(client.from('workspace_memberships').delete().eq('id', membershipId).select().maybeSingle());
}

export const fetchInvitations = (client: SupabaseClient, workspaceId: string): Promise<Invitation[]> =>
  unwrap(
    client
      .from('workspace_invitations')
      .select('*')
      .eq('organization_id', workspaceId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),
  );

export function createInvitation(
  client: SupabaseClient,
  workspaceId: string,
  email: string,
  role: WorkspaceRole,
): Promise<Invitation> {
  return unwrap(
    client.rpc('create_workspace_invitation', {
      p_workspace: workspaceId,
      p_email: email,
      p_role: role,
    }),
  );
}

export function getInvitation(
  client: SupabaseClient,
  token: string,
): Promise<{
  email: string;
  role: WorkspaceRole;
  status: string;
  expires_at: string;
  workspace_name: string;
  workspace_kind: WorkspaceKind;
  workspace_logo: string | null;
} | null> {
  return unwrap(client.rpc('get_workspace_invitation', { p_token: token }));
}

export function acceptInvitation(client: SupabaseClient, token: string): Promise<Workspace> {
  return unwrap(client.rpc('accept_workspace_invitation', { p_token: token }));
}

/* ----------------------------------------------------------------- monitors */

export const fetchMonitors = (client: SupabaseClient, workspaceId: string): Promise<Monitor[]> =>
  unwrap(
    client
      .from('api_monitors')
      .select('*')
      .eq('organization_id', workspaceId)
      .order('created_at', { ascending: false }),
  );

export const fetchMonitor = (client: SupabaseClient, id: string): Promise<Monitor> =>
  unwrap(client.from('api_monitors').select('*').eq('id', id).single());

export function createMonitor(
  client: SupabaseClient,
  workspaceId: string,
  input: MonitorInput,
): Promise<Monitor> {
  return unwrap(
    client
      .from('api_monitors')
      .insert({ ...input, organization_id: workspaceId })
      .select()
      .single(),
  );
}

export function updateMonitor(
  client: SupabaseClient,
  id: string,
  patch: Partial<MonitorInput> & { is_active?: boolean },
): Promise<Monitor> {
  return unwrap(client.from('api_monitors').update(patch).eq('id', id).select().single());
}

export function deleteMonitor(client: SupabaseClient, id: string): Promise<null> {
  return unwrap(client.from('api_monitors').delete().eq('id', id).select().maybeSingle());
}

export function setMonitorSecrets(
  client: SupabaseClient,
  monitorId: string,
  secrets: MonitorSecretsInput,
): Promise<boolean> {
  return unwrap(
    client.rpc('set_monitor_secrets', {
      p_monitor_id: monitorId,
      p_headers: secrets.headers,
      p_request_body: secrets.request_body,
      p_auth_type: secrets.auth_type,
      p_auth_config: secrets.auth_config,
    }),
  );
}

export const getMonitorSecretStatus = (
  client: SupabaseClient,
  monitorId: string,
): Promise<MonitorSecretStatus> =>
  unwrap(client.rpc('get_monitor_secret_status', { p_monitor_id: monitorId }));

export const requestMonitorCheck = (client: SupabaseClient, monitorId: string): Promise<boolean> =>
  unwrap(client.rpc('request_monitor_check', { p_monitor_id: monitorId }));

/**
 * Permanently delete every recorded check for one monitor.
 *
 * Authorization, row locking and the deletion all happen inside the
 * `clear_monitor_check_history` RPC so a client cannot reach another tenant's history
 * or delete the monitor itself. The returned number is the deleted row count.
 */
export const clearMonitorCheckHistory = (
  client: SupabaseClient,
  monitorId: string,
): Promise<number> =>
  unwrap(client.rpc('clear_monitor_check_history', { p_monitor_id: monitorId }));

export const fetchChecks = (
  client: SupabaseClient,
  monitorId: string,
  limit = 100,
  since?: string,
): Promise<Check[]> => {
  let query = client
    .from('monitor_check_history')
    .select('*')
    .eq('monitor_id', monitorId)
    .order('check_at', { ascending: false })
    .limit(limit);
  if (since) query = query.gte('check_at', since);
  return unwrap(query);
};

/* ---------------------------------------------------------------- incidents */

export const fetchIncidents = (
  client: SupabaseClient,
  workspaceId: string,
  statuses?: Incident['status'][],
): Promise<Incident[]> => {
  let query = client
    .from('incidents')
    .select('*')
    .eq('organization_id', workspaceId)
    .order('detected_at', { ascending: false })
    .limit(200);
  if (statuses && statuses.length > 0) query = query.in('status', statuses);
  return unwrap(query);
};

/**
 * Acknowledge an open incident.
 *
 * The UI must not resolve incidents itself: recovery is owned by the worker's
 * `manage_incident_lifecycle` (two consecutive successful checks, a recovery alert and
 * duration metadata). A client-side `status = 'resolved'` could mark a still-failing
 * monitor as recovered and suppress its downtime alarm. Acknowledging is safe — it
 * records that a human saw the incident and cannot claim recovery.
 */
export async function acknowledgeIncident(client: SupabaseClient, id: string): Promise<Incident> {
  const updated = await unwrap<Incident | null>(
    client
      .from('incidents')
      .update({ status: 'acknowledged' })
      .eq('id', id)
      .eq('status', 'open')
      .select()
      .maybeSingle(),
  );
  if (!updated) {
    throw new Error('This incident is no longer open. It may already be acknowledged or resolved.');
  }
  return updated;
}

/* ---------------------------------------------------------------- analytics */

export function fetchAnalytics(
  client: SupabaseClient,
  workspaceId: string,
  from: Date,
  to: Date,
  monitorId?: string,
): Promise<WorkspaceAnalytics> {
  return unwrap(
    client.rpc('workspace_analytics', {
      p_workspace: workspaceId,
      p_from: from.toISOString(),
      p_to: to.toISOString(),
      p_monitor_id: monitorId ?? null,
    }),
  );
}

/* -------------------------------------------------------------- status pages */

export async function fetchStatusPages(client: SupabaseClient, workspaceId: string): Promise<StatusPage[]> {
  const pages = await unwrap<StatusPage[]>(
    client
      .from('status_pages')
      .select('*')
      .eq('organization_id', workspaceId)
      .order('created_at', { ascending: true }),
  );
  if (pages.length === 0) return pages;

  const links = await unwrap<Array<{ status_page_id: string; monitor_id: string }>>(
    client
      .from('status_page_monitors')
      .select('status_page_id, monitor_id')
      .in('status_page_id', pages.map((p) => p.id)),
  );

  return pages.map((page) => ({
    ...page,
    monitor_ids: links.filter((l) => l.status_page_id === page.id).map((l) => l.monitor_id),
  }));
}

export function createStatusPage(
  client: SupabaseClient,
  workspaceId: string,
  data: { name: string; slug: string; description: string | null; is_public: boolean },
): Promise<StatusPage> {
  return unwrap(
    client
      .from('status_pages')
      .insert({ ...data, organization_id: workspaceId })
      .select()
      .single(),
  );
}

export function updateStatusPage(
  client: SupabaseClient,
  id: string,
  patch: Partial<Pick<StatusPage, 'name' | 'slug' | 'description' | 'is_public'>>,
): Promise<StatusPage> {
  return unwrap(client.from('status_pages').update(patch).eq('id', id).select().single());
}

export function deleteStatusPage(client: SupabaseClient, id: string): Promise<null> {
  return unwrap(client.from('status_pages').delete().eq('id', id).select().maybeSingle());
}

export async function setStatusPageMonitors(
  client: SupabaseClient,
  pageId: string,
  monitorIds: string[],
): Promise<void> {
  await unwrap<unknown[]>(client.from('status_page_monitors').delete().eq('status_page_id', pageId).select());
  if (monitorIds.length === 0) return;
  await unwrap<unknown[]>(
    client
      .from('status_page_monitors')
      .insert(monitorIds.map((monitor_id) => ({ status_page_id: pageId, monitor_id })))
      .select(),
  );
}

export const fetchPublicStatusPage = (
  client: SupabaseClient,
  slug: string,
): Promise<PublicStatusPage | null> => unwrap(client.rpc('get_public_status_page', { p_slug: slug }));

/* ----------------------------------------------------------- notifications */

export async function fetchNotificationPrefs(
  client: SupabaseClient,
  userId: string,
): Promise<NotificationPrefs> {
  const existing = await unwrap<NotificationPrefs | null>(
    client.from('notification_preferences').select('*').eq('user_id', userId).maybeSingle(),
  );
  if (existing) return existing;
  return unwrap(
    client.from('notification_preferences').insert({ user_id: userId }).select().single(),
  );
}

export function saveNotificationPrefs(
  client: SupabaseClient,
  userId: string,
  prefs: Partial<NotificationPrefs>,
): Promise<NotificationPrefs> {
  return unwrap(
    client.from('notification_preferences').update(prefs).eq('user_id', userId).select().single(),
  );
}

export const fetchAlertHistory = (
  client: SupabaseClient,
  workspaceId: string,
  limit = 50,
): Promise<AlertHistoryItem[]> =>
  unwrap(
    client
      .from('alert_history')
      .select('*')
      .eq('organization_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(limit),
  );
