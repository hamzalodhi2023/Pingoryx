import { useEffect, useState } from 'react'

import DashboardLayout from '../components/layout/DashboardLayout'
import { isSupabaseConfigured, safeSupabaseQuery } from '../lib/supabase'
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { BarChart3, TrendingUp, Clock, Activity } from 'lucide-react'

export default function AnalyticsPage() {

  const [loading, setLoading] = useState(true)
  const [hasData, setHasData] = useState(false)
  const [showSetupScreen, setShowSetupScreen] = useState(true)

  useEffect(() => {
    // Check if Supabase is configured
    if (!isSupabaseConfigured()) {
      setShowSetupScreen(true)
      setLoading(false)
      return
    }

    const checkData = async () => {
      try {
        // Use safe query function
        const { data } = await safeSupabaseQuery<( { count: number } )>(client =>
          client.from('monitor_check_history')
            .select('*', { count: 'exact', head: true })
        )

        setHasData((data?.count || 0) > 0)
      } catch (error) {
        console.error('Error checking analytics data:', error)
      } finally {
        setLoading(false)
      }
    }

    checkData()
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
              Connect your Supabase project to enable analytics.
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

  // Sample data for demonstration (will be replaced with real data when monitoring is active)
  const sampleResponseTimeData = [
    { time: '00:00', responseTime: 120 },
    { time: '04:00', responseTime: 95 },
    { time: '08:00', responseTime: 180 },
    { time: '12:00', responseTime: 220 },
    { time: '16:00', responseTime: 150 },
    { time: '20:00', responseTime: 110 },
  ]

  const sampleUptimeData = [
    { date: 'Mon', uptime: 99.9 },
    { date: 'Tue', uptime: 100 },
    { date: 'Wed', uptime: 99.8 },
    { date: 'Thu', uptime: 99.9 },
    { date: 'Fri', uptime: 100 },
    { date: 'Sat', uptime: 99.7 },
    { date: 'Sun', uptime: 100 },
  ]

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-primary">Analytics</h2>
          <p className="text-gray-600">Monitor performance and uptime trends</p>
        </div>

        {loading ? (
          <div className="space-y-4">
            {[1, 2].map((i) => (
              <div key={i} className="bg-white p-6 rounded-xl border border-border animate-pulse">
                <div className="h-4 bg-gray-200 rounded w-32 mb-4" />
                <div className="h-64 bg-gray-200 rounded" />
              </div>
            ))}
          </div>
        ) : !hasData ? (
          <div className="bg-white rounded-xl border border-border p-12 text-center">
            <BarChart3 size={48} className="text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-primary mb-2">No analytics data yet</h3>
            <p className="text-gray-600 mb-4">
              Analytics will appear here once your monitors start collecting data.
            </p>
            <p className="text-sm text-gray-500">
              The monitoring worker is not yet implemented. Check back after Phase 3.
            </p>
          </div>
        ) : (
          <>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Response Time Chart */}
              <div className="bg-white p-6 rounded-xl border border-border shadow-sm">
                <h3 className="text-lg font-semibold text-primary mb-4">Response Time (ms)</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={sampleResponseTimeData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="time" />
                    <YAxis />
                    <Tooltip />
                    <Line type="monotone" dataKey="responseTime" stroke="#3b82f6" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* Uptime Chart */}
              <div className="bg-white p-6 rounded-xl border border-border shadow-sm">
                <h3 className="text-lg font-semibold text-primary mb-4">Uptime (%)</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={sampleUptimeData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    <YAxis domain={[99, 100]} />
                    <Tooltip />
                    <Bar dataKey="uptime" fill="#22c55e" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Stats Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Avg Response Time', value: '145ms', icon: Clock },
                { label: 'Uptime', value: '99.9%', icon: TrendingUp },
                { label: 'Total Checks', value: '1,234', icon: Activity },
                { label: 'Avg Latency', value: '120ms', icon: BarChart3 },
              ].map((stat) => (
                <div key={stat.label} className="bg-white p-6 rounded-xl border border-border shadow-sm">
                  <div className="flex items-center gap-3">
                    <stat.icon size={20} className="text-accent" />
                    <div>
                      <p className="text-sm text-gray-600">{stat.label}</p>
                      <p className="text-xl font-bold text-primary">{stat.value}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  )
}