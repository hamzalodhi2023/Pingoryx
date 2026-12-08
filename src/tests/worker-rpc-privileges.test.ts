/**
 * Regression tests for the worker RPC privilege hardening (migration 024).
 *
 * Supabase grants EXECUTE on new `public` functions to `anon` and `authenticated` by
 * default. Migrations 018/023 revoked from PUBLIC only, so a signed-in user could call
 * the worker RPCs over PostgREST and write into another tenant. These tests keep the
 * explicit revokes in place and fail if a later migration re-grants them.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const migrationsDir = fileURLToPath(new URL('../../migrations/', import.meta.url));
const cliDir = fileURLToPath(new URL('../../supabase/migrations/', import.meta.url));

const read = (name: string) => readFileSync(`${migrationsDir}${name}`, 'utf8');

function stripComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
}

/** Functions the worker (and only the worker) may call. */
const WORKER_RPCS = [
  'claim_due_monitors',
  'claim_pending_alerts',
  'update_monitor_check_result',
  'manage_incident_lifecycle',
  'record_alert_result',
  'prune_monitor_history',
];

const migrationFiles = readdirSync(migrationsDir)
  .filter((file) => file.endsWith('.sql'))
  .sort();

describe('worker RPC privilege hardening', () => {
  const sql = stripComments(read('20240101_024_worker_rpc_privilege_hardening.sql'));

  it('ships as migration 024 in both migration directories, byte-identical', () => {
    expect(migrationFiles).toContain('20240101_024_worker_rpc_privilege_hardening.sql');
    const repo = readFileSync(`${migrationsDir}20240101_024_worker_rpc_privilege_hardening.sql`, 'utf8');
    const cli = readFileSync(`${cliDir}20240101000024_worker_rpc_privilege_hardening.sql`, 'utf8');
    expect(cli).toBe(repo);
  });

  it('revokes EXECUTE from PUBLIC, anon and authenticated on every worker RPC', () => {
    for (const fn of WORKER_RPCS) {
      const pattern = new RegExp(
        `REVOKE ALL ON FUNCTION public\\.${fn}\\s*\\([\\s\\S]*?\\)\\s*FROM PUBLIC, anon, authenticated`,
        'i',
      );
      expect(sql, fn).toMatch(pattern);
    }
  });

  it('keeps service_role able to call them', () => {
    for (const fn of WORKER_RPCS) {
      expect(sql, fn).toMatch(
        new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}[\\s\\S]*?TO service_role`, 'i'),
      );
    }
  });

  it('removes the implicit EXECUTE grant for future functions', () => {
    expect(sql).toMatch(/ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC/i);
    expect(sql).toMatch(/ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon/i);
    expect(sql).toMatch(/ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM authenticated/i);
  });

  it('asserts the resulting privileges so it cannot silently no-op', () => {
    expect(sql).toContain('has_function_privilege');
    expect(sql).toContain("has_function_privilege('authenticated', v_oid, 'EXECUTE')");
    expect(sql).toContain("has_function_privilege('anon', v_oid, 'EXECUTE')");
  });

  it('is not undone by any later migration', () => {
    const later = migrationFiles
      .filter((file) => file > '20240101_024_worker_rpc_privilege_hardening.sql')
      .map(read)
      .map(stripComments)
      .join('\n');
    for (const fn of WORKER_RPCS) {
      expect(later, fn).not.toMatch(
        new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}[^;]*TO[^;]*\\b(anon|authenticated)\\b`, 'i'),
      );
    }
  });

  it('never grants the worker RPCs to client roles in the original migrations', () => {
    const engine = stripComments(read('20240101_018_monitoring_engine.sql'));
    for (const fn of ['manage_incident_lifecycle', 'update_monitor_check_result', 'record_alert_result']) {
      expect(engine, fn).not.toMatch(
        new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}[^;]*TO[^;]*\\bauthenticated\\b`, 'i'),
      );
    }
  });
});
