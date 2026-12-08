import { AlertTriangle, Volume2, VolumeX, XCircle } from 'lucide-react'
import { useLiveData } from '../context/LiveDataContext'
import { Button } from './ui'

/**
 * Global DOWN banner. Rendered by the dashboard layout, so it is visible on every
 * authenticated page and survives navigation without re-fetching anything.
 *
 * Muting only silences audio: this banner (and the per-monitor badges) always stay.
 */
export default function DowntimeAlarmBanner() {
  const { downMonitors, isMuted, mutedUntil, now, audioState, mute, unmute, enableAudio } =
    useLiveData()

  if (downMonitors.length === 0) return null

  const count = downMonitors.length
  const minutesLeft = Math.max(1, Math.ceil((mutedUntil - now) / 60_000))
  const audioBlocked = audioState !== 'running'

  return (
    <section
      role="alert"
      aria-live="polite"
      className="border-b border-danger/30 bg-danger/10 px-4 py-3 sm:px-6"
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 sm:flex-row sm:items-start">
        <XCircle size={20} className="mt-0.5 shrink-0 text-danger" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">
            {count === 1 ? '1 monitor is down' : `${count} monitors are down`}
            <span className="ml-2 font-normal text-muted">
              {isMuted ? `alarm muted for ${minutesLeft} more min` : 'alarm active until every monitor recovers'}
            </span>
          </p>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
            {downMonitors.map((monitor) => (
              <li key={monitor.id} className="flex items-center gap-1.5">
                <AlertTriangle size={12} className="text-danger" aria-hidden />
                <span className="font-medium text-ink">{monitor.name}</span>
                <span className="tabular-nums">({monitor.consecutiveFailures} failed checks)</span>
              </li>
            ))}
          </ul>
          {audioBlocked ? (
            <p className="mt-1 text-xs text-muted">
              Your browser blocked sound until you interact with the page.
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {audioBlocked ? (
            <Button variant="secondary" size="sm" onClick={() => void enableAudio()}>
              <Volume2 size={14} /> Enable alarm sound
            </Button>
          ) : null}
          {isMuted ? (
            <Button variant="secondary" size="sm" onClick={unmute}>
              <Volume2 size={14} /> Unmute
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={mute}>
              <VolumeX size={14} /> Mute 15 min
            </Button>
          )}
        </div>
      </div>
    </section>
  )
}
