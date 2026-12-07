import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Monitor as MonitorIcon,
  PauseCircle,
  RefreshCw,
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
import { fetchAnalytics, fetchIncidents, fetchMonitors } from '../lib/api'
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

export default function Dashboard() {
  const { client, workspace, profile, role } = useApp()
  const [analytics, setAnalytics] = useState<WorkspaceAnalytics | null>(null)
  const [monitors, setMonitors] = useState<Monitor[]>([])
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [recentChecks, setRecentChecks] = useState<Check[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    async (manual = false) => {
      if (!client || !workspace) return
      if (manual) setRefreshing(true)
      else setLoading(true)
      setError(null)

      try {
        const to = new Date()
        const from = new Date(to.getTime() - 24 * 60 * 60 * 1000)

        const [nextAnalytics, nextMonitors, nextIncidents] = await Promise.all([
          fetchAnalytics(client, workspace.id, from, to),
          fetchMonitors(client, workspace.id),
          fetchIncidents(client, workspace.id),
        ])

        setAnalytics(nextAnalytics)
        setMonitors(nextMonitors)
        setIncidents(nextIncidents)

        if (nextMonitors.length > 0) {
          const { data } = await client
            .from('monitor_check_history')
            .select('*')
            .in('monitor_id', nextMonitors.map((monitor) => monitor.id))
            .order('check_at', { ascending: false })
            .limit(8)
          setRecentChecks((data ?? []) as Check[])
        } else {
          setRecentChecks([])
        }
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'Could not load the dashboard.')
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [client, workspace],
  )

  useEffect(() => {
    void load()
  }, [load])

  const totals = analytics?.totals
  const activeIncidents = useMemo(
    () => incidents.filter((incident) => incident.status === 'open' || incident.status === 'acknowledged'),
    [incidents],
  )

  const responseSeries = useMemo(
    () =>
      (analytics?.series ?? []).map((bucket) => ({
        label: analytics?.bucket === 'hour'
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
        uptime: monitor.uptime_percentage,
      })),
    [analytics],
  )

  const monitorName = (id: string) => monitors.find((monitor) => monitor.id === id)?.name ?? 'Monitor'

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
            <Button variant="secondary" onClick={() => void load(true)} loading={refreshing}>
              <RefreshCw size={15} /> Refresh
            </Button>
          }
        />

        {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((key) => (
              <Skeleton key={key} className="h-28 w-full" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total monitors"
              value={totals?.total_monitors ?? 0}
              hint={`${totals?.paused_monitors ?? 0} paused`}
              icon={<MonitorIcon size={16} />}
            />
            <StatCard
              label="Operational"
              value={totals?.operational_monitors ?? 0}
              hint="Responding with the expected status"
              icon={<CheckCircle2 size={16} />}
              tone="success"
            />
            <StatCard
              label="Down"
              value={totals?.down_monitors ?? 0}
              hint={`${totals?.unknown_monitors ?? 0} awaiting first check`}
              icon={<XCircle size={16} />}
              tone="danger"
            />
            <StatCard
              label="Active incidents"
              value={activeIncidents.length}
              hint={`${totals?.total_incidents ?? 0} in the last 24h`}
              icon={<AlertTriangle size={16} />}
              tone="warning"
            />
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Overall uptime"
            value={formatUptime(totals?.uptime_percentage)}
            hint={`${totals?.total_checks ?? 0} checks in 24h`}
            icon={<Activity size={16} />}
            tone="success"
          />
          <StatCard
            label="Avg response"
            value={formatMs(totals?.avg_response_ms)}
            hint="Across successful checks"
            icon={<Clock size={16} />}
          />
          <StatCard
            label="Checks recorded"
            value={totals?.successful_checks ?? 0}
            hint={`${totals?.failure_rate !== null && totals?.failure_rate !== undefined ? `${totals.failure_rate.toFixed(2)}% failed` : 'No failures recorded'}`}
            icon={<CheckCircle2 size={16} />}
          />
          <StatCard
            label="Paused"
            value={totals?.paused_monitors ?? 0}
            hint="Not being checked"
            icon={<PauseCircle size={16} />}
            tone="warning"
          />
        </div>

        {(totals?.total_monitors ?? 0) === 0 ? (
          <EmptyState
            title="No monitors in this workspace yet"
            description="Create a monitor to start collecting real uptime and latency data. Charts fill in as checks run."
            action={
              role !== 'viewer' ? (
                <Link to="/monitors/new">
                  <Button>Create your first monitor</Button>
                </Link>
              ) : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Response time" description="Average latency per hour (24h)">
              {responseSeries.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted">
                  No checks recorded yet. Data appears after the first scheduled run.
                </p>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={responseSeries}>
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
                <p className="py-10 text-center text-sm text-muted">No monitor data yet.</p>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={uptimeSeries}>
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
        )}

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
              <p className="py-6 text-center text-sm text-muted">No active incidents.</p>
            ) : (
              <ul className="divide-y divide-edge">
                {activeIncidents.slice(0, 4).map((incident) => (
                  <li key={incident.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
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
              <p className="py-6 text-center text-sm text-muted">No checks recorded yet.</p>
            ) : (
              <ul className="divide-y divide-edge">
                {recentChecks.map((check) => (
                  <li key={check.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-ink">{monitorName(check.monitor_id)}</p>
                      <p className="text-xs text-muted">{relativeTime(check.check_at)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted">{formatMs(check.response_time_ms)}</span>
                      <Badge tone={statusTone(check.status)}>{check.status}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </DashboardLayout>
  )
}
