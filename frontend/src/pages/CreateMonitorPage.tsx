import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import DashboardLayout from '../components/layout/DashboardLayout'
import MonitorForm from '../components/MonitorForm'
import { Card, PageHeader } from '../components/ui'
import { useApp } from '../context/AppContext'
import { createMonitor, setMonitorSecrets, type MonitorInput, type MonitorSecretsInput } from '../lib/api'

export default function CreateMonitorPage() {
  const { client, workspace, canWrite } = useApp()
  const navigate = useNavigate()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (input: MonitorInput, secrets: MonitorSecretsInput | null) => {
    if (!client || !workspace) return
    setSubmitting(true)
    setError(null)
    try {
      const monitor = await createMonitor(client, workspace.id, input)
      if (secrets) {
        await setMonitorSecrets(client, monitor.id, secrets)
      }
      navigate(`/monitors/${monitor.id}`, { replace: true })
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not create the monitor.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="New monitor"
          description="Pingoryx checks this endpoint on a schedule, records latency and opens incidents when it fails."
        />

        {!canWrite ? (
          <p className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm text-warning">
            Viewers cannot create monitors. Ask a workspace admin to change your role.
          </p>
        ) : null}

        <Card>
          <MonitorForm
            submitting={submitting}
            error={error}
            submitLabel="Create monitor"
            onSubmit={handleSubmit}
            onCancel={() => navigate('/monitors')}
          />
        </Card>
      </div>
    </DashboardLayout>
  )
}
