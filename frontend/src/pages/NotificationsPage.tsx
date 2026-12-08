import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@clerk/react'
import { Bell, Save } from 'lucide-react'
import DashboardLayout from '../components/layout/DashboardLayout'
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Field,
  Input,
  PageHeader,
  Skeleton,
  Toggle,
} from '../components/ui'
import { useApp } from '../context/AppContext'
import { useLiveSync } from '../hooks/useLiveSync'
import { fetchAlertHistory, fetchNotificationPrefs, saveNotificationPrefs } from '../lib/api'
import { formatDateTime } from '../lib/format'
import type { AlertHistoryItem, NotificationPrefs } from '../lib/types'

export default function NotificationsPage() {
  const { client, workspace, canWrite } = useApp()
  const { userId } = useAuth()

  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null)
  const [history, setHistory] = useState<AlertHistoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const load = useCallback(async (silent = false) => {
    if (!client || !workspace || !userId) return
    if (!silent) {
      setLoading(true)
      setError(null)
    }
    try {
      const [nextPrefs, nextHistory] = await Promise.all([
        fetchNotificationPrefs(client, userId),
        fetchAlertHistory(client, workspace.id),
      ])
      setPrefs(nextPrefs)
      setHistory(nextHistory)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load notification settings.')
    } finally {
      setLoading(false)
    }
  }, [client, workspace, userId])

  useEffect(() => {
    void load()
  }, [load])

  // Alert history is written by the worker, so it refreshes with everything else.
  // Unsaved form edits are preserved because only `history` is replaced.
  useLiveSync(async () => {
    if (!client || !workspace) return
    try {
      setHistory(await fetchAlertHistory(client, workspace.id))
    } catch {
      // A background refresh must never clear the form or replace a visible error.
    }
  })

  const save = async () => {
    if (!client || !prefs || !userId) return
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      const updated = await saveNotificationPrefs(client, userId, {
        email_notifications: prefs.email_notifications,
        notify_on_down: prefs.notify_on_down,
        notify_on_recovery: prefs.notify_on_recovery,
        notify_on_incident_update: prefs.notify_on_incident_update,
        alert_email: prefs.alert_email?.trim() || null,
        webhook_notifications: prefs.webhook_notifications,
        webhook_url: prefs.webhook_url?.trim() || null,
      })
      setPrefs(updated)
      setSaved(true)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save your preferences.')
    } finally {
      setSaving(false)
    }
  }

  const update = <K extends keyof NotificationPrefs>(key: K, value: NotificationPrefs[K]) => {
    setPrefs((previous) => (previous ? { ...previous, [key]: value } : previous))
    setSaved(false)
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Notifications"
          description="Choose what Pingoryx sends when a monitor goes down or recovers."
        />

        {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

        {loading || !prefs ? (
          <Skeleton className="h-72 w-full" />
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Alert preferences" description="Delivered by the monitoring worker">
              <div className="space-y-5">
                <Toggle
                  checked={prefs.email_notifications}
                  onChange={(checked) => update('email_notifications', checked)}
                  label="Email notifications"
                  description="Requires the worker's email provider to be configured (see below)."
                />

                <div className="space-y-3 rounded-lg border border-edge bg-canvas p-3">
                  <Toggle
                    checked={prefs.notify_on_down}
                    onChange={(checked) => update('notify_on_down', checked)}
                    label="Monitor down"
                    description="Sent when an incident is opened."
                    disabled={!prefs.email_notifications && !prefs.webhook_notifications}
                  />
                  <Toggle
                    checked={prefs.notify_on_recovery}
                    onChange={(checked) => update('notify_on_recovery', checked)}
                    label="Monitor recovered"
                    description="Sent when the incident is resolved."
                    disabled={!prefs.email_notifications && !prefs.webhook_notifications}
                  />
                  <Toggle
                    checked={prefs.notify_on_incident_update}
                    onChange={(checked) => update('notify_on_incident_update', checked)}
                    label="Other incident updates"
                    description="Manual resolution and severity changes."
                    disabled={!prefs.email_notifications && !prefs.webhook_notifications}
                  />
                </div>

                <Field
                  label="Alert email"
                  htmlFor="alert-email"
                  hint="Defaults to your account email when connected."
                >
                  <Input
                    id="alert-email"
                    type="email"
                    value={prefs.alert_email ?? ''}
                    onChange={(event) => update('alert_email', event.target.value)}
                    placeholder="oncall@example.com"
                  />
                </Field>

                <div className="space-y-3 border-t border-edge pt-4">
                  <Toggle
                    checked={prefs.webhook_notifications}
                    onChange={(checked) => update('webhook_notifications', checked)}
                    label="Webhook notifications"
                    description="Free, no provider required. POSTs a JSON body to your URL."
                  />
                  {prefs.webhook_notifications ? (
                    <Field label="Webhook URL" htmlFor="webhook-url">
                      <Input
                        id="webhook-url"
                        type="url"
                        value={prefs.webhook_url ?? ''}
                        onChange={(event) => update('webhook_url', event.target.value)}
                        placeholder="https://hooks.example.com/pingoryx"
                      />
                    </Field>
                  ) : null}
                </div>

                {saved ? (
                  <p className="rounded-lg border border-success/30 bg-success/5 p-3 text-sm text-success">
                    Preferences saved.
                  </p>
                ) : null}

                <Button onClick={() => void save()} loading={saving} disabled={!canWrite}>
                  <Save size={15} /> Save preferences
                </Button>
                {!canWrite ? (
                  <p className="text-xs text-muted">Viewers cannot change notification settings.</p>
                ) : null}
              </div>
            </Card>

            <div className="space-y-6">
              <Card title="Delivery setup">
                <dl className="space-y-3 text-sm">
                  <div>
                    <dt className="font-medium text-ink">Webhooks</dt>
                    <dd className="text-muted">
                      Work immediately with no third-party account. Pingoryx validates the destination
                      against the SSRF guard before every delivery.
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-ink">Email</dt>
                    <dd className="text-muted">
                      Email delivery uses Resend's free tier (3,000 emails/month, 100/day, no card). Set{' '}
                      <code className="rounded bg-canvas px-1">RESEND_API_KEY</code> and{' '}
                      <code className="rounded bg-canvas px-1">ALERT_FROM_EMAIL</code> as Supabase
                      function secrets and redeploy the worker. Before a domain is verified, the
                      shared <code className="rounded bg-canvas px-1">onboarding@resend.dev</code>{' '}
                      sender only delivers to the address on the Resend account. Until then,
                      deliveries are recorded as “skipped” rather than pretending to send.
                    </dd>
                  </div>
                </dl>
              </Card>

              <Card title="Recent deliveries" description="Every attempt is logged here">
                {history.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted">
                    No alerts have been triggered yet. They appear after an incident opens or resolves.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[420px] text-sm">
                      <thead className="text-left text-xs uppercase tracking-wide text-muted">
                        <tr>
                          <th className="pb-2 font-medium">Time</th>
                          <th className="pb-2 font-medium">Event</th>
                          <th className="pb-2 font-medium">Channel</th>
                          <th className="pb-2 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {history.slice(0, 12).map((item) => (
                          <tr key={item.id} className="border-t border-edge">
                            <td className="py-2 text-muted">{formatDateTime(item.created_at)}</td>
                            <td className="py-2 text-ink">{item.event}</td>
                            <td className="py-2 text-muted">{item.channel}</td>
                            <td className="py-2">
                              <Badge
                                tone={
                                  item.status === 'sent'
                                    ? 'success'
                                    : item.status === 'skipped'
                                      ? 'warning'
                                      : 'danger'
                                }
                              >
                                {item.status}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {history.some((item) => item.status === 'skipped') ? (
                  <p className="mt-3 flex items-start gap-1.5 text-xs text-warning">
                    <Bell size={13} className="mt-0.5 shrink-0" />
                    Some deliveries were skipped because no channel could deliver them.
                  </p>
                ) : null}
              </Card>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}
