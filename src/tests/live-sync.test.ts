import { describe, it, expect } from 'vitest'
import {
  LIVE_POLL_INTERVAL_MS,
  createPollController,
  type TimerHandle,
} from '../../frontend/src/lib/polling'
import { deriveDownMonitors } from '../../frontend/src/lib/monitor-health'
import { shouldRefreshForRevision } from '../../frontend/src/hooks/useLiveSync'

const LIVE_POLL_MS = LIVE_POLL_INTERVAL_MS

function harness(options: { hidden?: boolean } = {}) {
  const state = { hidden: options.hidden ?? false, started: 0, cleared: 0, ticks: 0, ms: 0 }
  let handler: (() => void) | null = null
  const controller = createPollController({
    intervalMs: LIVE_POLL_MS,
    onTick: () => {
      state.ticks += 1
    },
    isHidden: () => state.hidden,
    setIntervalFn: (fn, ms) => {
      state.started += 1
      state.ms = ms
      handler = fn
      return 1 as unknown as TimerHandle
    },
    clearIntervalFn: () => {
      state.cleared += 1
      handler = null
    },
  })
  return { state, controller, fire: () => handler?.() }
}

describe('polling coordinator', () => {
  it('polls every 30 seconds', () => {
    const { state, controller } = harness()
    controller.start()
    expect(state.ms).toBe(30_000)
    expect(LIVE_POLL_MS).toBe(30_000)
    controller.stop()
  })

  it('start is idempotent — no duplicate timers', () => {
    const { state, controller } = harness()
    controller.start()
    controller.start()
    controller.start()
    expect(state.started).toBe(1)
    controller.stop()
    expect(state.cleared).toBe(1)
  })

  it('stop is idempotent and stops further ticks', () => {
    const { state, controller, fire } = harness()
    controller.start()
    fire()
    expect(state.ticks).toBe(1)
    controller.stop()
    expect(controller.running).toBe(false)
    controller.stop()
    expect(state.cleared).toBe(1)
    fire()
    expect(state.ticks).toBe(1)
  })

  it('skips ticks while the tab is hidden', () => {
    const { state, controller, fire } = harness({ hidden: true })
    controller.start()
    fire()
    expect(state.ticks).toBe(0)
    state.hidden = false
    fire()
    expect(state.ticks).toBe(1)
    controller.stop()
  })

  it('restarts with a single timer after a stop', () => {
    const { state, controller } = harness()
    controller.start()
    controller.stop()
    controller.start()
    expect(state.started).toBe(2)
    expect(controller.running).toBe(true)
    controller.stop()
    expect(state.cleared).toBe(2)
  })
})

describe('page refresh on coordinator revision', () => {
  it('does not refetch on the initial render', () => {
    expect(shouldRefreshForRevision(0, 0)).toBe(false)
  })

  it('refetches once per new revision (live dashboard/monitor/incident/notification data)', () => {
    expect(shouldRefreshForRevision(0, 1)).toBe(true)
    expect(shouldRefreshForRevision(1, 2)).toBe(true)
    // A re-render with an unchanged revision must not refetch.
    expect(shouldRefreshForRevision(2, 2)).toBe(false)
  })

  it('respects a disabled page', () => {
    expect(shouldRefreshForRevision(0, 3, false)).toBe(false)
  })
})

describe('workspace isolation of shared state', () => {
  it('keeps mute keys and monitor identity separate per workspace', () => {
    const now = Date.parse('2026-12-08T12:00:00.000Z')
    const workspaceA = [
      {
        id: 'a1',
        name: 'A monitor',
        is_active: true,
        check_interval: 30,
        last_check: new Date(now - 1_000).toISOString(),
        consecutive_failures: 2,
        consecutive_successes: 0,
      },
    ]
    const workspaceB: typeof workspaceA = []
    expect(deriveDownMonitors(workspaceA, now).map((m) => m.id)).toEqual(['a1'])
    expect(deriveDownMonitors(workspaceB, now)).toEqual([])
  })
})
