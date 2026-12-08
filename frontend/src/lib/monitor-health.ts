/**
 * Authoritative monitor health, derived from worker-owned columns.
 *
 * `incidents.status` is deliberately NOT an input: a user can acknowledge or close an
 * incident while the API is still failing, so incident rows cannot prove recovery.
 * `api_monitors.consecutive_failures` / `consecutive_successes` are written only by
 * the monitor worker, which makes them the one trustworthy health signal.
 */

import type { Monitor } from './types'

/** Two consecutive failed checks is the same threshold the worker uses to open an incident. */
export const DOWN_THRESHOLD = 2

/** Never trust a check older than this, whatever the monitor interval is. */
export const STALE_FLOOR_MS = 180_000

export type MonitorHealth = 'up' | 'down' | 'unknown' | 'paused'

/** The columns health is derived from, so tests and callers do not need a full row. */
export type HealthMonitor = Pick<
  Monitor,
  | 'id'
  | 'name'
  | 'is_active'
  | 'check_interval'
  | 'last_check'
  | 'consecutive_failures'
  | 'consecutive_successes'
>

export interface DownMonitor {
  id: string
  name: string
  consecutiveFailures: number
  lastCheck: string | null
}

/** `max(3 x check interval, 180s)` — a 300s monitor is not "stale" while it waits its turn. */
export function staleAfterMs(checkIntervalSeconds: number | null | undefined): number {
  const seconds =
    typeof checkIntervalSeconds === 'number' && Number.isFinite(checkIntervalSeconds) && checkIntervalSeconds > 0
      ? checkIntervalSeconds
      : 60
  return Math.max(3 * seconds * 1000, STALE_FLOOR_MS)
}

export function isStale(
  monitor: Pick<HealthMonitor, 'last_check' | 'check_interval'>,
  nowMs: number,
): boolean {
  if (!monitor.last_check) return true
  const checkedAt = Date.parse(monitor.last_check)
  if (Number.isNaN(checkedAt)) return true
  // A check timestamped in the future only means clock skew between browser and database;
  // it is fresh data, not stale data.
  const age = nowMs - checkedAt
  if (age < 0) return false
  return age > staleAfterMs(monitor.check_interval)
}

export function monitorHealth(monitor: HealthMonitor, nowMs: number): MonitorHealth {
  if (!monitor.is_active) return 'paused'
  if (isStale(monitor, nowMs)) return 'unknown'
  if ((monitor.consecutive_failures ?? 0) >= DOWN_THRESHOLD) return 'down'
  return 'up'
}

export function deriveDownMonitors(monitors: HealthMonitor[], nowMs: number): DownMonitor[] {
  return monitors
    .filter((monitor) => monitorHealth(monitor, nowMs) === 'down')
    .map((monitor) => ({
      id: monitor.id,
      name: monitor.name,
      consecutiveFailures: monitor.consecutive_failures ?? 0,
      lastCheck: monitor.last_check,
    }))
}

export function buildHealthMap(
  monitors: HealthMonitor[],
  nowMs: number,
): Record<string, MonitorHealth> {
  const health: Record<string, MonitorHealth> = {}
  for (const monitor of monitors) health[monitor.id] = monitorHealth(monitor, nowMs)
  return health
}
