/**
 * Guards for "Clear check history".
 *
 * The destructive work must stay in the database: a browser may only call the
 * authorized RPC, never delete rows directly. These tests read the migration and the
 * frontend wiring so a later refactor cannot quietly remove tenant isolation, the worker
 * lock, the monitor-preservation guarantees, or the confirmation/double-submit guards.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const read = (relative: string) =>
  readFileSync(fileURLToPath(new URL(`../../${relative}`, import.meta.url)), 'utf8');

const canonicalPath = 'migrations/20240101_025_clear_monitor_check_history.sql';
const cliPath = 'supabase/migrations/20240101000025_clear_monitor_check_history.sql';

const canonical = read(canonicalPath);
const cli = read(cliPath);

function stripComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
}

const sql = stripComments(canonical);

describe('clear_monitor_check_history migration', () => {
  it('ships the canonical and CLI migrations byte-for-byte identically', () => {
    expect(cli).toBe(canonical);
    expect(canonical).toContain('FUNCTION public.clear_monitor_check_history(p_monitor_id UUID)');
  });

  it('is a definer function with a pinned search_path', () => {
    const header = sql.slice(
      sql.indexOf('CREATE OR REPLACE FUNCTION public.clear_monitor_check_history'),
      sql.indexOf('AS $$'),
    );
    expect(header).toContain('SECURITY DEFINER');
    expect(header).toMatch(/SET search_path = public, pg_temp/);
    expect(header).toContain('RETURNS INTEGER');
  });

  it('locks the monitor row before deleting, so worker inserts serialize', () => {
    const lockAt = sql.indexOf('FOR UPDATE');
    const deleteAt = sql.indexOf('DELETE FROM public.monitor_check_history');
    expect(lockAt).toBeGreaterThan(-1);
    expect(deleteAt).toBeGreaterThan(-1);
    expect(lockAt).toBeLessThan(deleteAt);
    expect(sql).toMatch(/SELECT organization_id[\s\S]*?FROM public\.api_monitors[\s\S]*?FOR UPDATE/);
  });

  it('authorizes with the workspace writer rule and rejects others', () => {
    expect(sql).toContain('public.is_workspace_writer(v_organization_id)');
    expect(sql).toMatch(/RAISE EXCEPTION[^;]*'42501'/);
  });

  it('deletes only the selected monitor\u2019s check rows and reports the count', () => {
    expect(sql).toMatch(
      /DELETE FROM public\.monitor_check_history\s+WHERE monitor_id = p_monitor_id/,
    );
    expect(sql).toContain('GET DIAGNOSTICS v_deleted = ROW_COUNT');
    expect(sql).toContain('RETURN v_deleted');
    // A stray unscoped delete would be a tenant-wide wipe.
    expect(sql).not.toMatch(/DELETE\s+FROM\s+public\.monitor_check_history\s*(?:;|GET)/i);
  });

  it('keeps the monitor and only clears its last_check timestamp', () => {
    expect(sql).not.toMatch(/DELETE\s+FROM\s+public\.api_monitors/i);
    const updates = [...sql.matchAll(/UPDATE public\.api_monitors([\s\S]*?);/gi)];
    expect(updates).toHaveLength(1);
    const update = updates[0][1];
    expect(update).toMatch(/SET\s+last_check\s*=\s*NULL/i);
    expect(update).not.toMatch(/next_check\s*=/i);
    expect(update).not.toMatch(/check_interval\s*=/i);
    expect(update).not.toMatch(/is_active\s*=/i);
    expect(update).not.toMatch(/url\s*=/i);
  });

  it('preserves incident and notification audit records', () => {
    expect(sql).not.toMatch(/DELETE\s+FROM\s+public\.(incidents|alert_queue|alert_history|notification_preferences)/i);
    expect(sql).not.toMatch(/UPDATE\s+public\.(incidents|alert_queue|alert_history|notification_preferences)/i);
  });

  it('is executable by signed-in users but never by anon', () => {
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.clear_monitor_check_history\(UUID\) FROM PUBLIC, anon/,
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.clear_monitor_check_history\(UUID\) TO authenticated/,
    );
    expect(sql).not.toMatch(/GRANT EXECUTE[^;]*clear_monitor_check_history[^;]*TO[^;]*anon/i);
  });
});

describe('clear check history API wrapper', () => {
  const api = read('frontend/src/lib/api.ts');

  it('calls the RPC instead of deleting table rows from the browser', () => {
    expect(api).toContain(
      "client.rpc('clear_monitor_check_history', { p_monitor_id: monitorId })",
    );
    expect(api).toMatch(
      /export const clearMonitorCheckHistory[\s\S]*?Promise<number>/,
    );
    expect(api).not.toMatch(/monitor_check_history['"]?\)[\s\S]{0,60}\.delete\(/);
  });
});

describe('clear check history UI wiring', () => {
  const page = read('frontend/src/pages/MonitorDetailPage.tsx');

  it('exposes a Lucide-eraser action only to writers', () => {
    expect(page).toContain('Eraser');
    expect(page).toMatch(/canWrite \? \([\s\S]*?Clear check history/);
    expect(page).toContain('variant="dangerGhost"');
  });

  it('requires explicit confirmation that names the monitor and warns it is permanent', () => {
    expect(page).toContain('title="Clear check history"');
    expect(page).toContain('permanently deletes the recorded checks');
    expect(page).toContain('monitor.name');
    expect(page).toContain('This cannot be undone');
    expect(page).toMatch(/>\s*Cancel\s*</);
  });

  it('guards against double submission and keeps the dialog open on errors', () => {
    expect(page).toMatch(/const clearHistory = async \(\) => \{[\s\S]*?if \(!client \|\| !monitor \|\| clearInFlightRef\.current\) return/);
    expect(page).toMatch(/onClick=\{\(\) => void clearHistory\(\)\}[\s\S]*?loading=\{clearing\}/);
    expect(page).toMatch(/onClose=\{\(\) => \{[\s\S]*?if \(clearing\) return/);
  });

  it('only runs the destructive RPC from the confirm action', () => {
    // Exactly one call site, and it is the confirm button's onClick.
    expect(page.match(/clearHistory\(\)/g)).toHaveLength(1);
    expect(page).toMatch(/onClick=\{\(\) => void clearHistory\(\)\}/);
    // Cleanup after success reloads the detail page and the shared live data.
    expect(page).toMatch(/await clearMonitorCheckHistory\(client, monitor\.id\)/);
    expect(page).toMatch(/setClearNotice\(\{ count: deleted \}\)/);
    expect(page).toMatch(/await load\(true\)/);
    expect(page).toMatch(/void refresh\(\)/);
  });

  it('does not let the client delete check rows directly', () => {
    expect(page).not.toMatch(/monitor_check_history[\s\S]{0,80}\.delete\(/);
  });
});

describe('edit monitor form layout', () => {
  const form = read('frontend/src/components/MonitorForm.tsx');
  const ui = read('frontend/src/components/ui/index.tsx');
  const page = read('frontend/src/pages/MonitorDetailPage.tsx');

  it('keeps numeric fields at two columns instead of squeezing four into the modal', () => {
    expect(form).not.toContain('lg:grid-cols-4');
    expect(form).toContain('grid gap-4 sm:grid-cols-2');
  });

  it('lets grid fields shrink and long hints/errors wrap', () => {
    expect(ui).toMatch(/className="min-w-0 space-y-1\.5"/);
    expect(ui).toContain('break-words text-xs text-muted');
  });

  it('puts modal actions in a real footer that submits the form by id', () => {
    expect(page).toContain('formId="edit-monitor-form"');
    expect(page).toContain('showActions={false}');
    expect(page).toMatch(/type="submit" form="edit-monitor-form"/);
    // The old in-form sticky hack only worked when the form was the modal body.
    expect(form).not.toContain('sticky bottom-0');
  });

  it('keeps the modal header and footer from overflowing on narrow screens', () => {
    expect(ui).toContain('break-words text-base font-semibold text-ink');
    expect(ui).toContain('flex shrink-0 flex-wrap justify-end gap-2');
    expect(page).toContain('break-words text-sm font-semibold text-ink');
  });

  it('scrolls validation errors into view inside the modal body', () => {
    expect(form).toContain('scrollIntoView');
    expect(form).toContain('ref={errorRef}');
  });
});
