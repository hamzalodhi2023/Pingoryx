import { useEffect, useState } from 'react'
import { useUser } from '@clerk/clerk-react'
import DashboardLayout from '../components/layout/DashboardLayout'
import { supabase } from '../lib/supabase'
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

  useEffect(() => {
    // Fetch dashboard stats from Supabase
    // Note: Without a Supabase project connected, this will show empty state
    const fetchStats = async () => {
      try {
        // These queries will respect RLS policies
        const { count: totalMonitors } = await supabase
          .from('api_monitors')
          .select('*', { count: 'exact', head: true })

        const { count: healthyMonitors } = await supabase
          .from('api_monitors')
          .select('*', { count: 'exact', head: true })
          .eq('is_active', true)

        const { count: activeIncidents } = await supabase
          .from('incidents')
          .select('*', { count: 'exact', head: true })
          .in('status', ['open', 'acknowledged'])

        setStats({
          totalMonitors: totalMonitors || 0,
          healthyMonitors: healthyMonitors || 0,
          downMonitors: 0,
          activeIncidents: activeIncidents || 0,
        })
      } catch (error) {
        console.error('Error fetching dashboard stats:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchStats()
  }, [])

  const statCards = [
    { label: 'Total Monitors', value: stats.totalMonitors, icon: Monitor, color: 'text-accent' },
    { label: 'Healthy', value: stats.healthyMonitors, icon: CheckCircle, color: 'text-success' },
    { label: 'Down', value: stats.downMonitors, icon: XCircle, color: 'text-danger' },
    { label: 'Active Incidents', value: stats.activeIncidents, icon: AlertTriangle, color: 'text-warning' },
  ]

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-primary mb-1">
            Welcome back, {user?.firstName || 'User'}
          </h2>
          <p className="text-gray-600">Here's an overview of your API monitoring.</p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-white p-6 rounded-xl border border-border animate-pulse">
                <div className="h-4 bg-gray-200 rounded w-24 mb-4" />
                <div className="h-8 bg-gray-200 rounded w-16" />
              </div>
            ))}
          </div>
        ) : (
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
        )}

        {/* Empty state for monitoring activity */}
        <div className="bg-white rounded-xl border border-border p-8 text-center">
          <Monitor size={48} className="text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-primary mb-2">No monitoring data yet</h3>
          <p className="text-gray-600 mb-4">
            Add monitors to start tracking your API health and uptime.
          </p>
          <a
            href="/monitors"
            className="inline-block bg-accent text-white px-6 py-2 rounded-lg font-medium hover:bg-blue-600 transition-colors"
          >
            Add Your First Monitor
          </a>
        </div>
      </div>
    </DashboardLayout>
  )
}