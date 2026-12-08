/**
 * Manual ("Check now") execution.
 *
 * The browser cannot run a check itself: URL validation, secrets and the HTTP request
 * live in the worker, and the worker RPCs are service_role-only. The client's only
 * sanctioned path is `request_monitor_check`, which marks the monitor due; the cron
 * worker then claims it, performs the check and stores the row through
 * `update_monitor_check_result`.
 *
 * That means a click has three outcomes the UI must tell apart:
 *   - the monitor is paused, so the claim query (`is_active = TRUE`) will never pick
 *     it up and nothing will be recorded,
 *   - the request succeeded and a row appeared (recorded),
 *   - the request succeeded but the worker has not finished yet (queued / timeout).
 *
 * This module keeps that logic testable without React or a network.
 */

export interface CheckRow {
  id: string;
  check_at: string;
  status?: string;
  status_code?: number | null;
  response_time_ms?: number | null;
}

export type ManualCheckResult =
  | { outcome: "recorded"; check: CheckRow }
  | { outcome: "timeout" }
  | { outcome: "paused" }
  | { outcome: "duplicate" };

export interface ManualCheckDeps {
  /** A paused monitor is never claimed by the worker, so a check must not be queued. */
  isActive: () => boolean;
  /** Queue the check (the `request_monitor_check` RPC). */
  request: () => Promise<unknown>;
  /** Newest stored check(s), newest first — the same query Recent checks uses. */
  latest: () => Promise<CheckRow[]>;
  sleep?: (ms: number) => Promise<void>;
  intervalMs?: number;
  timeoutMs?: number;
}

export const MANUAL_CHECK_INTERVAL_MS = 3_000;
export const MANUAL_CHECK_TIMEOUT_MS = 45_000;

/** Identity of the newest stored check, used to detect that a new row arrived. */
export function newestCheckSignature(rows: readonly CheckRow[]): string {
  const newest = rows[0];
  return newest ? `${newest.id}:${newest.check_at}` : "";
}

export class ManualCheckTracker {
  private readonly running = new Map<string, Promise<ManualCheckResult>>();

  isRunning(monitorId: string): boolean {
    return this.running.has(monitorId);
  }

  async run(monitorId: string, deps: ManualCheckDeps): Promise<ManualCheckResult> {
    // A second click while a request is in flight must not queue another check.
    if (this.running.has(monitorId)) return { outcome: "duplicate" };

    const task = this.execute(deps);
    this.running.set(monitorId, task);
    try {
      return await task;
    } finally {
      this.running.delete(monitorId);
    }
  }

  private async execute(deps: ManualCheckDeps): Promise<ManualCheckResult> {
    if (!deps.isActive()) return { outcome: "paused" };

    const intervalMs = deps.intervalMs ?? MANUAL_CHECK_INTERVAL_MS;
    const timeoutMs = deps.timeoutMs ?? MANUAL_CHECK_TIMEOUT_MS;
    const sleep =
      deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

    // Capture what Recent checks already shows so a scheduled check landing at the same
    // time is not mistaken for ours, and an already-visible row is never reported as new.
    const baseline = newestCheckSignature(await deps.latest());

    await deps.request();

    const polls = Math.max(1, Math.ceil(timeoutMs / intervalMs));
    for (let attempt = 0; attempt < polls; attempt += 1) {
      await sleep(intervalMs);
      const rows = await deps.latest();
      const newest = rows[0];
      if (newest && newestCheckSignature(rows) !== baseline) {
        return { outcome: "recorded", check: newest };
      }
    }

    return { outcome: "timeout" };
  }
}
