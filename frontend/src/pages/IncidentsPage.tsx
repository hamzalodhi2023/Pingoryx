import { useState, useEffect } from 'react'
import { AlertTriangle } from 'lucide-react'
import DashboardLayout from '../components/layout/DashboardLayout'
import { safeSupabaseQuery, isSupabaseConfigured } from '../lib/supabase'

export default function IncidentsPage() {
  const [activeIncidents, setActiveIncidents] = useState<{ id: string; title: string; severity: string; status: string; detected_at: string }[]>([])
  const [resolvedIncidents, setResolvedIncidents] = useState<{ id: string; title: string; severity: string; resolved_at: string | null }[]>([])
  const [showSetupScreen, setShowSetupScreen] = useState(true)

  useEffect(() => {
    // Check if Supabase is configured
    if (!isSupabaseConfigured()) {
      setShowSetupScreen(true)
      return
    }

    const fetchIncidents = async () => {
      try {
        // Fetch active incidents
        const [activeResult, resolvedResult] = await Promise.all([
          safeSupabaseQuery<( { id: string; title: string; severity: string; status: string; detected_at: string }[] )>(client =>
            client.from('incidents')
              .select('id, title, severity, status, detected_at')
              .in('status', ['open', 'acknowledged'])
          ),
          safeSupabaseQuery<( { id: string; title: string; severity: string; status: string; resolved_at: string | null }[] )>(client =>
            client.from('incidents')
              .select('id, title, severity, status, resolved_at')
              .eq('status', 'resolved')
          ),
        ])

        setActiveIncidents(activeResult.data ?? [])
        setResolvedIncidents(resolvedResult.data ?? [])
      } catch (error) {
        console.error('Error fetching incidents:', error)
      } finally {
      }
    }

    fetchIncidents()
  }, [isSupabaseConfigured])

  // If Supabase is not configured, show setup screen
  if (showSetupScreen) {
    return (
      <DashboardLayout>
        <div className="min-h-screen bg-surface flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-xl border border-border p-8 shadow-lg text-center">
            <div className="w-16 h-16 bg-accent text-white rounded-full flex items-center justify-center text-xl font-bold mx-auto mb-4">
              ⚙️
            </div>
            <h2 className="text-2xl font-bold text-primary mb-4">Supabase Not Configured</h2>
            <p className="text-gray-600 mb-6">
              Connect your Supabase project to track API incidents.
            </p>
            <p className="text-gray-500 text-sm mb-8">
              Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY environment variables
              to get started.
            </p>
            <button
              onClick={() => location.reload()}
              className="w-full bg-accent text-white px-6 py-2 rounded-lg font-medium hover:bg-blue-600 transition-colors"
            >
              I'll add these later
            </button>
          </div>
        </div>
      </DashboardLayout>
    )
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-2xl font-bold text-primary">Incidents</h2>
            <p className="text-gray-600">Track and manage API incidents</p>
          </div>
        </div>

        {/* Active Incidents */}
        <div>
          <h3 className="text-lg font-medium text-primary mb-4">Active Incidents</h3>

          {activeIncidents.length === 0 ? (
            <div className="bg-white rounded-xl border border-border p-12 text-center">
              <AlertTriangle size={48} className="text-gray-300 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-primary mb-2">No active incidents</h3>
              <p className="text-gray-600">
                Incidents will appear here when the monitoring worker detects API failures.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {activeIncidents.map((incident) => (
                <div
                  key={incident.id}
                  className="bg-white p-6 rounded-xl border border-border shadow-sm"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <AlertTriangle
                      size={20}
                      className={`w-5 h-5 text-${incident.severity === 'critical' ? 'danger' : incident.severity === 'high' ? 'text-red-600' : incident.severity === 'medium' ? 'text-amber-600' : 'text-green-600'}`}
                    />
                    <div>
                      <h4 className="font-medium text-primary">{incident.title}</h4>
                      <p className="text-sm text-gray-500">{incident.detected_at}</p>
                    </div>
                  </div>
                  <p className="text-sm text-gray-500">{incident.severity} severity</p>
                </div>
              ))}
            </div>
          )}

          {/* Resolved Incidents Section */}
        </div>

        <div className="mt-8">
          <h3 className="text-lg font-medium text-primary mb-4">Resolved Incidents</h3>

          {resolvedIncidents.length === 0 ? (
            <div className="bg-white rounded-xl border border-border p-6">
              <p className="text-gray-600 text-sm">
                No resolved incidents data available yet.
              </p>
              <p className="text-sm text-gray-500 mt-2">
                Incidents are automatically persisted to Supabase when the monitoring
                worker is implemented.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {resolvedIncidents.map((incident) => (
                <div
                  key={incident.id}
                  className="bg-white rounded-xl border border-border p-6"
                >
                  <h4 className="font-medium text-primary">{incident.title}</h4>
                  <p className="text-sm text-gray-500">{incident.resolved_at ? `Resolved: ${incident.resolved_at}` : 'No resolution time'}</p>
                  <p className="text-xs text-gray-500">{incident.severity} severity</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  )
}