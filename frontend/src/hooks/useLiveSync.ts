import { useEffect, useRef } from 'react'
import { useLiveData } from '../context/LiveDataContext'

/**
 * Re-runs a page's loader after every coordinator sync (30s, tab-visible, online,
 * workspace change). The first run is skipped because pages already load on mount.
 *
 * Keeping this in one hook is what removes the per-page `setInterval` calls: there is
 * exactly one timer in the app.
 */
/**
 * Whether a page should re-run its loader for a given coordinator revision.
 * Exported so the rule (skip the initial render, never skip a real sync) is testable
 * without a DOM.
 */
export function shouldRefreshForRevision(
  seenRevision: number,
  revision: number,
  enabled = true,
): boolean {
  return enabled && revision !== seenRevision
}

export function useLiveSync(refresh: () => void, enabled = true): void {
  const { revision } = useLiveData()
  const latest = useRef(refresh)
  latest.current = refresh
  const seen = useRef(revision)

  useEffect(() => {
    if (!shouldRefreshForRevision(seen.current, revision, enabled)) return
    seen.current = revision
    latest.current()
  }, [revision, enabled])
}
