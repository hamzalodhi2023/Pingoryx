import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Pause, Play, RefreshCw, Settings2, Trash2 } from 'lucide-react'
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
} from '../components/ui'
import { useApp } from '../context/AppContext'
import { useLiveData } from '../context/LiveDataContext'
import { useLiveSync } from '../hooks/useLiveSync'
import {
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
import { formatDateTime, formatMs, formatUptime, intervalLabel, relativeTime, statusTone } from '../lib/format'
import type { Check, Incident, Monitor, MonitorSecretStatus as SecretStatus, WorkspaceAnalytics } from '../lib/types'

export default function MonitorDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { client, workspace, canWrite } = useApp()
  const { health } = useLiveData()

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

  const runNow = async () => {
    if (!client || !monitor) return
    setBusy(true)
    try {
      await requestMonitorCheck(client, monitor.id)
      setError(null)
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : 'Could not schedule a check.')
    } finally {
      setBusy(false)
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
              <Button variant="secondary" onClick={() => void runNow()} loading={busy}>
                <RefreshCw size={15} /> Check now
              </Button>
              <Button variant="secondary" onClick={() => void togglePause()} disabled={busy}>
                {monitor.is_active ? <Pause size={15} /> : <Play size={15} />}
                {monitor.is_active ? 'Pause' : 'Resume'}
              </Button>
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Settings2 size={15} /> Edit
              </Button>
              <Button variant="danger" onClick={() => void remove()} disabled={busy}>
                <Trash2 size={15} />
              </Button>
            </div>
          ) : null}
        </div>

        {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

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
          <Card title="Recent checks" className="lg:col-span-2">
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
                        </td>
                        <td className="py-2 text-ink">{check.status_code ?? '—'}</td>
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
        onClose={() => setEditing(false)}
        title="Edit monitor"
        description="Changes apply on the next scheduled check."
        wide
      >
        <MonitorForm
          initial={monitor}
          secretStatus={secretStatus}
          submitting={saving}
          submitLabel="Save changes"
          onSubmit={handleSave}
          onCancel={() => setEditing(false)}
        />
      </Modal>
    </DashboardLayout>
  )
}
