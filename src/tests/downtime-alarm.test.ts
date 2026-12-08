import { describe, it, expect } from 'vitest'
import {
  DOWN_THRESHOLD,
  STALE_FLOOR_MS,
  buildHealthMap,
  deriveDownMonitors,
  isStale,
  monitorHealth,
  staleAfterMs,
  type HealthMonitor,
} from '../../frontend/src/lib/monitor-health'
import {
  MUTE_DURATION_MS,
  clearAlarmMute,
  isAlarmMuted,
  muteAlarm,
  muteStorageKey,
  readMuteUntil,
} from '../../frontend/src/lib/alarm-mute'
import { AlarmAudioEngine, type AudioContextLike, type AudioBufferSourceLike } from '../../frontend/src/lib/alarm-audio'

const NOW = Date.parse('2026-12-08T12:00:00.000Z')

function monitor(overrides: Partial<HealthMonitor> = {}): HealthMonitor {
  return {
    id: 'm1',
    name: 'Payments API',
    is_active: true,
    check_interval: 30,
    last_check: new Date(NOW - 5_000).toISOString(),
    consecutive_failures: 0,
    consecutive_successes: 10,
    ...overrides,
  }
}

class FakeSource implements AudioBufferSourceLike {
  buffer: AudioBufferSourceLike['buffer'] = null
  loop = false
  onended: (() => void) | null = null
  started = 0
  stopped = 0
  connect() {
    return this
  }
  disconnect() {}
  start() {
    this.started += 1
  }
  stop() {
    this.stopped += 1
  }
}

class FakeContext implements AudioContextLike {
  state = 'suspended'
  currentTime = 0
  sampleRate = 48_000
  destination = {}
  sources: FakeSource[] = []
  buffers = 0
  gains = 0
  resumed = 0
  closed = 0
  async resume() {
    this.resumed += 1
    this.state = 'running'
  }
  async close() {
    this.closed += 1
    this.state = 'closed'
  }
  createBuffer() {
    this.buffers += 1
    return { getChannelData: () => new Float32Array(48_000) }
  }
  createBufferSource() {
    const source = new FakeSource()
    this.sources.push(source)
    return source
  }
  createGain() {
    this.gains += 1
    return { gain: { value: 0 }, connect: () => ({}), disconnect: () => {} }
  }
}

function memoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  }
}

describe('DOWN detection', () => {
  it('is UP below the threshold', () => {
    expect(monitorHealth(monitor({ consecutive_failures: 1, consecutive_successes: 0 }), NOW)).toBe('up')
  })

  it('turns DOWN at exactly two consecutive failures', () => {
    expect(DOWN_THRESHOLD).toBe(2)
    expect(monitorHealth(monitor({ consecutive_failures: 2, consecutive_successes: 0 }), NOW)).toBe('down')
    expect(monitorHealth(monitor({ consecutive_failures: 9, consecutive_successes: 0 }), NOW)).toBe('down')
  })

  it('reports no DOWN monitors after recovery', () => {
    const recovered = [monitor({ consecutive_failures: 0, consecutive_successes: 2 })]
    expect(deriveDownMonitors(recovered, NOW)).toHaveLength(0)
  })

  it('supports several monitors DOWN at once and clears only the recovered one', () => {
    const a = monitor({ id: 'a', name: 'A', consecutive_failures: 3 })
    const b = monitor({ id: 'b', name: 'B', consecutive_failures: 2 })
    const c = monitor({ id: 'c', name: 'C', consecutive_failures: 0, consecutive_successes: 4 })

    expect(deriveDownMonitors([a, b, c], NOW).map((m) => m.id)).toEqual(['a', 'b'])

    const aRecovered = { ...a, consecutive_failures: 0, consecutive_successes: 2 }
    expect(deriveDownMonitors([aRecovered, b, c], NOW).map((m) => m.id)).toEqual(['b'])
  })

  it('never alarms for paused monitors', () => {
    expect(monitorHealth(monitor({ is_active: false, consecutive_failures: 5 }), NOW)).toBe('paused')
    expect(deriveDownMonitors([monitor({ is_active: false, consecutive_failures: 5 })], NOW)).toEqual([])
  })

  it('does not treat a resolved incident as recovery', () => {
    // Health has no incident input at all; an incident marked resolved while checks still
    // fail must leave the monitor DOWN.
    const failing = monitor({ consecutive_failures: 4, consecutive_successes: 0 })
    const withResolvedIncident = { ...failing, status: 'resolved', resolved_at: new Date(NOW).toISOString() }
    expect(monitorHealth(withResolvedIncident as HealthMonitor, NOW)).toBe('down')
  })
})

