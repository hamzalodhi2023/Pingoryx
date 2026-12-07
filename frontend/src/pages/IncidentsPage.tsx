import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react'
import DashboardLayout from '../components/layout/DashboardLayout'
import { Badge, Button, EmptyState, ErrorBanner, PageHeader, Skeleton, cx } from '../components/ui'
import { useApp } from '../context/AppContext'
import { fetchIncidents, fetchMonitors, resolveIncident } from '../lib/api'
import { formatDateTime, formatDuration, relativeTime, statusTone } from '../lib/format'
import type { Incident, Monitor } from '../lib/types'

type Filter = 'active' | 'resolved' | 'all'

export default function IncidentsPage() {
  const { client, workspace, canWrite } = useApp()
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [monitors, setMonitors] = useState<Monitor[]>([])
  const [filter, setFilter] = useState<Filter>('active')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!client || !workspace) return
    setLoading(true)
    setError(null)
    try {
      const [nextIncidents, nextMonitors] = await Promise.all([
        fetchIncidents(client, workspace.id),
        fetchMonitors(client, workspace.id),
      ])
      setIncidents(nextIncidents)
      setMonitors(nextMonitors)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load incidents.')
    } finally {
      setLoading(false)
    }
  }, [client, workspace])

  useEffect(() => {
    void load()
  }, [load])

  const monitorName = (id: string) => monitors.find((monitor) => monitor.id === id)?.name ?? 'Monitor'

  const visible = useMemo(() => {
    if (filter === 'active') {
      return incidents.filter((incident) => incident.status === 'open' || incident.status === 'acknowledged')
    }
    if (filter === 'resolved') {
      return incidents.filter((incident) => incident.status === 'resolved' || incident.status === 'closed')
    }
    return incidents
  }, [incidents, filter])

  const resolve = async (incident: Incident) => {
    if (!client) return
    setBusyId(incident.id)
    try {
      const updated = await resolveIncident(client, incident.id)
      setIncidents((previous) => previous.map((item) => (item.id === updated.id ? updated : item)))
    } catch (resolveError) {
      setError(resolveError instanceof Error ? resolveError.message : 'Could not resolve the incident.')
    } finally {
      setBusyId(null)
    }
  }

  const duration = (incident: Incident) => {
    const end = incident.resolved_at ? new Date(incident.resolved_at).getTime() : Date.now()
    const start = new Date(incident.detected_at).getTime()
    if (Number.isNaN(start) || Number.isNaN(end)) return '—'
    return formatDuration(Math.max(0, Math.round((end - start) / 1000)))
  }

  const activeCount = incidents.filter(
    (incident) => incident.status === 'open' || incident.status === 'acknowledged',
  ).length

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Incidents"
          description={`${activeCount} active · opened automatically after consecutive failed checks`}
          actions={
            <Button variant="secondary" onClick={() => void load()} loading={loading}>
              <RefreshCw size={15} /> Refresh
            </Button>
          }
        />

        {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

        <div className="flex gap-1 rounded-lg border border-edge bg-panel p-1 sm:w-fit">
          {(['active', 'resolved', 'all'] as Filter[]).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              className={cx(
                'flex-1 rounded-md px-3 py-1.5 text-sm font-medium capitalize transition-colors sm:flex-none',
                filter === value ? 'bg-accent text-on-accent' : 'text-muted hover:bg-canvas hover:text-ink',
              )}
            >
              {value}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} className="h-24 w-full" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 size={20} />}
            title={filter === 'resolved' ? 'No resolved incidents' : 'No incidents'}
            description="Pingoryx opens an incident after two consecutive failed checks and resolves it after two consecutive successes."
          />
        ) : (
          <ul className="space-y-3">
            {visible.map((incident) => (
              <li key={incident.id} className="rounded-xl border border-edge bg-panel p-4 shadow-sm sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <AlertTriangle
                        size={16}
                        className={
                          incident.status === 'resolved' ? 'text-success' : 'text-danger'
                        }
                      />
                      <h2 className="text-sm font-semibold text-ink">{incident.title}</h2>
                      <Badge tone={incident.status === 'resolved' ? 'success' : statusTone(incident.severity === 'critical' ? 'down' : 'paused')}>
                        {incident.severity}
                      </Badge>
                      <Badge tone={incident.status === 'resolved' ? 'success' : 'danger'}>
                        {incident.status}
                      </Badge>
                    </div>

                    <p className="mt-1 text-sm text-muted">
                      <Link to={`/monitors/${incident.monitor_id}`} className="font-medium text-accent hover:underline">
                        {monitorName(incident.monitor_id)}
                      </Link>{' '}
                      · detected {relativeTime(incident.detected_at)} · duration {duration(incident)}
                    </p>

                    {incident.description ? (
                      <p className="mt-2 whitespace-pre-line text-sm text-muted">{incident.description}</p>
                    ) : null}

                    <p className="mt-2 text-xs text-faint">
                      Opened {formatDateTime(incident.detected_at)}
                      {incident.resolved_at ? ` · resolved ${formatDateTime(incident.resolved_at)}` : ''}
                    </p>
                  </div>

                  {canWrite && incident.status !== 'resolved' ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void resolve(incident)}
                      loading={busyId === incident.id}
                    >
                      Resolve
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </DashboardLayout>
  )
}
