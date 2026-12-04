import { useEffect, useState } from 'react'
import { useUser } from '@clerk/clerk-react'
import { isSupabaseConfigured, envStatus, safeSupabaseQuery } from '../lib/supabase'
import DashboardLayout from '../components/layout/DashboardLayout'
import { Monitor, CheckCircle, XCircle, AlertTriangle } from 'lucide-react'

interface DashboardStats {
  totalMonitors: number
  healthyMonitors: number
  downMonitors: number
  activeIncidents: number
}

export default function Dashboard() {
  const { user } = useUser()
  const [stats, setStats] = useState<DashboardStats>({
    totalMonitors: 0,
    healthyMonitors: 0,
    downMonitors: 0,
    activeIncidents: 0,
  })
  const [loading, setLoading] = useState(true)
  const [showSetupScreen, setShowSetupScreen] = useState(true)

  useEffect(() => {
    // Check if Supabase is configured
    if (!isSupabaseConfigured()) {
      setShowSetupScreen(true)
      setLoading(false)
      return
    }

    // Fetch dashboard stats from Supabase
    const fetchStats = async () => {
      try {
        // Use safe query function that handles missing credentials gracefully
        const [totalResult, healthyResult, activeResult] = await Promise.all([
          safeSupabaseQuery<( { count: number } )>(client =>
            client.from('api_monitors').select('*', { count: 'exact', head: true })
          ),
          safeSupabaseQuery<( { count: number } )>(client =>
            client.from('api_monitors').select('*', { count: 'exact', head: true }).eq('is_active', true)
          ),
          safeSupabaseQuery<( { count: number } )>(client =>
            client.from('incidents').select('*', { count: 'exact', head: true }).in('status', ['open', 'acknowledged'])
          ),
        ])

        setStats({
          totalMonitors: totalResult.data?.count ?? 0,
          healthyMonitors: healthyResult.data?.count ?? 0,
          downMonitors: 0, // Will be calculated from total - healthy
          activeIncidents: activeResult.data?.count ?? 0,
        })
        setShowSetupScreen(false)
      } catch (error) {
        console.error('Error fetching dashboard stats:', error)
        setShowSetupScreen(true)
      } finally {
        setLoading(false)
      }
    }

    fetchStats()
  }, [isSupabaseConfigured])

  // If Supabase is not configured, show setup screen
  if (showSetupScreen && loading) {
    return (
      <DashboardLayout>
        <div className="min-h-screen bg-surface flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-xl border border-border p-8 shadow-lg text-center">
            <div className="w-16 h-16 bg-accent text-white rounded-full flex items-center justify-center text-xl font-bold mx-auto mb-4">
              ⚙️
            </div>
            <h2 className="text-2xl font-bold text-primary mb-4">Supabase Not Configured</h2>
            <p className="text-gray-600 mb-6">
              Connect your Supabase project to enable API monitoring.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Supabase URL
                </label>
                <div className="relative">
                  <input
                    type="text"
                    id="supabaseUrl"
                    value={envStatus.supabaseUrl ? 'Set' : ''}
                    readOnly
                    className="w-full px-4 py-2 border border-border rounded-lg focus:ring-2 focus:ring-accent focus:border-transparent outline-none bg-gray-50 cursor-not-allowed"
                    placeholder="https://your-project.supabase.co"
                  />
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                    <svg
                      className="w-4 h-4"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path
                        d="M21 16.1L12 7 3 2.1 2 10.1 12 21 22 11.1 12 21 21 16.1zM12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zM11 8h2v2h-2V8zm3 7h2v4h-2v-4zm-7-4h2v2h-2V8zm3 7h2v2h-2v-2zm2-7v2h2v-2h-2z"
                      />
                    </svg>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Supabase Anonymous Key
                </label>
                <div className="relative">
                  <input
                    type="password"
                    id="supabaseKey"
                    value={envStatus.supabaseAnonKey ? 'Set' : ''}
                    readOnly
                    className="w-full px-4 py-2 border border-border rounded-lg focus:ring-2 focus:ring-accent focus:border-transparent outline-none bg-gray-50 cursor-not-allowed"
                    placeholder="sk-...."
                  />
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                    <svg
                      className="w-4 h-4"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path
                        d="M14 2H6a2 2 0 0 0-2 2v2h4V4zm7 6H9a2 2 0 0 1-2-2V6h2v2zm4 0h-2V4h2v2zm0 8h-2v2h2v-2zm-9 4c1.1 0 2-.9 2-2h-2V18c0-1.1.9-2 2-2zm0 4c1.1 0 2-.9 2-2h-2v2c0 1.1-.9 2-2 2zm0-8c1.1 0 2-.9 2-2h-2V5c0-1.1.9-2 2-2zm0 12c1.1 0 2-.9 2-2h-2v2c0 1.1-.9 2-2 2zm-4-4h2v-2H6v2zM5 7h2V5H5v2zm4 4H3v-2h2v2zM5 3h2V1H5v2zm4 12h2v-2H5v2zm0-10H3v-2h2v2z"
                      />
                    </svg>
                  </div>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  Get these from: Supabase Dashboard → Settings → API
                </p>
              </div>

              <button
                onClick={() => location.reload()}
                className="w-full bg-accent text-white px-6 py-2 rounded-lg font-medium hover:bg-blue-600 transition-colors margin-top-4"
              >
                I'll add these later
              </button>
            </div>
          </div>
        </div>
      </DashboardLayout>
    )
  }

  // ... rest of the Dashboard component continues below
  const statCards = [
    { label: 'Total Monitors', value: stats.totalMonitors, icon: Monitor, color: 'text-accent' },
    { label: 'Healthy', value: stats.healthyMonitors, icon: CheckCircle, color: 'text-success' },
    { label: 'Down', value: stats.downMonitors, icon: XCircle, color: 'text-danger' },
    { label: 'Active Incidents', value: stats.activeIncidents, icon: AlertTriangle, color: 'text-warning' },
  ]

  return (
    <DashboardLayout>
      {showSetupScreen ? (
        <div className="min-h-screen bg-surface flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-xl border border-border p-8 shadow-lg text-center">
            <div className="w-16 h-16 bg-accent text-white rounded-full flex items-center justify-center text-xl font-bold mx-auto mb-4">
              ⚙️
            </div>
            <h2 className="text-2xl font-bold text-primary mb-4">Supabase Not Configured</h2>
            <p className="text-gray-600 mb-6">
              Connect your Supabase project to enable API monitoring.
            </p>
            <p className="text-gray-500 text-sm mb-8">
              Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY environment variables
              to get started.
            </p>
          </div>
        </div>
      ) : (
        <div>
          <h2 className="text-2xl font-bold text-primary mb-1">
            Welcome back, {user?.firstName || 'User'}
          </h2>
          <p className="text-gray-600">
            Here's an overview of your API monitoring.
          </p>
        </div>
      )}

      {!showSetupScreen && !loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((card) => (
            <div key={card.label} className="bg-white p-6 rounded-xl border border-border shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm font-medium text-gray-600">{card.label}</span>
                <card.icon size={20} className={card.color} />
              </div>
              <div className="text-3xl font-bold text-primary">{card.value}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white p-6 rounded-xl border border-border animate-pulse">
              <div className="h-4 bg-gray-200 rounded w-24 mb-4" />
              <div className="h-8 bg-gray-200 rounded w-16" />
            </div>
          ))}
        </div>
      )}
    </DashboardLayout>
  )
}