import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eraser,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Settings2,
  Trash2,
  X,
} from 'lucide-react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import DashboardLayout from '../components/layout/DashboardLayout'
import MonitorForm from '../components/MonitorForm'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Modal,
  Skeleton,
  StatCard,
  cx,
} from '../components/ui'
import { useApp } from '../context/AppContext'
import { useLiveData } from '../context/LiveDataContext'
import { useLiveSync } from '../hooks/useLiveSync'
import {
  clearMonitorCheckHistory,
  deleteMonitor,
  fetchAnalytics,
  fetchChecks,
  fetchIncidents,
  fetchMonitor,
  getMonitorSecretStatus,
  requestMonitorCheck,
  setMonitorSecrets,
  updateMonitor,
  type MonitorInput,
  type MonitorSecretsInput,
} from '../lib/api'
import { formatDateTime, formatMs, formatUptime, intervalLabel, relativeTime, statusTone, formatErrorCategory } from '../lib/format'
import { ManualCheckTracker, type CheckRow } from '../lib/manual-check'
import type { Check, Incident, Monitor, MonitorSecretStatus as SecretStatus, WorkspaceAnalytics } from '../lib/types'

type ManualCheckUi =
  | { phase: 'idle' }
  | { phase: 'queued' }
  | { phase: 'recorded'; check: CheckRow }
  | { phase: 'timeout' }
  | { phase: 'paused' }
  | { phase: 'error'; message: string }

