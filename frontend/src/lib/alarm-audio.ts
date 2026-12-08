/**
 * Repeating downtime alarm built on the Web Audio API.
 *
 * No audio file and no dependency: a short two-beep pattern is synthesised into an
 * AudioBuffer and looped by a single AudioBufferSourceNode. Looping lives in the audio
 * graph (not in a timer), so it keeps running when the tab is backgrounded and cannot
 * accumulate duplicate beeps. `start()` is idempotent.
 */

export interface AudioParamLike {
  value: number
}

export interface AudioBufferLike {
  getChannelData(channel: number): Float32Array
}

export interface AudioBufferSourceLike {
  buffer: AudioBufferLike | null
  loop: boolean
  onended: (() => void) | null
  connect(node: unknown): unknown
  disconnect(): void
  start(when?: number): void
  stop(when?: number): void
}

export interface GainLike {
  gain: AudioParamLike
  connect(node: unknown): unknown
  disconnect(): void
}

export interface AudioContextLike {
  state: string
  currentTime: number
  sampleRate: number
  destination: unknown
  resume(): Promise<void>
  close(): Promise<void> | void
  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike
  createBufferSource(): AudioBufferSourceLike
  createGain(): GainLike
}

export type AudioContextFactory = () => AudioContextLike | null

export type AlarmAudioState = 'none' | 'suspended' | 'running'

const defaultFactory: AudioContextFactory = () => {
  const scope = globalThis as unknown as {
    AudioContext?: new () => AudioContextLike
    webkitAudioContext?: new () => AudioContextLike
  }
  const Ctor = scope.AudioContext ?? scope.webkitAudioContext
  if (!Ctor) return null
  try {
    return new Ctor()
  } catch {
    return null
  }
}

/** Two 120ms beeps with a gap, repeated once per 1.5s. */
const CYCLE_SECONDS = 1.5
const BEEP_SECONDS = 0.12
const BEEP_FREQUENCY = 880

function fillBeeps(context: AudioContextLike): AudioBufferLike {
  const sampleRate = context.sampleRate > 0 ? context.sampleRate : 48_000
  const length = Math.max(1, Math.floor(sampleRate * CYCLE_SECONDS))
  const buffer = context.createBuffer(1, length, sampleRate)
  const data = buffer.getChannelData(0)
  for (let step = 0; step < 2; step += 1) {
    const start = Math.floor(sampleRate * (0.1 + step * 0.45))
    const end = Math.min(length, start + Math.floor(sampleRate * BEEP_SECONDS))
    for (let i = start; i < end; i += 1) {
      const t = (i - start) / sampleRate
      // Envelope avoids the click a hard start/stop would produce.
      const envelope = Math.sin(Math.PI * (t / BEEP_SECONDS))
      data[i] = Math.sin(2 * Math.PI * BEEP_FREQUENCY * t) * envelope * 0.9
    }
  }
  return buffer
}

export class AlarmAudioEngine {
  private context: AudioContextLike | null = null
  private source: AudioBufferSourceLike | null = null
  private gain: GainLike | null = null
  private buffer: AudioBufferLike | null = null
  private disposed = false
  private readonly factory: AudioContextFactory

  constructor(factory: AudioContextFactory = defaultFactory) {
    this.factory = factory
  }

  get isPlaying(): boolean {
    return this.source !== null
  }

  get state(): AlarmAudioState {
    if (!this.context) return 'none'
    return this.context.state === 'running' ? 'running' : 'suspended'
  }

  private ensureContext(): AudioContextLike | null {
    if (this.disposed) return null
    if (this.context) return this.context
    this.context = this.factory()
    return this.context
  }

  /**
   * Resume the audio context. Must be called from (or after) a user gesture; browsers
   * start every AudioContext suspended.
   */
  async unlock(): Promise<boolean> {
    const context = this.ensureContext()
    if (!context) return false
    try {
      if (context.state !== 'running') await context.resume()
    } catch {
      return false
    }
    return context.state === 'running'
  }

  /** Start the loop. Calling it repeatedly never creates a second source node. */
  start(): boolean {
    const context = this.ensureContext()
    if (!context) return false
    if (this.source) return true

    if (!this.buffer) this.buffer = fillBeeps(context)

    const gain = context.createGain()
    gain.gain.value = 0.16
    gain.connect(context.destination)

    const source = context.createBufferSource()
    source.buffer = this.buffer
    source.loop = true
    source.connect(gain)
    source.onended = () => {
      if (this.source === source) {
        this.source = null
        this.gain = null
      }
    }
    source.start()

    this.source = source
    this.gain = gain
    return true
  }

  stop(): void {
    const source = this.source
    this.source = null
    if (source) {
      try {
        source.stop()
      } catch {
        // already stopped
      }
      try {
        source.disconnect()
      } catch {
        // ignore
      }
    }
    if (this.gain) {
      try {
        this.gain.disconnect()
      } catch {
        // ignore
      }
      this.gain = null
    }
  }

  dispose(): void {
    this.stop()
    const context = this.context
    this.context = null
    this.buffer = null
    this.disposed = true
    if (context) {
      try {
        void context.close()
      } catch {
        // ignore
      }
    }
  }
}
