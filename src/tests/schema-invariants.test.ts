/**
 * Schema invariant tests.
 *
 * Pingoryx uses Clerk for identity, so there is no Supabase Auth session to sign in
 * with from a test runner (the old `signInWithEmail` tests exercised an API this
 * project no longer has). Row-level behaviour is verified by executing the migrations
 * and the RLS harness against PostgreSQL (see `migrations/` and the test report).
 *
 * These tests guard the properties of the SQL itself, so a regression such as "a new
 * table shipped without RLS" or "a policy went back to auth.uid()" fails here without
 * needing a database connection or any credential.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const migrationsDir = fileURLToPath(new URL('../../migrations/', import.meta.url));

const read = (name: string) => readFileSync(`${migrationsDir}${name}`, 'utf8');

/** SQL with `--` comments and `/* ... *​/` blocks removed, so prose cannot satisfy a check. */
function stripComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
}

const newMigrationFiles = readdirSync(migrationsDir)
  .filter((file) => /^20240101_0(1[5-9]|2[01])_.*\.sql$/.test(file))
  .sort();

const newSql = newMigrationFiles.map(read).join('\n');
const newSqlStripped = stripComments(newSql);

/** Tables that hold tenant data and therefore must be protected by RLS. */
const TENANT_TABLES = [
  'user_profiles',
  'organizations',
  'workspace_memberships',
  'api_monitors',
  'monitor_check_history',
  'incidents',
  'notification_preferences',
  'workspace_invitations',
  'status_pages',
  'status_page_monitors',
  'alert_queue',
  'alert_history',
  'audit_logs',
  'monitor_secrets',
];

describe('migration set 015-020', () => {
  it('ships the six ordered migrations that build the workspace schema', () => {
    expect(newMigrationFiles).toEqual([
      '20240101_015_workspace_schema.sql',
      '20240101_016_rls_clerk.sql',
      '20240101_017_workspace_functions.sql',
      '20240101_018_monitoring_engine.sql',
      '20240101_019_analytics_status_pages.sql',
      '20240101_020_leave_workspace.sql',
      '20240101_021_revoke_anon_table_access.sql',
    ]);
  });

  it('enables RLS on every tenant table', () => {
    const sql = read('20240101_015_workspace_schema.sql');
    // 015 enables RLS through a DO loop; the table list is what decides coverage.
    const rlsBlock = sql.slice(sql.indexOf('16. RLS enabled everywhere'));
    expect(rlsBlock).toContain("EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t)");
    const listMatch = rlsBlock.match(/FOREACH t IN ARRAY ARRAY\[([\s\S]*?)\]/);
    expect(listMatch).not.toBeNull();
    for (const table of TENANT_TABLES) {
      expect(listMatch![1]).toContain(`'${table}'`);
    }
  });

  it('gives every tenant table at least one policy except monitor_secrets', () => {
    const policies = read('20240101_016_rls_clerk.sql');
    for (const table of TENANT_TABLES) {
      const tablePolicies = policies.match(new RegExp(`CREATE POLICY[^;]*ON public\\.${table}\\b`, 'g')) ?? [];
      if (table === 'monitor_secrets') {
        expect(tablePolicies).toHaveLength(0);
      } else {
        expect(tablePolicies.length).toBeGreaterThan(0);
      }
    }
  });

  it('never identifies the caller with auth.uid()', () => {
    // auth.uid() casts `sub` to uuid; Clerk ids are text, so it always returns NULL.
    expect(newSqlStripped).not.toContain('auth.uid()');
    expect(read('20240101_016_rls_clerk.sql')).toContain("auth.jwt() ->> 'sub'");
  });

  it('keeps monitor secrets unreadable for clients', () => {
    expect(newSqlStripped).toContain('REVOKE ALL ON public.monitor_secrets FROM authenticated');
    expect(newSqlStripped).not.toMatch(/GRANT[^;]*ON public\.monitor_secrets[^;]*TO[^;]*authenticated/i);
    expect(newSqlStripped).not.toMatch(/CREATE POLICY[^;]*ON public\.monitor_secrets/i);
  });

  it('does not grant table access to anonymous users', () => {
    // Grid access for anon is limited to schema usage and the public status page RPC.
    // anon keeps only schema usage and EXECUTE on the public status page RPC, never a
    // table privilege.
    expect(newSqlStripped).toMatch(/REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon/i);
    const grantToAnon = newSqlStripped.match(
      /GRANT[^;]*ON (?:TABLE |ALL TABLES IN SCHEMA )\w[^;]*TO[^;]*\banon\b/gi,
    );
    expect(grantToAnon).toBeNull();
    for (const table of TENANT_TABLES) {
      expect(newSqlStripped).not.toMatch(new RegExp(`ON public\\.${table}[^;]*TO[^;]*\\banon\\b`, 'i'));
    }
  });

  it('pins search_path on every SECURITY DEFINER function', () => {
    // Match function headers only (up to the body delimiter), so prose in comments and
    // COMMENT ON statements cannot satisfy the check.
    const headers = newSqlStripped.match(/CREATE OR REPLACE FUNCTION[\s\S]*?\$\$/gi) ?? [];
    const definers = headers.filter((header) => /SECURITY DEFINER/i.test(header));
    expect(definers.length).toBeGreaterThan(10);
    for (const header of definers) {
      expect(header).toMatch(/SET search_path\s*=/);
    }
  });

  it('revokes PUBLIC execute before granting monitoring RPCs to service_role', () => {
    const engine = stripComments(read('20240101_018_monitoring_engine.sql'));
    expect(engine).toContain('FROM PUBLIC');
    // Check results and incidents are written by the worker only, never by clients.
    expect(engine).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.manage_incident_lifecycle[^;]*TO[^;]*authenticated/i);
    expect(engine).toMatch(/GRANT EXECUTE ON FUNCTION public\.manage_incident_lifecycle[^;]*TO service_role/);
  });

  it('prevents clients from inserting check results or incidents directly', () => {
    const policies = read('20240101_016_rls_clerk.sql');
    expect(policies).toContain('checks_no_client_insert');
    expect(policies).toContain('incidents_no_client_insert');
    expect(policies).toContain('incidents_no_client_delete');
    expect(policies).toContain('workspaces_no_direct_insert');
  });

  it('creates workspaces through a definer RPC that makes the caller the owner', () => {
    const functions = read('20240101_017_workspace_functions.sql');
    const createWorkspace = functions.slice(functions.indexOf('FUNCTION public.create_workspace'));
    expect(createWorkspace).toContain('SECURITY DEFINER');
    expect(createWorkspace.slice(0, 4000)).toContain("'owner'");
    // Personal workspaces need no organization, so one is created lazily per user.
    expect(createWorkspace.slice(0, 4000)).toContain("'personal'");
  });

  it('gates the last owner and honours the purge queue added in 020', () => {
    const last = read('20240101_020_leave_workspace.sql');
    expect(last).toContain('workspace_purge_queue');
    expect(last).toContain("RAISE EXCEPTION 'Promote another owner before leaving this workspace'");
    expect(last).toContain('ENABLE ROW LEVEL SECURITY');
  });

  it('exposes the public status page through a definer RPC, not raw table reads', () => {
    const analytics = read('20240101_019_analytics_status_pages.sql');
    expect(analytics).toContain('get_public_status_page');
    expect(analytics).toMatch(/GRANT EXECUTE ON FUNCTION public\.get_public_status_page[^;]*TO[^;]*anon/);
    expect(analytics).toContain('SECURITY DEFINER');
  });
});
