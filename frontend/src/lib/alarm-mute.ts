/**
 * Per-workspace alarm mute.
 *
 * Stored in localStorage (not in the database) because muting is a browser preference:
 * it must never touch monitoring, incident state, notifications or another member's
 * view. It silences audio only — the visual banner always renders.
 *
 * A mute always expires (15 minutes), so "temporarily muted" cannot quietly become a
 * permanently silent failure.
 */

export const MUTE_DURATION_MS = 15 * 60 * 1000
export const MUTE_STORAGE_PREFIX = 'pingoryx:alarm-mute:'

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export const muteStorageKey = (workspaceId: string): string => `${MUTE_STORAGE_PREFIX}${workspaceId}`

/** Timestamp the mute ends, or 0 when not muted. Never throws on unavailable storage. */
export function readMuteUntil(storage: StorageLike | null | undefined, workspaceId: string): number {
  if (!storage || !workspaceId) return 0
  try {
    const raw = storage.getItem(muteStorageKey(workspaceId))
    const until = raw ? Number(raw) : 0
    return Number.isFinite(until) && until > 0 ? until : 0
  } catch {
    return 0
  }
}

export function isAlarmMuted(
  storage: StorageLike | null | undefined,
  workspaceId: string,
  nowMs: number,
): boolean {
  return readMuteUntil(storage, workspaceId) > nowMs
}

export function muteAlarm(
  storage: StorageLike | null | undefined,
  workspaceId: string,
  nowMs: number,
): number {
  const until = nowMs + MUTE_DURATION_MS
  if (!storage || !workspaceId) return until
  try {
    storage.setItem(muteStorageKey(workspaceId), String(until))
  } catch {
    // Storage may be unavailable (private mode); mute is then session-only.
  }
  return until
}

export function clearAlarmMute(
  storage: StorageLike | null | undefined,
  workspaceId: string,
): void {
  if (!storage || !workspaceId) return
  try {
    storage.removeItem(muteStorageKey(workspaceId))
  } catch {
    // ignore
  }
}

export function muteRemainingMs(
  storage: StorageLike | null | undefined,
  workspaceId: string,
  nowMs: number,
): number {
  return Math.max(0, readMuteUntil(storage, workspaceId) - nowMs)
}