describe('stale data', () => {
  it('uses max(3 x interval, 180s)', () => {
    expect(staleAfterMs(30)).toBe(STALE_FLOOR_MS)
    expect(staleAfterMs(300)).toBe(900_000)
    expect(staleAfterMs(null)).toBe(STALE_FLOOR_MS)
  })

  it('marks old checks UNKNOWN instead of UP or DOWN', () => {
    const stale = monitor({
      check_interval: 300,
      last_check: new Date(NOW - 901_000).toISOString(),
      consecutive_failures: 5,
    })
    expect(isStale(stale, NOW)).toBe(true)
    expect(monitorHealth(stale, NOW)).toBe('unknown')
    expect(deriveDownMonitors([stale], NOW)).toEqual([])
  })

  it('keeps data fresh inside the window', () => {
    const fresh = monitor({ check_interval: 300, last_check: new Date(NOW - 899_000).toISOString() })
    expect(monitorHealth(fresh, NOW)).toBe('up')
  })

  it('treats a missing or unparseable last_check as unknown', () => {
    expect(monitorHealth(monitor({ last_check: null }), NOW)).toBe('unknown')
    expect(monitorHealth(monitor({ last_check: 'not-a-date' }), NOW)).toBe('unknown')
  })

  it('builds a health map per monitor', () => {
    const map = buildHealthMap(
      [monitor({ id: 'a' }), monitor({ id: 'b', consecutive_failures: 2 })],
      NOW,
    )
    expect(map).toEqual({ a: 'up', b: 'down' })
  })
})

describe('workspace mute', () => {
  it('mutes for exactly 15 minutes, per workspace', () => {
    const storage = memoryStorage()
    expect(MUTE_DURATION_MS).toBe(900_000)
    const until = muteAlarm(storage, 'ws-1', NOW)
    expect(until).toBe(NOW + MUTE_DURATION_MS)
    expect(isAlarmMuted(storage, 'ws-1', NOW + 1)).toBe(true)
    expect(isAlarmMuted(storage, 'ws-1', NOW + MUTE_DURATION_MS - 1)).toBe(true)
    expect(isAlarmMuted(storage, 'ws-1', NOW + MUTE_DURATION_MS + 1)).toBe(false)
    // Another workspace is unaffected.
    expect(isAlarmMuted(storage, 'ws-2', NOW)).toBe(false)
    expect(readMuteUntil(storage, 'ws-2')).toBe(0)
  })

  it('is scoped by a workspace-specific key and can be cleared', () => {
    const storage = memoryStorage()
    muteAlarm(storage, 'ws-1', NOW)
    expect(muteStorageKey('ws-1')).not.toBe(muteStorageKey('ws-2'))
    clearAlarmMute(storage, 'ws-1')
    expect(isAlarmMuted(storage, 'ws-1', NOW)).toBe(false)
  })

  it('does not change DOWN detection — mute affects audio only', () => {
    const storage = memoryStorage()
    const down = [monitor({ id: 'a', consecutive_failures: 2 })]
    muteAlarm(storage, 'ws-1', NOW)
    expect(isAlarmMuted(storage, 'ws-1', NOW)).toBe(true)
    expect(deriveDownMonitors(down, NOW)).toHaveLength(1)
  })

  it('survives a storage failure without throwing', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
      removeItem: () => {
        throw new Error('denied')
      },
    }
    expect(() => muteAlarm(broken, 'ws', NOW)).not.toThrow()
    expect(isAlarmMuted(broken, 'ws', NOW)).toBe(false)
  })
})

describe('alarm audio engine', () => {
  it('never creates a second loop when started twice', () => {
    const context = new FakeContext()
    const engine = new AlarmAudioEngine(() => context)
    expect(engine.start()).toBe(true)
    expect(engine.start()).toBe(true)
    expect(engine.isPlaying).toBe(true)
    expect(context.sources).toHaveLength(1)
    expect(context.sources[0].started).toBe(1)
    engine.dispose()
  })

  it('stops on recovery and can restart cleanly', () => {
    const context = new FakeContext()
    const engine = new AlarmAudioEngine(() => context)
    engine.start()
    engine.stop()
    expect(engine.isPlaying).toBe(false)
    expect(context.sources[0].stopped).toBe(1)
    engine.start()
    expect(context.sources).toHaveLength(2)
    engine.dispose()
  })

  it('unlocks a suspended context after a gesture', async () => {
    const context = new FakeContext()
    const engine = new AlarmAudioEngine(() => context)
    // No context exists until the alarm (or an explicit enable) needs one.
    expect(engine.state).toBe('none')
    // Browsers hand back a suspended context, which is why the banner offers Enable.
    engine.start()
    expect(engine.state).toBe('suspended')
    await expect(engine.unlock()).resolves.toBe(true)
    expect(context.resumed).toBe(1)
    expect(engine.state).toBe('running')
    engine.dispose()
  })

  it('releases the audio context on dispose, once', () => {
    const context = new FakeContext()
    const engine = new AlarmAudioEngine(() => context)
    engine.start()
    engine.dispose()
    engine.dispose()
    expect(context.sources[0].stopped).toBe(1)
    expect(context.closed).toBe(1)
    expect(engine.isPlaying).toBe(false)
  })

  it('is a no-op when the browser has no Web Audio support', () => {
    const engine = new AlarmAudioEngine(() => null)
    expect(engine.start()).toBe(false)
    expect(engine.state).toBe('none')
    engine.dispose()
  })
})
