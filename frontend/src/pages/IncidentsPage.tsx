import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react'
import DashboardLayout from '../components/layout/DashboardLayout'
import { Badge, Button, EmptyState, ErrorBanner, PageHeader, Skeleton, cx } from '../components/ui'
import { useApp } from '../context/AppContext'
import { useLiveData } from '../context/LiveDataContext'
import { useLiveSync } from '../hooks/useLiveSync'
import { acknowledgeIncident, fetchIncidents } from '../lib/api'
import { formatDateTime, formatDuration, relativeTime, statusTone } from '../lib/format'
import type { Incident } from '../lib/types'

type Filter = 'active' | 'resolved' | 'all'

export default function IncidentsPage() {
  const { client, workspace, canWrite } = useApp()
  const { monitors } = useLiveData()
  const [searchParams, setSearchParams] = useSearchParams()
  const focusIncidentId = searchParams.get('incident')
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [filter, setFilter] = useState<Filter>('active')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  // An alert email links straight to the related incident. While that parameter is
  // present show the full list; choosing a filter clears it so the user stays in control.
  const effectiveFilter: Filter = focusIncidentId ? 'all' : filter

  const load = useCallback(async (silent = false) => {
    if (!client || !workspace) return
    if (!silent) {
      setLoading(true)
      setError(null)
    }
    try {
      setIncidents(await fetchIncidents(client, workspace.id))
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load incidents.')
    } finally {
      setLoading(false)
    }
  }, [client, workspace])

  useEffect(() => {
    void load()
  }, [load])

  const selectFilter = (value: Filter) => {
    setFilter(value)
    if (focusIncidentId) {
      const next = new URLSearchParams(searchParams)
      next.delete('incident')
      setSearchParams(next, { replace: true })
    }
  }

  const focusCard = useCallback((node: HTMLLIElement | null) => {
    if (node) node.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])

  useLiveSync(() => void load(true))

  const monitorName = (id: string) => monitors.find((monitor) => monitor.id === id)?.name ?? 'Monitor'

  const visible = useMemo(() => {
    if (effectiveFilter === 'active') {
      return incidents.filter((incident) => incident.status === 'open' || incident.status === 'acknowledged')
    }
    if (effectiveFilter === 'resolved') {
      return incidents.filter((incident) => incident.status === 'resolved' || incident.status === 'closed')
    }
    return incidents
  }, [incidents, effectiveFilter])

  const acknowledge = async (incident: Incident) => {
    if (!client) return
    setBusyId(incident.id)
    try {
      const updated = await acknowledgeIncident(client, incident.id)
      setIncidents((previous) => previous.map((item) => (item.id === updated.id ? updated : item)))
    } catch (acknowledgeError) {
      setError(
        acknowledgeError instanceof Error ? acknowledgeError.message : 'Could not acknowledge the incident.',
      )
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
          description={`${activeCount} active · opened and resolved automatically by the monitoring worker`}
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
              onClick={() => selectFilter(value)}
              aria-pressed={effectiveFilter === value}
              className={cx(
                'flex-1 rounded-md px-3 py-1.5 text-sm font-medium capitalize transition-colors sm:flex-none',
                effectiveFilter === value ? 'bg-accent text-on-accent' : 'text-muted hover:bg-canvas hover:text-ink',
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
            title={effectiveFilter === 'resolved' ? 'No resolved incidents' : 'No incidents'}
            description="Pingoryx opens an incident after two consecutive failed checks and resolves it after two consecutive successes."
          />
        ) : (
          <ul className="space-y-3">
            {visible.map((incident) => (
              <li
                key={incident.id}
                ref={incident.id === focusIncidentId ? focusCard : undefined}
                id={incident.id === focusIncidentId ? 'incident-focus' : undefined}
                className={cx(
                  'rounded-xl border border-edge bg-panel p-4 shadow-sm sm:p-5',
                  incident.id === focusIncidentId ? 'ring-2 ring-accent' : '',
                )}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <AlertTriangle
                        size={16}
                        className={
                          incident.status === 'resolved' ? 'text-success' : 'text-danger'
                        }
                      />
                      <h2 className="min-w-0 break-words text-sm font-semibold text-ink">{incident.title}</h2>
                      <Badge tone={incident.status === 'resolved' ? 'success' : statusTone(incident.severity === 'critical' ? 'down' : 'paused')}>
                        {incident.severity}
                      </Badge>
                      <Badge tone={incident.status === 'resolved' ? 'success' : 'danger'}>
                        {incident.status}
                      </Badge>
                    </div>

                    <p className="mt-1 text-sm text-muted">
                      <Link to={`/monitors/${incident.monitor_id}`} className="break-words font-medium text-accent hover:underline">
                        {monitorName(incident.monitor_id)}
                      </Link>{' '}
                      · detected {relativeTime(incident.detected_at)} · duration {duration(incident)}
                    </p>

                    {incident.description ? (
                      <p className="mt-2 whitespace-pre-line break-words text-sm text-muted">{incident.description}</p>
                    ) : null}

                    <p className="mt-2 text-xs text-faint">
                      Opened {formatDateTime(incident.detected_at)}
                      {incident.resolved_at ? ` · resolved ${formatDateTime(incident.resolved_at)}` : ''}
                    </p>
                  </div>

                  {canWrite && incident.status === 'open' ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void acknowledge(incident)}
                      loading={busyId === incident.id}
                    >
                      Acknowledge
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
