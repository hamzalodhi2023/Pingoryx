import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react'
import { Badge, Button, Card, EmptyState, ErrorBanner, Spinner, cx } from '../components/ui'
import ThemeToggle from '../components/layout/ThemeToggle'
import { getAnonClient, isSupabaseConfigured } from '../lib/supabase'
import { fetchPublicStatusPage } from '../lib/api'
import { useNoIndex } from '../lib/seo'
import { formatDateTime, formatUptime, relativeTime, statusTone } from '../lib/format'
import type { PublicStatusPage as StatusPageData } from '../lib/types'

const statusLabel: Record<string, string> = {
  up: 'Operational',
  down: 'Service disruption',
  paused: 'Maintenance',
  unknown: 'Awaiting first check',
}

export default function PublicStatusPage() {
  const { slug } = useParams<{ slug: string }>()
  const [page, setPage] = useState<StatusPageData | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A status page is public but must not appear in search results: it shows a
  // customer's service names. noindex (not a robots.txt block) so the crawler
  // can read this directive.
  useNoIndex(page?.name ? `${page.name} status | Pingoryx` : 'Status | Pingoryx')

  const load = useCallback(async () => {
    if (!slug) return
    const client = getAnonClient()
    if (!client) {
      setError('This status page is unavailable because Supabase is not configured.')
      setLoading(false)
      return
    }
    try {
      const data = await fetchPublicStatusPage(client, slug)
      if (!data) setNotFound(true)
      else setPage(data)
      setError(null)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load this status page.')
    } finally {
      setLoading(false)
    }
  }, [slug])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const timer = window.setInterval(() => void load(), 60_000)
    return () => window.clearInterval(timer)
  }, [load])

  const allUp = page?.services.every((service) => service.status === 'up' || service.status === 'paused')
  const anyDown = page?.services.some((service) => service.status === 'down')

  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-edge bg-panel">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent/10 text-accent">P</span>
            {page?.name ?? 'Status'}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => void load()}>
              <RefreshCw size={14} /> Refresh
            </Button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        {loading ? <Spinner label="Loading status" /> : null}

        {!isSupabaseConfigured() ? (
          <ErrorBanner title="Not configured" message="Supabase environment variables are missing." />
        ) : null}

        {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

        {notFound ? (
          <EmptyState
            title="Status page not found"
            description="This page is private, was removed, or the link is incorrect."
          />
        ) : null}

        {page ? (
          <>
            <section>
              <h1 className="text-2xl font-semibold tracking-tight text-ink">{page.name}</h1>
              {page.description ? <p className="mt-1 text-sm text-muted">{page.description}</p> : null}

              <div
                className={cx(
                  'mt-4 flex items-center gap-2 rounded-xl border p-4 text-sm',
                  anyDown
                    ? 'border-danger/30 bg-danger/5 text-danger'
                    : allUp
                      ? 'border-success/30 bg-success/5 text-success'
                      : 'border-warning/30 bg-warning/5 text-warning',
                )}
              >
                {anyDown ? <XCircle size={18} /> : <CheckCircle2 size={18} />}
                <span className="font-medium">
                  {anyDown
                    ? 'Some services are experiencing problems'
                    : allUp
                      ? 'All systems operational'
                      : 'Status information is incomplete'}
                </span>
              </div>
            </section>

            <Card title="Services" description="Current status per service">
              {page.services.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">No services are published yet.</p>
              ) : (
                <ul className="divide-y divide-edge">
                  {page.services.map((service) => (
                    <li key={service.name} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">{service.name}</p>
                        <p className="text-xs text-muted">
                          {service.host}
                          {service.last_checked_at ? ` · checked ${relativeTime(service.last_checked_at)}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-muted">
                          {service.uptime_24h === null
                            ? 'No data'
                            : `${formatUptime(service.uptime_24h)} · 24h`}
                        </span>
                        <Badge tone={statusTone(service.status)}>
                          {statusLabel[service.status] ?? service.status}
                        </Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Incident history" description="Last 30 days">
              {page.incidents.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">No incidents in the last 30 days.</p>
              ) : (
                <ul className="divide-y divide-edge">
                  {page.incidents.map((incident, index) => (
                    <li key={`${incident.detected_at}-${index}`} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium text-ink">{incident.title}</p>
                        <Badge tone={incident.status === 'resolved' || incident.status === 'closed' ? 'success' : 'danger'}>
                          {incident.status}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {formatDateTime(incident.detected_at)}
                        {incident.resolved_at ? ` · resolved ${formatDateTime(incident.resolved_at)}` : ' · ongoing'}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <p className="text-center text-xs text-faint">
              Updated {relativeTime(page.updated_at)} · refreshes automatically every 60 seconds
            </p>
          </>
        ) : null}
      </main>
    </div>
  )
}
