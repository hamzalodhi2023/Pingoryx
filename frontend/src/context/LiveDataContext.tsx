import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useApp } from './AppContext'
import { fetchMonitors } from '../lib/api'
import {
  buildHealthMap,
  deriveDownMonitors,
  type DownMonitor,
  type MonitorHealth,
} from '../lib/monitor-health'
import { clearAlarmMute, muteAlarm, readMuteUntil } from '../lib/alarm-mute'
import { AlarmAudioEngine, type AlarmAudioState } from '../lib/alarm-audio'
import { LIVE_POLL_INTERVAL_MS, createPollController } from '../lib/polling'
import type { Monitor } from '../lib/types'

/** One interval for the whole application. */
const LIVE_POLL_MS = LIVE_POLL_INTERVAL_MS

interface LiveDataValue {
  /** Workspace monitors, fetched by the coordinator so pages do not each poll them. */
  monitors: Monitor[]
  health: Record<string, MonitorHealth>
  downMonitors: DownMonitor[]
  /** Increments after every successful sync (or workspace switch); pages refetch on it. */
  revision: number
  loading: boolean
  syncing: boolean
  error: string | null
  lastSyncedAt: number | null
  now: number
  mutedUntil: number
  isMuted: boolean
  audioState: AlarmAudioState
  refresh: (reason?: string) => Promise<void>
  mute: () => void
  unmute: () => void
  enableAudio: () => Promise<boolean>
}

const LiveDataContext = createContext<LiveDataValue | null>(null)

function browserStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function LiveDataProvider({ children }: { children: ReactNode }) {
  const { client, workspace } = useApp()
  const workspaceId = workspace?.id ?? null

  const [monitors, setMonitors] = useState<Monitor[]>([])
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [mutedUntil, setMutedUntil] = useState(0)
  const [audioState, setAudioState] = useState<AlarmAudioState>('none')

  // Every fetch carries the generation it started in. A response from a previous
  // workspace can never be written into the current one.
  const generation = useRef(0)
  const inFlight = useRef(false)
  const engineRef = useRef<AlarmAudioEngine | null>(null)

  const getEngine = useCallback((): AlarmAudioEngine | null => {
    if (typeof window === 'undefined') return null
    if (!engineRef.current) engineRef.current = new AlarmAudioEngine()
    return engineRef.current
  }, [])

  const refresh = useCallback(
    async (_reason = 'manual') => {
      if (!client || !workspaceId) {
        setLoading(false)
        return
      }
      if (inFlight.current) return
      inFlight.current = true
      const gen = generation.current
      setSyncing(true)
      try {
        const rows = await fetchMonitors(client, workspaceId)
        if (gen !== generation.current) return
        setMonitors(rows)
        setError(null)
        setLastSyncedAt(Date.now())
        setNow(Date.now())
        setRevision((value) => value + 1)
      } catch (loadError) {
        if (gen !== generation.current) return
        setError(loadError instanceof Error ? loadError.message : 'Could not load monitor status.')
      } finally {
        inFlight.current = false
        if (gen === generation.current) {
          setLoading(false)
          setSyncing(false)
        }
      }
    },
    [client, workspaceId],
  )

  const refreshRef = useRef(refresh)
  refreshRef.current = refresh

  // Workspace switch: drop the previous workspace's rows immediately, then load.
  useEffect(() => {
    generation.current += 1
    inFlight.current = false
    setMonitors([])
    setError(null)
    setLoading(Boolean(workspaceId && client))
    setLastSyncedAt(null)
    setMutedUntil(readMuteUntil(browserStorage(), workspaceId ?? ''))
    if (!client || !workspaceId) {
      setLoading(false)
      return
    }
    void refreshRef.current('workspace')
  }, [client, workspaceId])

  // Single polling timer for the app. The controller is idempotent, and the effect
  // stops it when there is no workspace so no timer survives sign-out.
  useEffect(() => {
    if (!client || !workspaceId) return
    const controller = createPollController({
      intervalMs: LIVE_POLL_MS,
      onTick: () => void refreshRef.current('poll'),
      isHidden: () => typeof document !== 'undefined' && document.hidden,
    })
    controller.start()
    return () => controller.stop()
  }, [client, workspaceId])

  // Refresh when the tab becomes visible, the network returns, or the window is focused.
  useEffect(() => {
    if (!client || !workspaceId) return

    const onVisible = () => {
      if (typeof document !== 'undefined' && document.hidden) return
      setNow(Date.now())
      void refreshRef.current('visible')
    }
    const onOnline = () => {
      setNow(Date.now())
      void refreshRef.current('online')
    }

    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('focus', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('focus', onVisible)
    }
  }, [client, workspaceId])

  // Unmount: release the audio graph and the context, never leave a loop running.
  useEffect(() => {
    return () => {
      generation.current += 1
      engineRef.current?.dispose()
      engineRef.current = null
    }
  }, [])

  const health = useMemo(() => buildHealthMap(monitors, now), [monitors, now])
  const downMonitors = useMemo(() => deriveDownMonitors(monitors, now), [monitors, now])
  const downKey = downMonitors.map((monitor) => monitor.id).sort().join(',')
  const isMuted = mutedUntil > now

  // First user interaction unlocks audio, so the alarm can sound without an extra click.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const unlock = () => {
      const engine = getEngine()
      if (!engine) return
      void engine.unlock().then(() => setAudioState(engine.state))
    }
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [getEngine])

  // Alarm is a pure function of (any DOWN) and (not muted). `downKey` keeps the effect
  // from re-running on unrelated renders, so only one source node is ever created.
  useEffect(() => {
    const engine = getEngine()
    if (!engine) return
    if (!downKey || isMuted) {
      engine.stop()
      setAudioState(engine.state)
      return
    }
    engine.start()
    setAudioState(engine.state)
  }, [downKey, isMuted, getEngine])

  // Keep "now" moving so staleness and the mute countdown stay accurate even when the
  // tab is hidden and polling is paused.
  useEffect(() => {
    if (!downKey && !isMuted) return
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [downKey, isMuted])

  const mute = useCallback(() => {
    if (!workspaceId) return
    const until = muteAlarm(browserStorage(), workspaceId, Date.now())
    setMutedUntil(until)
    setNow(Date.now())
  }, [workspaceId])

  const unmute = useCallback(() => {
    if (!workspaceId) return
    clearAlarmMute(browserStorage(), workspaceId)
    setMutedUntil(0)
    setNow(Date.now())
  }, [workspaceId])

  const enableAudio = useCallback(async () => {
    const engine = getEngine()
    if (!engine) return false
    const unlocked = await engine.unlock()
    if (unlocked && downKey) engine.start()
    setAudioState(engine.state)
    return unlocked
  }, [downKey, getEngine])

  const value = useMemo<LiveDataValue>(
    () => ({
      monitors,
      health,
      downMonitors,
      revision,
      loading,
      syncing,
      error,
      lastSyncedAt,
      now,
      mutedUntil,
      isMuted,
      audioState,
      refresh,
      mute,
      unmute,
      enableAudio,
    }),
    [
      monitors,
      health,
      downMonitors,
      revision,
      loading,
      syncing,
      error,
      lastSyncedAt,
      now,
      mutedUntil,
      isMuted,
      audioState,
      refresh,
      mute,
      unmute,
      enableAudio,
    ],
  )

  return <LiveDataContext.Provider value={value}>{children}</LiveDataContext.Provider>
}

export function useLiveData(): LiveDataValue {
  const context = useContext(LiveDataContext)
  if (!context) throw new Error('useLiveData must be used inside LiveDataProvider')
  return context
}
