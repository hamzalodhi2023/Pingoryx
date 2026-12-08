/**
 * One timer for the whole app.
 *
 * Every page shares a single poll controller owned by `LiveDataProvider`; pages react
 * to the coordinator's revision instead of starting their own interval. `start()` is
 * idempotent, so a re-render or a re-run of an effect cannot create a second timer.
 */

/** The single application-wide refresh cadence. */
export const LIVE_POLL_INTERVAL_MS = 30_000

export type TimerHandle = ReturnType<typeof setInterval>

export interface PollControllerOptions {
  intervalMs: number
  onTick: () => void
  /** Skip the tick entirely while the tab is hidden (saves requests and battery). */
  isHidden?: () => boolean
  setIntervalFn?: (handler: () => void, ms: number) => TimerHandle
  clearIntervalFn?: (handle: TimerHandle) => void
}

export interface PollController {
  start(): void
  stop(): void
  tick(): void
  readonly running: boolean
}

export function createPollController(options: PollControllerOptions): PollController {
  const setIntervalFn =
    options.setIntervalFn ?? ((handler: () => void, ms: number) => setInterval(handler, ms))
  const clearIntervalFn = options.clearIntervalFn ?? ((handle: TimerHandle) => clearInterval(handle))

  let handle: TimerHandle | null = null

  const tick = () => {
    if (options.isHidden?.()) return
    options.onTick()
  }

  return {
    start() {
      if (handle !== null) return
      handle = setIntervalFn(tick, options.intervalMs)
    },
    stop() {
      if (handle === null) return
      clearIntervalFn(handle)
      handle = null
    },
    tick,
    get running() {
      return handle !== null
    },
  }
}
