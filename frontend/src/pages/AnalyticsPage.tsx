import { useCallback, useEffect, useMemo, useState } from 'react'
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
import { BarChart3, RefreshCw } from 'lucide-react'
import DashboardLayout from '../components/layout/DashboardLayout'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  PageHeader,
  Select,
  Skeleton,
  StatCard,
  cx,
} from '../components/ui'
import { useApp } from '../context/AppContext'
import { useLiveData } from '../context/LiveDataContext'
import { useLiveSync } from '../hooks/useLiveSync'
import { fetchAnalytics } from '../lib/api'
import { formatDuration, formatMs, formatShortDate, formatUptime, statusTone } from '../lib/format'
import type { WorkspaceAnalytics } from '../lib/types'

type RangeKey = '24h' | '7d' | '30d'

const ranges: Record<RangeKey, { label: string; hours: number }> = {
  '24h': { label: 'Last 24 hours', hours: 24 },
  '7d': { label: 'Last 7 days', hours: 24 * 7 },
  '30d': { label: 'Last 30 days', hours: 24 * 30 },
}

const tooltipStyle = {
  background: 'var(--panel)',
  border: '1px solid var(--edge)',
  borderRadius: 8,
  color: 'var(--ink)',
  fontSize: 12,
}

export default function AnalyticsPage() {
  const { client, workspace, canWrite } = useApp()
  const { monitors } = useLiveData()
  const [range, setRange] = useState<RangeKey>('24h')
  const [monitorFilter, setMonitorFilter] = useState<string>('all')
  const [analytics, setAnalytics] = useState<WorkspaceAnalytics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (silent = false) => {
    if (!client || !workspace) return
    if (!silent) {
      setLoading(true)
      setError(null)
    }
    try {
      const to = new Date()
      const from = new Date(to.getTime() - ranges[range].hours * 60 * 60 * 1000)
      setAnalytics(
        await fetchAnalytics(
          client,
          workspace.id,
          from,
          to,
          monitorFilter === 'all' ? undefined : monitorFilter,
        ),
      )
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load analytics.')
    } finally {
      setLoading(false)
    }
  }, [client, workspace, range, monitorFilter])

  useEffect(() => {
    void load()
  }, [load])

  useLiveSync(() => void load(true))

  const totals = analytics?.totals

  const responseSeries = useMemo(
    () =>
      (analytics?.series ?? []).map((bucket) => ({
        label:
          analytics?.bucket === 'hour'
            ? new Date(bucket.bucket).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : formatShortDate(bucket.bucket),
        response: bucket.avg_response_ms,
        checks: bucket.checks,
        successful: bucket.successful,
      })),
    [analytics],
  )

  const uptimeSeries = useMemo(
    () =>
      (analytics?.monitors ?? []).map((monitor) => ({
        name: monitor.name.length > 16 ? `${monitor.name.slice(0, 15)}…` : monitor.name,
        uptime: monitor.uptime_percentage,
      })),
    [analytics],
  )

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Analytics"
          description="Uptime is successful checks ÷ total checks in the selected window. Monitors without checks report “No data”."
          actions={
            <Button variant="secondary" onClick={() => void load()} loading={loading}>
              <RefreshCw size={15} /> Refresh
            </Button>
          }
        />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Select
            aria-label="Date range"
            value={range}
            onChange={(event) => setRange(event.target.value as RangeKey)}
            className="sm:w-52"
          >
            {Object.entries(ranges).map(([key, value]) => (
              <option key={key} value={key}>
                {value.label}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Monitor"
            value={monitorFilter}
            onChange={(event) => setMonitorFilter(event.target.value)}
            className="sm:w-64"
          >
            <option value="all">All monitors</option>
            {monitors.map((monitor) => (
              <option key={monitor.id} value={monitor.id}>
                {monitor.name}
              </option>
            ))}
          </Select>

          {!canWrite ? <Badge tone="muted">Read-only</Badge> : null}
        </div>

        {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

        {loading ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[0, 1, 2, 3].map((key) => (
                <Skeleton key={key} className="h-28" />
              ))}
            </div>
            <Skeleton className="h-72 w-full" />
          </div>
        ) : (totals?.total_monitors ?? 0) === 0 ? (
          <EmptyState
            icon={<BarChart3 size={20} />}
            title="No monitors to analyse"
            description="Create a monitor first; analytics are calculated from recorded checks."
          />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard
                label="Uptime"
                value={formatUptime(totals?.uptime_percentage)}
                hint={`${totals?.successful_checks ?? 0}/${totals?.total_checks ?? 0} checks`}
                tone="success"
              />
              <StatCard label="Avg response" value={formatMs(totals?.avg_response_ms)} />
              <StatCard
                label="Min / max"
                value={`${formatMs(totals?.min_response_ms)} / ${formatMs(totals?.max_response_ms)}`}
              />
              <StatCard
                label="Failure rate"
                value={
                  totals?.failure_rate === null || totals?.failure_rate === undefined
                    ? 'No data'
                    : `${totals.failure_rate.toFixed(2)}%`
                }
                hint={`${totals?.total_incidents ?? 0} incidents · ${totals?.active_incidents ?? 0} active`}
                tone="danger"
              />
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card title="Response time trend" description={`Average latency per ${analytics?.bucket ?? 'hour'}`}>
                {responseSeries.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted">No checks in this window.</p>
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={responseSeries}>
                      <CartesianGrid stroke="var(--edge)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" stroke="var(--ink-faint)" tickLine={false} minTickGap={24} />
                      <YAxis stroke="var(--ink-faint)" tickLine={false} width={48} unit="ms" />
                      <Tooltip contentStyle={tooltipStyle} />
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

              <Card title="Uptime per monitor" description="Healthiest to least healthy">
                {uptimeSeries.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted">No monitors in this window.</p>
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={uptimeSeries} layout="vertical" margin={{ left: 8, right: 24 }}>
                      <CartesianGrid stroke="var(--edge)" strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" domain={[0, 100]} unit="%" stroke="var(--ink-faint)" />
                      <YAxis type="category" dataKey="name" width={110} stroke="var(--ink-faint)" />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="uptime" name="Uptime %" fill="var(--chart-2)" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </Card>
            </div>

            <Card title="Per-monitor breakdown" description="Historical totals for the selected window">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th className="pb-2 font-medium">Monitor</th>
                      <th className="pb-2 font-medium">Status</th>
                      <th className="pb-2 font-medium">Uptime</th>
                      <th className="pb-2 font-medium">Avg</th>
                      <th className="pb-2 font-medium">Min</th>
                      <th className="pb-2 font-medium">Max</th>
                      <th className="pb-2 font-medium">Checks</th>
                      <th className="pb-2 font-medium">Interval</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(analytics?.monitors ?? []).map((monitor) => (
                      <tr key={monitor.id} className="border-t border-edge">
                        <td className="py-2 font-medium text-ink">{monitor.name}</td>
                        <td className="py-2">
                          <Badge
                            tone={
                              !monitor.is_active
                                ? 'warning'
                                : monitor.last_status
                                  ? statusTone(monitor.last_status)
                                  : 'muted'
                            }
                          >
                            {!monitor.is_active ? 'paused' : monitor.last_status ?? 'unknown'}
                          </Badge>
                        </td>
                        <td className={cx('py-2', monitor.uptime_percentage === null ? 'text-muted' : 'text-ink')}>
                          {formatUptime(monitor.uptime_percentage)}
                        </td>
                        <td className="py-2 text-ink">{formatMs(monitor.avg_response_ms)}</td>
                        <td className="py-2 text-muted">{formatMs(monitor.min_response_ms)}</td>
                        <td className="py-2 text-muted">{formatMs(monitor.max_response_ms)}</td>
                        <td className="py-2 text-muted">{monitor.checks}</td>
                        <td className="py-2 text-muted">{monitor.check_interval}s</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <p className="text-xs text-muted">
              Incident frequency: {totals?.total_incidents ?? 0} opened in this window
              {totals?.avg_resolution_seconds
                ? `, average time to recovery ${formatDuration(totals.avg_resolution_seconds)}.`
                : '.'}{' '}
              History retention is 30 days (configurable with the worker's prune job).
            </p>
          </>
        )}
      </div>
    </DashboardLayout>
  )
}
