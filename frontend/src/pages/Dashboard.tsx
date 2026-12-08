import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Monitor as MonitorIcon,
  Plus,
  RefreshCw,
  Timer,
  XCircle,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import DashboardLayout from '../components/layout/DashboardLayout'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  PageHeader,
  Skeleton,
  StatCard,
} from '../components/ui'
import { useApp } from '../context/AppContext'
import { useLiveData } from '../context/LiveDataContext'
import { useLiveSync } from '../hooks/useLiveSync'
import { fetchAnalytics, fetchIncidents } from '../lib/api'
import {
  formatMs,
  formatShortDate,
  formatUptime,
  relativeTime,
  statusTone,
} from '../lib/format'
import type { Check, Incident, Monitor, WorkspaceAnalytics } from '../lib/types'

const chartTooltip = {
  background: 'var(--panel)',
  border: '1px solid var(--edge)',
  borderRadius: 8,
  color: 'var(--ink)',
  fontSize: 12,
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

export default function Dashboard() {
  const { client, workspace, profile, role } = useApp()
  // Monitors and their health come from the shared coordinator: one fetch for the whole
  // app, and the same values drive the global DOWN banner.
  const { monitors, downMonitors, health, revision } = useLiveData()
  const [analytics, setAnalytics] = useState<WorkspaceAnalytics | null>(null)
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [recentChecks, setRecentChecks] = useState<Check[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const load = useCallback(
    async (mode: 'initial' | 'manual' | 'poll' = 'initial') => {
      if (!client || !workspace) return
      if (mode === 'initial') setLoading(true)
      if (mode === 'manual') setRefreshing(true)
      if (mode !== 'poll') setError(null)

      try {
        const to = new Date()
        const from = new Date(to.getTime() - 24 * 60 * 60 * 1000)

        const [nextAnalytics, nextIncidents] = await Promise.all([
          fetchAnalytics(client, workspace.id, from, to),
          fetchIncidents(client, workspace.id),
        ])

        if (!mounted.current) return
        setAnalytics(nextAnalytics)
        setIncidents(nextIncidents)
        setUpdatedAt(new Date())
      } catch (loadError) {
        if (mounted.current && mode !== 'poll') {
          setError(loadError instanceof Error ? loadError.message : 'Could not load the dashboard.')
        }
      } finally {
        if (mounted.current) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    },
    [client, workspace],
  )

  useEffect(() => {
    void load('initial')
  }, [load])

  // No local timer: the coordinator owns the 30s cadence and this re-read only the
  // dashboard-specific aggregates.
  useLiveSync(() => void load('poll'))

  const monitorIds = useMemo(() => monitors.map((monitor) => monitor.id), [monitors])
  const monitorIdKey = monitorIds.join(',')

  useEffect(() => {
    if (!client || monitorIds.length === 0) {
      setRecentChecks([])
      return
    }
    let cancelled = false
    void (async () => {
      const { data } = await client
        .from('monitor_check_history')
        .select('*')
        .in('monitor_id', monitorIds)
        .order('check_at', { ascending: false })
        .limit(8)
      if (!cancelled) setRecentChecks((data ?? []) as Check[])
    })()
    return () => {
      cancelled = true
    }
    // monitorIdKey keeps this effect stable when the array identity changes but ids do not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, monitorIdKey, revision])

  const totals = analytics?.totals
  const activeIncidents = useMemo(
    () => incidents.filter((incident) => incident.status === 'open' || incident.status === 'acknowledged'),
    [incidents],
  )

  const totalsByMonitorId = useMemo(() => {
    const map = new Map<string, WorkspaceAnalytics['monitors'][number]>()
    for (const monitor of analytics?.monitors ?? []) map.set(monitor.id, monitor)
    return map
  }, [analytics])

  const monitorById = useMemo(() => {
    const map = new Map<string, Monitor>()
    for (const monitor of monitors) map.set(monitor.id, monitor)
    return map
  }, [monitors])

  const responseSeries = useMemo(
    () =>
      (analytics?.series ?? []).map((bucket) => ({
        label:
          analytics?.bucket === 'hour'
            ? new Date(bucket.bucket).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : formatShortDate(bucket.bucket),
        response: bucket.avg_response_ms,
        checks: bucket.checks,
      })),
    [analytics],
  )

  const uptimeSeries = useMemo(
    () =>
      (analytics?.monitors ?? []).map((monitor) => ({
        name: monitor.name.length > 14 ? `${monitor.name.slice(0, 13)}…` : monitor.name,
        uptime: monitor.uptime_percentage ?? 0,
      })),
    [analytics],
  )

  const monitorName = (id: string) => monitorById.get(id)?.name ?? 'Monitor'
  const hasMonitors = monitors.length > 0
  const downCount = downMonitors.length

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title={`Welcome back${profile?.first_name ? `, ${profile.first_name}` : ''}`}
          description={
            workspace
              ? `${workspace.name} · last 24 hours${role === 'viewer' ? ' · read-only access' : ''}`
              : 'Last 24 hours'
          }
          actions={
            <>
              {updatedAt ? (
                <span className="hidden text-xs text-muted sm:inline">
                  Updated {updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              ) : null}
              <Button variant="secondary" onClick={() => void load('manual')} loading={refreshing}>
                <RefreshCw size={15} /> Refresh
              </Button>
              {role !== 'viewer' ? (
                <Link to="/monitors/new">
                  <Button>
                    <Plus size={15} /> New monitor
                  </Button>
                </Link>
              ) : null}
            </>
          }
        />

        {error ? <ErrorBanner message={error} onRetry={() => void load('initial')} /> : null}

        {downCount > 0 ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3">
            <XCircle className="shrink-0 text-danger" size={18} aria-hidden />
            <p className="min-w-0 flex-1 text-sm text-ink">
              <span className="font-semibold text-danger">
                {downCount} {downCount === 1 ? 'monitor is' : 'monitors are'} failing
              </span>{' '}
              right now. Open the monitor to see the last error.
            </p>
            <Link to="/monitors" className="text-sm font-medium text-accent">
              View monitors
            </Link>
          </div>
        ) : null}

        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((key) => (
              <Skeleton key={key} className="h-28 w-full" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Uptime"
              value={formatUptime(totals?.uptime_percentage)}
              hint={`${totals?.total_checks ?? 0} checks in the last 24h`}
              icon={<Activity size={16} />}
              tone="success"
            />
            <StatCard
              label="Avg response"
              value={formatMs(totals?.avg_response_ms)}
              hint={`Fastest ${formatMs(totals?.min_response_ms)} · slowest ${formatMs(totals?.max_response_ms)}`}
              icon={<Timer size={16} />}
            />
            <StatCard
              label="Monitors"
              value={totals?.total_monitors ?? 0}
              hint={`${totals?.operational_monitors ?? 0} operational · ${totals?.paused_monitors ?? 0} paused`}
              icon={<MonitorIcon size={16} />}
            />
            <StatCard
              label="Active incidents"
              value={activeIncidents.length}
              hint={`${totals?.total_incidents ?? 0} opened in the last 24h`}
              icon={<AlertTriangle size={16} />}
              tone={activeIncidents.length > 0 ? 'danger' : 'success'}
            />
          </div>
        )}

        {!loading && !hasMonitors ? (
          <EmptyState
            icon={<MonitorIcon size={20} />}
            title="No monitors in this workspace yet"
            description="Create a monitor to start collecting real uptime and latency data. Charts and incidents fill in as scheduled checks run."
            action={
              role !== 'viewer' ? (
                <Link to="/monitors/new">
                  <Button>Create your first monitor</Button>
                </Link>
              ) : undefined
            }
          />
        ) : null}

        {hasMonitors ? (
          <>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card title="Response time" description="Average latency per hour (24h)">
                {responseSeries.length === 0 ? (
                  <p className="py-16 text-center text-sm text-muted">
                    No checks recorded yet. Data appears after the first scheduled run.
                  </p>
                ) : (
                  <ResponsiveContainer width="100%" height={240}>
                    <LineChart data={responseSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="var(--edge)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" stroke="var(--ink-faint)" tickLine={false} />
                      <YAxis stroke="var(--ink-faint)" tickLine={false} width={48} unit="ms" />
                      <Tooltip contentStyle={chartTooltip} labelStyle={{ color: 'var(--ink-soft)' }} />
                      <Line
                        type="monotone"
                        dataKey="response"
                        name="Avg response (ms)"
                        stroke="var(--chart-1)"
                        strokeWidth={2}
                        dot={false}
                        connectNulls
                      />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </Card>

              <Card title="Uptime by monitor" description="Successful checks ÷ total checks (24h)">
                {uptimeSeries.length === 0 ? (
                  <p className="py-16 text-center text-sm text-muted">No monitor data yet.</p>
                ) : (
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={uptimeSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="var(--edge)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="name" stroke="var(--ink-faint)" tickLine={false} />
                      <YAxis domain={[0, 100]} stroke="var(--ink-faint)" tickLine={false} width={44} unit="%" />
                      <Tooltip contentStyle={chartTooltip} labelStyle={{ color: 'var(--ink-soft)' }} />
                      <Bar dataKey="uptime" name="Uptime %" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </Card>
            </div>

            <Card
              title="Monitor status"
              description="Live state from the latest scheduled check"
              actions={
                <Link to="/monitors" className="flex items-center gap-1 text-sm font-medium text-accent">
                  All monitors <ArrowUpRight size={14} />
                </Link>
              }
            >
              {monitors.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">No monitors to show.</p>
              ) : (
                <div className="-mx-5 overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-edge text-xs uppercase tracking-wide text-muted">
                        <th className="px-5 py-2 font-medium">Monitor</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                        <th className="px-3 py-2 text-right font-medium">Uptime</th>
                        <th className="px-3 py-2 text-right font-medium">Avg</th>
                        <th className="px-3 py-2 text-right font-medium">Interval</th>
                        <th className="px-5 py-2 text-right font-medium">Last check</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-edge">
                      {monitors.map((monitor) => {
                        const stats = totalsByMonitorId.get(monitor.id)
                        // Derived health, not the raw last check: stale data is UNKNOWN.
                        const status = health[monitor.id] ?? 'unknown'
                        return (
                          <tr key={monitor.id} className="transition-colors hover:bg-canvas/60">
                            <td className="px-5 py-3">
                              <Link to={`/monitors/${monitor.id}`} className="group block min-w-0">
                                <span className="block truncate font-medium text-ink group-hover:text-accent">
                                  {monitor.name}
                                </span>
                                <span className="block truncate font-mono text-xs text-muted">
                                  {hostOf(monitor.url)}
                                </span>
                              </Link>
                            </td>
                            <td className="px-3 py-3">
                              {status === 'paused' ? (
                                <Badge tone="muted">
                                  <Clock size={11} /> paused
                                </Badge>
                              ) : status === 'up' ? (
                                <Badge tone={statusTone(status)}>
                                  <CheckCircle2 size={11} /> up
                                </Badge>
                              ) : (
                                <Badge tone={statusTone(status)}>
                                  <XCircle size={11} /> {status}
                                </Badge>
                              )}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-ink">
                              {formatUptime(stats?.uptime_percentage)}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-ink">
                              {formatMs(stats?.avg_response_ms)}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-muted">
                              {monitor.check_interval}s
                            </td>
                            <td className="px-5 py-3 text-right text-muted">
                              {relativeTime(monitor.last_check)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card
                title="Recent incidents"
                description="Opened automatically after consecutive failures"
                actions={
                  <Link to="/incidents" className="flex items-center gap-1 text-sm font-medium text-accent">
                    All incidents <ArrowUpRight size={14} />
                  </Link>
                }
              >
                {activeIncidents.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted">No active incidents.</p>
                ) : (
                  <ul className="divide-y divide-edge">
                    {activeIncidents.slice(0, 4).map((incident) => (
                      <li
                        key={incident.id}
                        className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">{incident.title}</p>
                          <p className="text-xs text-muted">
                            {monitorName(incident.monitor_id)} · {relativeTime(incident.detected_at)}
                          </p>
                        </div>
                        <Badge tone={statusTone(incident.severity === 'critical' ? 'down' : 'paused')}>
                          {incident.severity}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="Recent monitoring activity" description="Latest checks recorded by the worker">
                {recentChecks.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted">No checks recorded yet.</p>
                ) : (
                  <ul className="divide-y divide-edge">
                    {recentChecks.map((check) => (
                      <li
                        key={check.id}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm text-ink">{monitorName(check.monitor_id)}</p>
                          <p className="text-xs text-muted">
                            {relativeTime(check.check_at)}
                            {check.status_code ? ` · HTTP ${check.status_code}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs tabular-nums text-muted">
                            {formatMs(check.response_time_ms)}
                          </span>
                          <Badge tone={statusTone(check.status)}>{check.status}</Badge>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </>
        ) : null}
      </div>
    </DashboardLayout>
  )
}
