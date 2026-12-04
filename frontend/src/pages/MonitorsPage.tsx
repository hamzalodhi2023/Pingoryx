import { useEffect, useState } from 'react'

import DashboardLayout from '../components/layout/DashboardLayout'
import { isSupabaseConfigured, safeSupabaseQuery } from '../lib/supabase'
import type { ApiMonitor } from '../lib/database-types'
import { insertApiMonitorSchema } from '../lib/schemas'
import { Monitor, Plus, Search, Edit, Trash2, Power, PowerOff } from 'lucide-react'

export default function MonitorsPage() {

  const [monitors, setMonitors] = useState<ApiMonitor[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [formData, setFormData] = useState({
    name: '',
    url: '',
    method: 'GET',
    check_interval: 60,
  })
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [showSetupScreen, setShowSetupScreen] = useState(true)

  useEffect(() => {
    // Check if Supabase is configured
    if (!isSupabaseConfigured()) {
      setShowSetupScreen(true)
      setLoading(false)
      return
    }

    fetchMonitors()
  }, [isSupabaseConfigured])

  const fetchMonitors = async () => {
    try {
      const { data, error } = await safeSupabaseQuery<ApiMonitor[]>(client =>
        client.from('api_monitors')
          .select('*')
          .order('created_at', { ascending: false })
      )

      if (error) throw error
      setMonitors(data || [])
    } catch (error) {
      console.error('Error fetching monitors:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleCreateMonitor = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError('')
    setSubmitting(true)

    try {
      // Validate with Zod
      const validated = insertApiMonitorSchema.safeParse({...formData, organization_id: '00000000-0000-0000-0000-000000000000'})

      if (!validated.success) {
        setFormError('Please check your input values')
        return
      }

      // TODO: In production, organization_id should be determined server-side
      // For now, show info about backend integration
      setFormError('Monitor creation requires backend integration. Please configure Supabase and Clerk first.')
    } catch (error) {
      setFormError('Failed to create monitor')
    } finally {
      setSubmitting(false)
    }
  }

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
              Connect your Supabase project to manage API monitors.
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
            <h2 className="text-2xl font-bold text-primary text-primary">Monitors</h2>
            <p className="text-gray-600">Manage your API monitors</p>
          </div>
          <button
            onClick={() => setShowCreateForm(!showCreateForm)}
            className="flex items-center gap-2 bg-accent text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-600 transition-colors"
          >
            <Plus size={20} /> Add Monitor
          </button>
        </div>

        {/* Create Form */}
        {showCreateForm && (
          <div className="bg-white rounded-xl border border-border p-6 shadow-sm">
            <h3 className="text-lg font-semibold text-primary mb-4">Create New Monitor</h3>
            <form onSubmit={handleCreateMonitor} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Monitor Name
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2 border border-border rounded-lg focus:ring-2 focus:ring-accent focus:border-transparent outline-none"
                  placeholder="My API"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  URL
                </label>
                <input
                  type="url"
                  value={formData.url}
                  onChange={(e) => setFormData({ ...formData, url: e.target.value })}
                  className="w-full px-4 py-2 border border-border rounded-lg focus:ring-2 focus:ring-accent focus:border-transparent outline-none"
                  placeholder="https://api.example.com/health"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Method
                  </label>
                  <select
                    value={formData.method}
                    onChange={(e) => setFormData({ ...formData, method: e.target.value })}
                    className="w-full px-4 py-2 border border-border rounded-lg focus:ring-2 focus:ring-accent focus:border-transparent outline-none"
                  >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                    <option value="PUT">PUT</option>
                    <option value="DELETE">DELETE</option>
                    <option value="HEAD">HEAD</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Check Interval (seconds)
                  </label>
                  <input
                    type="number"
                    value={formData.check_interval}
                    onChange={(e) => setFormData({ ...formData, check_interval: parseInt(e.target.value) })}
                    className="w-full px-4 py-2 border border-border rounded-lg focus:ring-2 focus:ring-accent focus:border-transparent outline-none"
                    min={30}
                  />
                </div>
              </div>

              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                  {formError}
                </div>
              )}

              <div className="flex gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-accent text-white px-6 py-2 rounded-lg font-medium hover:bg-blue-600 transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Creating...' : 'Create Monitor'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="border border-border text-gray-700 px-6 py-2 rounded-lg font-medium hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Search */}
        <div className="relative">
          <Search size={20} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search monitors..."
            className="w-full pl-10 pr-4 py-2 border border-border rounded-lg focus:ring-2 focus:ring-accent focus:border-transparent outline-none"
          />
        </div>

        {/* Monitors List Section */}
        <div className="my-6">
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bg-white p-6 rounded-xl border border-border animate-pulse">
                  <div className="h-4 bg-gray-200 rounded w-32 mb-2" />
                  <div className="h-3 bg-gray-200 rounded w-48" />
                </div>
              ))}
            </div>
          ) : monitors.length === 0 ? (
            <div className="bg-white rounded-xl border border-border p-12 text-center">
              <Monitor size={48} className="text-gray-300 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-primary mb-2">
                {searchQuery ? 'No monitors found' : 'No monitors yet'}
              </h3>
              <p className="text-gray-600">
                {searchQuery ? 'Try a different search term' : 'Add your first monitor to get started'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {monitors.map((monitor) => (
                <div
                  key={monitor.id}
                  className="bg-white p-6 rounded-xl border border-border shadow-sm hover:shadow-md transition-shadow"
                >
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="text-lg font-semibold text-primary truncate">{monitor.name}</h3>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${monitor.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}
                        >
                          {monitor.is_active ? <Power size={12} /> : <PowerOff size={12} />}
                          {monitor.is_active ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600 truncate">{monitor.url}</p>
                      <div className="flex items-center gap-4 mt-2 text-sm text-gray-500">
                        <span>{monitor.method}</span>
                        <span>Every {monitor.check_interval}s</span>
                        <span>Expected: {monitor.expected_status_code}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button className="p-2 text-gray-400 hover:text-accent transition-colors">
                        <Edit size={18} />
                      </button>
                      <button className="p-2 text-gray-400 hover:text-danger transition-colors">
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  )
}