export default function MonitorDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { client, workspace, canWrite } = useApp()
  const { health, refresh } = useLiveData()

  const [monitor, setMonitor] = useState<Monitor | null>(null)
  const [checks, setChecks] = useState<Check[]>([])
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [analytics, setAnalytics] = useState<WorkspaceAnalytics | null>(null)
  const [secretStatus, setSecretStatus] = useState<SecretStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [clearOpen, setClearOpen] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [clearError, setClearError] = useState<string | null>(null)
  const [clearNotice, setClearNotice] = useState<{ count: number } | null>(null)
  const [checkState, setCheckState] = useState<ManualCheckUi>({ phase: 'idle' })
  const trackerRef = useRef(new ManualCheckTracker())
  const clearInFlightRef = useRef(false)
  const mountedRef = useRef(true)

  const load = useCallback(async (silent = false) => {
    if (!client || !workspace || !id) return
    if (!silent) {
      setLoading(true)
      setError(null)
    }
    try {
      const to = new Date()
      const from = new Date(to.getTime() - 24 * 60 * 60 * 1000)
      const [nextMonitor, nextChecks, nextIncidents, nextAnalytics] = await Promise.all([
        fetchMonitor(client, id),
        fetchChecks(client, id, 100),
        fetchIncidents(client, workspace.id),
        fetchAnalytics(client, workspace.id, from, to, id),
      ])

      setMonitor(nextMonitor)
      setChecks(nextChecks)
      setIncidents(nextIncidents.filter((incident) => incident.monitor_id === id))
      setAnalytics(nextAnalytics)

      try {
        setSecretStatus(await getMonitorSecretStatus(client, id))
      } catch {
        setSecretStatus(null)
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load this monitor.')
    } finally {
      setLoading(false)
    }
  }, [client, workspace, id])

  useEffect(() => {
    void load()
  }, [load])

  useLiveSync(() => void load(true))

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // A different monitor means a different check history and check state.
  useEffect(() => {
    setCheckState({ phase: 'idle' })
    setClearNotice(null)
    setClearError(null)
    setClearOpen(false)
  }, [id])

  const stats = analytics?.monitors?.[0]
  // Derived health, so a stale check can never present as up or down.
  const currentStatus = monitor ? health[monitor.id] ?? 'unknown' : 'unknown'

  const chartData = useMemo(
    () =>
      [...checks]
        .reverse()
        .map((check) => ({
          label: new Date(check.check_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          response: check.response_time_ms,
          success: check.success,
        })),
    [checks],
  )

  const handleSave = async (input: MonitorInput, secrets: MonitorSecretsInput | null) => {
    if (!client || !monitor) return
    setSaving(true)
    try {
      const updated = await updateMonitor(client, monitor.id, input)
      if (secrets) {
        await setMonitorSecrets(client, monitor.id, secrets)
        setSecretStatus(await getMonitorSecretStatus(client, monitor.id))
      }
      setMonitor(updated)
      setEditing(false)
      setError(null)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save the monitor.')
    } finally {
      setSaving(false)
    }
  }

  const togglePause = async () => {
    if (!client || !monitor) return
    setBusy(true)
    try {
      setMonitor(await updateMonitor(client, monitor.id, { is_active: !monitor.is_active }))
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : 'Could not update the monitor.')
    } finally {
      setBusy(false)
    }
  }

  /**
   * Queue a check and wait for it to be persisted.
   *
   * The worker only claims monitors with `is_active = TRUE`, so a paused monitor must
   * be resumed first — otherwise the queue write would sit there forever and the UI
   * would look broken. For active monitors the tracker prevents double-clicks, polls
   * the same query Recent checks uses, and reports recorded / timeout honestly.
   */
  const runNow = async () => {
    if (!client || !monitor) return
    if (checkState.phase === 'queued') return
    setError(null)

    if (!monitor.is_active) {
      setCheckState({ phase: 'paused' })
      return
    }

    setCheckState({ phase: 'queued' })
    try {
      const result = await trackerRef.current.run(monitor.id, {
        isActive: () => monitor.is_active,
        request: () => requestMonitorCheck(client, monitor.id),
        latest: () => fetchChecks(client, monitor.id, 1),
      })
      if (!mountedRef.current) return

      if (result.outcome === 'recorded') {
        setCheckState({ phase: 'recorded', check: result.check })
        await load(true)
      } else if (result.outcome === 'duplicate') {
        // Another run is already in flight; leave the queued state in place.
      } else if (result.outcome === 'paused') {
        setCheckState({ phase: 'paused' })
      } else {
        setCheckState({ phase: 'timeout' })
      }
    } catch (runError) {
      if (!mountedRef.current) return
      setCheckState({
        phase: 'error',
        message:
          runError instanceof Error ? runError.message : 'Could not request a check for this monitor.',
      })
    }
  }

  const remove = async () => {
    if (!client || !monitor) return
    if (!window.confirm(`Delete "${monitor.name}"? This cannot be undone.`)) return
    setBusy(true)
    try {
      await deleteMonitor(client, monitor.id)
      navigate('/monitors', { replace: true })
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : 'Could not delete the monitor. Resolve its incidents first.',
      )
      setBusy(false)
    }
  }

  /**
   * Delete this monitor's check rows through the authorized RPC, then reload the page
   * data and ask the shared live-data coordinator to refresh the rest of the app.
   * `clearInFlightRef` is the single-flight guard: it closes the gap before React
   * re-renders the disabled confirm button, so a double click cannot send two RPCs.
   */
  const clearHistory = async () => {
    if (!client || !monitor || clearInFlightRef.current) return
    clearInFlightRef.current = true
    setClearing(true)
    setClearError(null)
    try {
      const deleted = await clearMonitorCheckHistory(client, monitor.id)
      setClearOpen(false)
      setClearNotice({ count: deleted })
      setCheckState({ phase: 'idle' })
      await load(true)
      void refresh()
    } catch (clearHistoryError) {
      const message = clearHistoryError instanceof Error ? clearHistoryError.message : ''
      // The RPC runs in one transaction, so a failure leaves the history untouched.
      setClearError(
        /not authorized|permission denied/i.test(message)
          ? 'You do not have permission to clear this monitor’s check history.'
          : 'Could not clear the check history. Nothing was deleted.',
      )
    } finally {
      clearInFlightRef.current = false
      setClearing(false)
    }
  }

  if (loading) {
    return (
      <DashboardLayout>
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </DashboardLayout>
    )
  }

  if (!monitor) {
    return (
      <DashboardLayout>
        <ErrorBanner
          title="Monitor not found"
          message={error ?? 'This monitor does not exist or you do not have access to it.'}
        />
        <div className="mt-4">
          <Link to="/monitors">
            <Button variant="secondary">
              <ArrowLeft size={15} /> Back to monitors
            </Button>
          </Link>
        </div>
      </DashboardLayout>
    )
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <Link to="/monitors" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
              <ArrowLeft size={14} /> Monitors
            </Link>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{monitor.name}</h1>
              <Badge tone={statusTone(currentStatus)}>{currentStatus}</Badge>
            </div>
            <p className="mt-1 break-all text-sm text-muted">
              <span className="font-mono text-xs uppercase">{monitor.method}</span> {monitor.url}
            </p>
            {monitor.description ? <p className="mt-1 text-sm text-muted">{monitor.description}</p> : null}
          </div>

          {canWrite ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() => void runNow()}
                loading={checkState.phase === 'queued'}
                disabled={busy}
              >
                <RefreshCw size={15} /> Check now
              </Button>
              <Button variant="secondary" onClick={() => void togglePause()} disabled={busy}>
                {monitor.is_active ? <Pause size={15} /> : <Play size={15} />}
                {monitor.is_active ? 'Pause' : 'Resume'}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setError(null)
                  setEditing(true)
                }}
              >
                <Settings2 size={15} /> Edit
              </Button>
              <Button
                variant="danger"
                onClick={() => void remove()}
                disabled={busy}
                aria-label="Delete monitor"
              >
                <Trash2 size={15} />
              </Button>
            </div>
          ) : null}
        </div>

        {checkState.phase !== 'idle' ? (
          <div
            role="status"
            aria-live="polite"
            className={cx(
              'flex flex-wrap items-center gap-x-2 gap-y-2 rounded-lg border px-3 py-2 text-sm',
              checkState.phase === 'error'
                ? 'border-danger/30 bg-danger/5 text-danger'
                : 'border-edge bg-panel text-muted',
            )}
          >
            {checkState.phase === 'queued' ? (
              <>
                <Loader2 size={15} className="animate-spin text-accent" aria-hidden />
                <span className="min-w-0 break-words text-ink">
                  Check queued. The worker records it within about 30 seconds.
                </span>
              </>
            ) : null}

            {checkState.phase === 'recorded' ? (
              <>
                <CheckCircle2 size={15} className="text-success" aria-hidden />
                <span className="text-ink">Check recorded</span>
                <Badge tone={statusTone(checkState.check.status ?? 'unknown')}>
                  {checkState.check.status ?? 'recorded'}
                </Badge>
                <span>status {checkState.check.status_code ?? '—'}</span>
                <span aria-hidden>·</span>
                <span>{formatMs(checkState.check.response_time_ms)}</span>
              </>
            ) : null}

            {checkState.phase === 'timeout' ? (
              <>
                <Clock size={15} aria-hidden />
                <span className="min-w-0 break-words">
                  No result yet. The worker runs every 30 seconds and Recent checks updates
                  automatically when the row is stored.
                </span>
                <Button variant="ghost" size="sm" onClick={() => void load(true)}>
                  <RefreshCw size={14} /> Refresh
                </Button>
              </>
            ) : null}

            {checkState.phase === 'paused' ? (
              <>
                <Pause size={15} className="text-warning" aria-hidden />
                <span className="min-w-0 break-words text-ink">
                  This monitor is paused, so scheduled and manual checks are skipped.
                </span>
                <Button variant="secondary" size="sm" onClick={() => void togglePause()} disabled={busy}>
                  <Play size={14} /> Resume to run checks
                </Button>
              </>
            ) : null}

            {checkState.phase === 'error' ? (
              <>
                <AlertCircle size={15} aria-hidden />
                <span className="min-w-0 break-words">{checkState.message}</span>
              </>
            ) : null}
          </div>
        ) : null}

        {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

        {clearNotice ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-start gap-3 rounded-lg border border-success/30 bg-success/5 px-3 py-2 text-sm"
          >
            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" aria-hidden />
            <p className="min-w-0 flex-1 break-words text-ink">
              {clearNotice.count > 0
                ? `${clearNotice.count.toLocaleString()} check${clearNotice.count === 1 ? '' : 's'} deleted. `
                : 'Check history cleared. '}
              {monitor.is_active
                ? 'New checks will appear after the next scheduled run.'
                : 'Resume the monitor to start a fresh history.'}
            </p>
            <button
              type="button"
              onClick={() => setClearNotice(null)}
              aria-label="Dismiss message"
              className="shrink-0 rounded p-0.5 text-muted hover:text-ink"
            >
              <X size={15} />
            </button>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Uptime 24h" value={formatUptime(stats?.uptime_percentage)} tone="success" />
          <StatCard label="Average" value={formatMs(stats?.avg_response_ms)} />
          <StatCard
            label="Min / max"
            value={`${formatMs(stats?.min_response_ms)} / ${formatMs(stats?.max_response_ms)}`}
          />
          <StatCard
            label="Checks"
            value={stats?.checks ?? 0}
            hint={`Every ${intervalLabel(monitor.check_interval)} · timeout ${monitor.timeout_seconds}s`}
          />
        </div>

        <Card title="Response time" description="Last 100 checks">
          {chartData.length === 0 ? (
            <EmptyState
              title="No checks recorded"
              description="The worker records this monitor on its schedule. Use “Check now” to queue a check immediately."
            />
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={chartData}>
                <CartesianGrid stroke="var(--edge)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" stroke="var(--ink-faint)" tickLine={false} minTickGap={24} />
                <YAxis stroke="var(--ink-faint)" tickLine={false} width={48} unit="ms" />
                <Tooltip
                  contentStyle={{
                    background: 'var(--panel)',
                    border: '1px solid var(--edge)',
                    borderRadius: 8,
                    color: 'var(--ink)',
                    fontSize: 12,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="response"
                  name="Response (ms)"
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card
            title="Recent checks"
            className="lg:col-span-2"
            actions={
              canWrite ? (
                <Button
                  variant="dangerGhost"
                  size="sm"
                  onClick={() => {
                    setClearError(null)
                    setClearOpen(true)
                  }}
                  disabled={checks.length === 0 || clearing}
                  title={checks.length === 0 ? 'There is no check history to clear.' : undefined}
                  aria-label={`Clear check history for ${monitor.name}`}
                >
                  <Eraser size={14} /> Clear check history
                </Button>
              ) : undefined
            }
          >
            {checks.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">No check history yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th className="pb-2 font-medium">Checked</th>
                      <th className="pb-2 font-medium">Result</th>
                      <th className="pb-2 font-medium">Status code</th>
                      <th className="pb-2 font-medium">Latency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checks.slice(0, 25).map((check) => (
                      <tr key={check.id} className="border-t border-edge">
                        <td className="py-2 text-muted">{formatDateTime(check.check_at)}</td>
                        <td className="py-2">
                          <Badge tone={statusTone(check.status)}>{check.status}</Badge>
                          <span className="text-xs text-muted ml-1">{formatErrorCategory(check.status, check.error_message)}</span>
                        </td>
                        <td className="py-2 text-ink">{check.status_code !== null ? `HTTP ${check.status_code}` : '—'}</td>
                        <td className="py-2 text-ink">{formatMs(check.response_time_ms)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="space-y-6">
            <Card title="Configuration">
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Expected status</dt>
                  <dd className="text-ink">{monitor.expected_status_code}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Interval</dt>
                  <dd className="text-ink">{intervalLabel(monitor.check_interval)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Timeout</dt>
                  <dd className="text-ink">{monitor.timeout_seconds}s</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Assertions</dt>
                  <dd className="text-ink">{monitor.response_assertions?.length ?? 0}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Last check</dt>
                  <dd className="text-ink">{relativeTime(monitor.last_check)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Request auth</dt>
                  <dd className="text-ink">
                    {secretStatus?.configured ? secretStatus.auth_type : 'not set'}
                  </dd>
                </div>
                {secretStatus?.header_keys?.length ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Header names</dt>
                    <dd className="max-w-[60%] truncate font-mono text-xs text-ink">
                      {secretStatus.header_keys.join(', ')}
                    </dd>
                  </div>
                ) : null}
              </dl>
              <p className="mt-3 text-xs text-muted">
                Header values and credentials are stored server-side only and are never sent to the browser.
              </p>
            </Card>

            <Card title="Incidents">
              {incidents.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted">No incidents recorded for this monitor.</p>
              ) : (
                <ul className="divide-y divide-edge">
                  {incidents.slice(0, 5).map((incident) => (
                    <li key={incident.id} className="py-2.5 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm text-ink">{incident.title}</p>
                        <Badge tone={incident.status === 'resolved' ? 'success' : 'danger'}>
                          {incident.status}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {relativeTime(incident.detected_at)}
                        {incident.resolved_at ? ` · resolved ${relativeTime(incident.resolved_at)}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      </div>

      <Modal
        open={editing}
        onClose={() => {
          if (saving) return
          setEditing(false)
          setError(null)
        }}
        title="Edit monitor"
        description="Changes apply on the next scheduled check."
        wide
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                if (saving) return
                setEditing(false)
                setError(null)
              }}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" form="edit-monitor-form" loading={saving}>
              Save changes
            </Button>
          </>
        }
      >
        <MonitorForm
          formId="edit-monitor-form"
          showActions={false}
          initial={monitor}
          secretStatus={secretStatus}
          submitting={saving}
          error={error}
          submitLabel="Save changes"
          onSubmit={handleSave}
        />
      </Modal>

      <Modal
        open={clearOpen}
        onClose={() => {
          if (clearing) return
          setClearOpen(false)
          setClearError(null)
        }}
        title="Clear check history"
        description={`This permanently deletes the recorded checks for “${monitor.name}”.`}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                if (clearing) return
                setClearOpen(false)
                setClearError(null)
              }}
              disabled={clearing}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => void clearHistory()}
              loading={clearing}
              disabled={clearing}
            >
              <Eraser size={15} /> Clear check history
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-danger/30 bg-danger/5 p-4">
            <div className="flex gap-3">
              <AlertCircle className="mt-0.5 shrink-0 text-danger" size={18} aria-hidden />
              <div className="min-w-0 space-y-1">
                <p className="break-words text-sm font-semibold text-ink">{monitor.name}</p>
                <p className="break-words text-sm text-muted">
                  {monitor.method} {monitor.url}
                </p>
              </div>
            </div>
          </div>

          <p className="break-words text-sm text-muted">
            Every stored check for this monitor will be deleted permanently. The check count,
            response-time chart and uptime figures will be recalculated from the new history, and
            the last-check timestamp will reset until the next check is recorded.
          </p>
          <p className="break-words text-sm text-muted">
            The monitor itself, its URL, headers, method, interval and expected status are kept.
            Incidents and alert history are also kept because they are the audit trail of what
            happened, not derived check rows.
          </p>
          <p className="break-words text-sm font-medium text-danger">
            {monitor.is_active
              ? 'This cannot be undone. Monitoring continues automatically; the next scheduled check starts a fresh history.'
              : 'This cannot be undone. The monitor is paused, so fresh history begins when you resume it.'}
          </p>

          {clearError ? (
            <p
              role="alert"
              className="break-words rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger"
            >
              {clearError}
            </p>
          ) : null}
        </div>
      </Modal>
    </DashboardLayout>
  )
}
