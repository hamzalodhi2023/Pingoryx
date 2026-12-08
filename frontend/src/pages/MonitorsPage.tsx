import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Play, Pause, Plus, Search, Trash2 } from 'lucide-react'
import DashboardLayout from '../components/layout/DashboardLayout'
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  Input,
  PageHeader,
  Skeleton,
  cx,
} from '../components/ui'
import { useApp } from '../context/AppContext'
import { useLiveData } from '../context/LiveDataContext'
import { useLiveSync } from '../hooks/useLiveSync'
import {
  deleteMonitor,
  fetchAnalytics,
  requestMonitorCheck,
  updateMonitor,
} from '../lib/api'
import { formatMs, formatUptime, intervalLabel, relativeTime, statusTone } from '../lib/format'
import type { AnalyticsMonitor, Monitor, WorkspaceAnalytics } from '../lib/types'

export default function MonitorsPage() {
  const { client, workspace, canWrite } = useApp()
  const { monitors, health } = useLiveData()
  const [analytics, setAnalytics] = useState<WorkspaceAnalytics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async (silent = false) => {
    if (!client || !workspace) return
    if (!silent) {
      setLoading(true)
      setError(null)
    }
    try {
      const to = new Date()
      const from = new Date(to.getTime() - 24 * 60 * 60 * 1000)
      setAnalytics(await fetchAnalytics(client, workspace.id, from, to))
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load monitors.')
    } finally {
      setLoading(false)
    }
  }, [client, workspace])

  useEffect(() => {
    void load()
  }, [load])

  useLiveSync(() => void load(true))

  const statsByMonitor = useMemo(() => {
    const map = new Map<string, AnalyticsMonitor>()
    for (const monitor of analytics?.monitors ?? []) map.set(monitor.id, monitor)
    return map
  }, [analytics])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return monitors
    return monitors.filter(
      (monitor) =>
        monitor.name.toLowerCase().includes(needle) || monitor.url.toLowerCase().includes(needle),
    )
  }, [monitors, query])

  const togglePause = async (monitor: Monitor) => {
    if (!client) return
    setBusyId(monitor.id)
    try {
      await updateMonitor(client, monitor.id, { is_active: !monitor.is_active })
      await load()
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : 'Could not update the monitor.')
    } finally {
      setBusyId(null)
    }
  }

  const runNow = async (monitor: Monitor) => {
    if (!client) return
    setBusyId(monitor.id)
    try {
      await requestMonitorCheck(client, monitor.id)
      setError(null)
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : 'Could not schedule a check.')
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (monitor: Monitor) => {
    if (!client) return
    if (!window.confirm(`Delete "${monitor.name}"? Its check history and incidents are removed too.`)) {
      return
    }
    setBusyId(monitor.id)
    try {
      await deleteMonitor(client, monitor.id)
      await load()
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : 'Could not delete the monitor. Resolve its open incidents first.',
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Monitors"
          description="Every HTTP endpoint Pingoryx checks for this workspace."
          actions={
            canWrite ? (
              <Link to="/monitors/new">
                <Button>
                  <Plus size={16} /> New monitor
                </Button>
              </Link>
            ) : null
          }
        />

        {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

        <div className="relative max-w-sm">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search monitors"
            className="pl-9"
            aria-label="Search monitors"
          />
        </div>

        {loading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} className="h-20 w-full" />
            ))}
          </div>
        ) : monitors.length === 0 ? (
          <EmptyState
            title="No monitors yet"
            description="Add your first endpoint and Pingoryx will start recording uptime, latency and incidents."
            action={
              canWrite ? (
                <Link to="/monitors/new">
                  <Button>
                    <Plus size={16} /> Create monitor
                  </Button>
                </Link>
              ) : undefined
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState title="No monitors match your search" description="Try a different name or URL." />
        ) : (
          <div className="overflow-hidden rounded-xl border border-edge bg-panel shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="border-b border-edge bg-canvas text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Monitor</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Uptime 24h</th>
                    <th className="px-4 py-3 font-medium">Avg</th>
                    <th className="px-4 py-3 font-medium">Interval</th>
                    <th className="px-4 py-3 font-medium">Last check</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((monitor) => {
                    const stats = statsByMonitor.get(monitor.id)
                    // Stale checks show as unknown instead of a stale up/down badge.
                    const status = health[monitor.id] ?? 'unknown'
                    return (
                      <tr key={monitor.id} className="border-b border-edge last:border-0 hover:bg-canvas/60">
                        <td className="px-4 py-3">
                          <Link to={`/monitors/${monitor.id}`} className="font-medium text-ink hover:text-accent">
                            {monitor.name}
                          </Link>
                          <p className="mt-0.5 max-w-xs truncate text-xs text-muted" title={monitor.url}>
                            <span className="font-mono">{monitor.method}</span> {monitor.url}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={statusTone(status)}>{status}</Badge>
                        </td>
                        <td className="px-4 py-3 text-ink">{formatUptime(stats?.uptime_percentage)}</td>
                        <td className="px-4 py-3 text-ink">{formatMs(stats?.avg_response_ms)}</td>
                        <td className="px-4 py-3 text-muted">{intervalLabel(monitor.check_interval)}</td>
                        <td className="px-4 py-3 text-muted">{relativeTime(stats?.last_check ?? monitor.last_check)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {canWrite ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void runNow(monitor)}
                                  disabled={busyId === monitor.id || !monitor.is_active}
                                  title="Check now"
                                  aria-label={`Check ${monitor.name} now`}
                                  className="rounded-md p-1.5 text-muted hover:bg-canvas hover:text-accent disabled:opacity-40"
                                >
                                  <Play size={15} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void togglePause(monitor)}
                                  disabled={busyId === monitor.id}
                                  title={monitor.is_active ? 'Pause' : 'Resume'}
                                  aria-label={monitor.is_active ? `Pause ${monitor.name}` : `Resume ${monitor.name}`}
                                  className={cx(
                                    'rounded-md p-1.5 text-muted hover:bg-canvas hover:text-warning disabled:opacity-40',
                                  )}
                                >
                                  {monitor.is_active ? <Pause size={15} /> : <Play size={15} />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void remove(monitor)}
                                  disabled={busyId === monitor.id}
                                  title="Delete"
                                  aria-label={`Delete ${monitor.name}`}
                                  className="rounded-md p-1.5 text-muted hover:bg-danger/10 hover:text-danger disabled:opacity-40"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </>
                            ) : (
                              <Link to={`/monitors/${monitor.id}`} className="text-xs font-medium text-accent">
                                View
                              </Link>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <p className="text-xs text-muted">
          Checks run in the background on Supabase Cron, not in this browser tab. “Check now” marks the
          monitor as due; the next worker run picks it up within about a minute. Paused monitors are
          skipped until you resume them.
        </p>
      </div>
    </DashboardLayout>
  )
}
