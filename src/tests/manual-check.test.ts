import { describe, expect, it } from 'vitest'
import {
  MANUAL_CHECK_INTERVAL_MS,
  MANUAL_CHECK_TIMEOUT_MS,
  ManualCheckTracker,
  newestCheckSignature,
  type CheckRow,
} from '../../frontend/src/lib/manual-check'

const MONITOR = '682cf4af-27da-44c1-b613-42273686d735'

/** Fast polling so the suite does not wait for real worker timings. */
const fast = { intervalMs: 1, timeoutMs: 3, sleep: async () => {} }

/**
 * A stand-in for the database: `request` queues the check and the row is inserted
 * later, exactly like `request_monitor_check` + the cron worker.
 */
function backend(initial: CheckRow[] = []) {
  const rows: CheckRow[] = [...initial]
  let created = 0
  let requests = 0
  return {
    rows,
    get requests() {
      return requests
    },
    queueOnly() {
      requests += 1
    },
    async request() {
      requests += 1
      created += 1
      rows.unshift({
        id: `check-${created}`,
        check_at: `2026-12-08T08:${String(10 + created).padStart(2, '0')}:00.000Z`,
        status: 'up',
        status_code: 200,
        response_time_ms: 120,
      })
    },
    async latest() {
      return rows.slice(0, 1)
    },
  }
}

describe('manual check: queue, persist and become visible', () => {
  it('records a check and exposes it to the Recent checks query', async () => {
    const db = backend()
    const tracker = new ManualCheckTracker()

    const result = await tracker.run(MONITOR, {
      isActive: () => true,
      request: () => db.request(),
      latest: () => db.latest(),
      ...fast,
    })

    expect(result.outcome).toBe('recorded')
    if (result.outcome !== 'recorded') throw new Error('expected a recorded check')
    expect(result.check.id).toBe('check-1')
    expect(db.requests).toBe(1)

    // Persistence / refresh behaviour: a fresh read of the same ordered query returns
    // the new row first, so mounting the page again shows it.
    const visible = await db.latest()
    expect(visible[0]?.id).toBe('check-1')
    expect(newestCheckSignature(visible)).toBe(`check-1:${visible[0]?.check_at}`)
  })

  it('reports a queued check that never lands as a timeout instead of hanging', async () => {
    let requests = 0
    const tracker = new ManualCheckTracker()

    const result = await tracker.run(MONITOR, {
      isActive: () => true,
      request: async () => {
        requests += 1
      },
      latest: async () => [],
      ...fast,
    })

    expect(result).toEqual({ outcome: 'timeout' })
    expect(requests).toBe(1)
  })

  it('does not queue anything for a paused monitor', async () => {
    // Regression for the reported bug: `claim_due_monitors` only claims
    // `is_active = TRUE` monitors, so queueing a check while paused was a silent no-op.
    let requests = 0
    const tracker = new ManualCheckTracker()

    const result = await tracker.run(MONITOR, {
      isActive: () => false,
      request: async () => {
        requests += 1
      },
      latest: async () => [],
      ...fast,
    })

    expect(result).toEqual({ outcome: 'paused' })
    expect(requests).toBe(0)
  })

  it('ignores a second click while the first request is still in flight', async () => {
    const db = backend()
    const tracker = new ManualCheckTracker()
    let release: (() => void) | null = null
    let requests = 0

    const first = tracker.run(MONITOR, {
      isActive: () => true,
      request: () => {
        requests += 1
        return new Promise<void>((resolve) => {
          release = resolve
        })
      },
      latest: () => db.latest(),
      ...fast,
    })

    await Promise.resolve()

    const second = await tracker.run(MONITOR, {
      isActive: () => true,
      request: async () => {
        requests += 1
      },
      latest: () => db.latest(),
      ...fast,
    })

    expect(second).toEqual({ outcome: 'duplicate' })
    expect(requests).toBe(1)
    expect(tracker.isRunning(MONITOR)).toBe(true)

    db.rows.unshift({ id: 'check-1', check_at: '2026-12-08T09:00:00.000Z', status: 'up' })
    release?.()

    await expect(first).resolves.toMatchObject({ outcome: 'recorded' })
    expect(tracker.isRunning(MONITOR)).toBe(false)
  })

  it('surfaces a request error and stays usable for a retry', async () => {
    const tracker = new ManualCheckTracker()

    await expect(
      tracker.run(MONITOR, {
        isActive: () => true,
        request: async () => {
          throw new Error('Not authorized for this monitor')
        },
        latest: async () => [],
        ...fast,
      }),
    ).rejects.toThrow('Not authorized for this monitor')

    expect(tracker.isRunning(MONITOR)).toBe(false)

    const db = backend()
    const retry = await tracker.run(MONITOR, {
      isActive: () => true,
      request: () => db.request(),
      latest: () => db.latest(),
      ...fast,
    })
    expect(retry.outcome).toBe('recorded')
  })

  it('does not treat an already-visible row as a new result', async () => {
    const existing: CheckRow = { id: 'old', check_at: '2026-12-08T07:00:00.000Z' }
    const tracker = new ManualCheckTracker()

    const result = await tracker.run(MONITOR, {
      isActive: () => true,
      request: async () => {},
      latest: async () => [existing],
      ...fast,
    })

    expect(result).toEqual({ outcome: 'timeout' })
  })

  it('polls for the default window before giving up', async () => {
    let reads = 0
    const tracker = new ManualCheckTracker()

    const result = await tracker.run(MONITOR, {
      isActive: () => true,
      request: async () => {},
      latest: async () => {
        reads += 1
        return []
      },
      sleep: async () => {},
    })

    expect(result).toEqual({ outcome: 'timeout' })
    // one baseline read plus one per poll of the configured timeout window
    expect(reads).toBe(1 + Math.ceil(MANUAL_CHECK_TIMEOUT_MS / MANUAL_CHECK_INTERVAL_MS))
    expect(MANUAL_CHECK_INTERVAL_MS).toBe(3000)
    expect(MANUAL_CHECK_TIMEOUT_MS).toBe(45000)
  })
})

describe('newestCheckSignature', () => {
  it('is empty with no history and stable for the same newest row', () => {
    expect(newestCheckSignature([])).toBe('')
    const row: CheckRow = { id: 'a', check_at: '2026-12-08T07:00:00.000Z' }
    expect(newestCheckSignature([row])).toBe('a:2026-12-08T07:00:00.000Z')
    expect(newestCheckSignature([row, { id: 'b', check_at: '2026-12-08T06:00:00.000Z' }])).toBe(
      'a:2026-12-08T07:00:00.000Z',
    )
  })

  it('changes when a newer check arrives', () => {
    const before = newestCheckSignature([{ id: 'a', check_at: '2026-12-08T07:00:00.000Z' }])
    const after = newestCheckSignature([
      { id: 'b', check_at: '2026-12-08T07:00:30.000Z' },
      { id: 'a', check_at: '2026-12-08T07:00:00.000Z' },
    ])
    expect(after).not.toBe(before)
  })
})
