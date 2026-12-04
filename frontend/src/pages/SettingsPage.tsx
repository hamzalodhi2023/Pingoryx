import { useState, useEffect } from "react"
import { useUser } from '@clerk/clerk-react'
import DashboardLayout from '../components/layout/DashboardLayout'

import { Bell, User, Building2, Save } from 'lucide-react'
import { isSupabaseConfigured } from '../lib/supabase'

export default function SettingsPage() {
  const { user } = useUser()
  const [activeTab, setActiveTab] = useState('profile')
  const [notificationPrefs, setNotificationPrefs] = useState({
    email_notifications: true,
    sms_notifications: false,
    webhook_notifications: false,
    webhook_url: '',
    check_notifications: true,
    incident_severity_levels: ['low', 'medium', 'high', 'critical'],
  })
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState('')
  const [showSetupScreen, setShowSetupScreen] = useState(true)

  // Check if Supabase is configured
  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setShowSetupScreen(true)
    } else {
      setShowSetupScreen(false)
    }
  }, [])

  const tabs = [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'workspace', label: 'Workspace', icon: Building2 },
    { id: 'notifications', label: 'Notifications', icon: Bell },
  ]

  const handleSaveNotifications = async () => {
    // If Supabase is not configured, show setup screen instead of attempting save
    if (!isSupabaseConfigured()) {
      setShowSetupScreen(true)
      return
    }

    setSaving(true)
    setSaveMessage('')
    try {
      // In production, this would save to Supabase
      await new Promise((resolve) => setTimeout(resolve, 500))
      setSaveMessage('Settings saved successfully!')
    } catch (error) {
      setSaveMessage('Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  const toggleSeverity = (severity: string) => {
    setNotificationPrefs((prev) => ({
      ...prev,
      incident_severity_levels: prev.incident_severity_levels.includes(severity)
        ? prev.incident_severity_levels.filter((s) => s !== severity)
        : [...prev.incident_severity_levels, severity],
    }))
  }

  // If Supabase is not configured, render setup screen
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
              Connect your Supabase project to save notification preferences.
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
        <div>
          <h2 className="text-2xl font-bold text-primary">Settings</h2>
          <p className="text-gray-600">Manage your account and preferences</p>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-border">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-0 transition-colors ${activeTab === tab.id ? 'border-b-2 border-accent text-accent' : 'border-b-0 border-transparent text-gray-600 hover:text-gray-900'}`}
            >
              <tab.icon size={16} />
              {tab.label}
            </button>
          ))}
        </div>

        {/* Profile Tab */}
        {activeTab === 'profile' && (
          <div className="bg-white rounded-xl border border-border p-6 shadow-sm">
            <h3 className="text-lg font-semibold text-primary mb-4">Profile Information</h3>
            <div className="space-y-4">
              <div className="flex items-center gap-4 mb-6">
                <div className="w-16 h-16 bg-accent rounded-full flex items-center justify-center text-white text-2xl font-bold">
                  {user?.firstName?.[0] || user?.emailAddresses?.[0]?.emailAddress?.[0] || 'U'}
                </div>
                <div>
                  <p className="font-medium text-primary">{user?.fullName || 'User'}</p>
                  <p className="text-sm text-gray-600">{user?.emailAddresses?.[0]?.emailAddress}</p>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
                <input
                  type="text"
                  defaultValue={user?.fullName || ''}
                  className="w-full px-4 py-2 border border-border rounded-lg focus:ring-2 focus:ring-accent focus:border-transparent outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <input
                  type="email"
                  defaultValue={user?.emailAddresses?.[0]?.emailAddress || ''}
                  disabled
                  className="w-full px-4 py-2 border border-border rounded-lg bg-gray-50 text-gray-500 cursor-not-allowed"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Email is managed by Clerk authentication
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Workspace Tab */}
        {activeTab === 'workspace' && (
          <div className="bg-white rounded-xl border border-border p-6 shadow-sm">
            <h3 className="text-lg font-semibold text-primary mb-4">Workspace Settings</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Workspace Name</label>
                <input
                  type="text"
                  placeholder="My Workspace"
                  className="w-full px-4 py-2 border border-border rounded-lg focus:ring-2 focus:ring-accent focus:border-transparent outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Workspace Slug</label>
                <input
                  type="text"
                  placeholder="my-workspace"
                  className="w-full px-4 py-2 border border-border rounded-lg focus:ring-2 focus:ring-accent focus:border-transparent outline-none"
                />
              </div>
              <div className="p-4 bg-gray-50 rounded-lg">
                <p className="text-sm text-gray-600">
                  Workspace management requires backend integration. Organization creation and membership
                  management will be available after Supabase and Clerk are fully configured.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Notifications Tab */}
        {activeTab === 'notifications' && (
          <div className="bg-white rounded-xl border border-border p-6 shadow-sm">
            <h3 className="text-lg font-semibold text-primary mb-4">Notification Preferences</h3>
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-gray-900">Email Notifications</p>
                  <p className="text-sm text-gray-600">Receive incident alerts via email</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notificationPrefs.email_notifications}
                    onChange={(e) =>
                      setNotificationPrefs({ ...notificationPrefs, email_notifications: e.target.checked })
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-accent" />
                </label>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-gray-900">SMS Notifications</p>
                  <p className="text-sm text-gray-600">Receive incident alerts via SMS</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notificationPrefs.sms_notifications}
                    onChange={(e) =>
                      setNotificationPrefs({ ...notificationPrefs, sms_notifications: e.target.checked })
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-accent" />
                </label>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-gray-900">Webhook Notifications</p>
                  <p className="text-sm text-gray-600">Send incident alerts to a webhook URL</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notificationPrefs.webhook_notifications}
                    onChange={(e) =>
                      setNotificationPrefs({ ...notificationPrefs, webhook_notifications: e.target.checked })
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-accent" />
                </label>
              </div>

              {notificationPrefs.webhook_notifications && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Webhook URL</label>
                  <input
                    type="url"
                    value={notificationPrefs.webhook_url}
                    onChange={(e) =>
                      setNotificationPrefs({ ...notificationPrefs, webhook_url: e.target.value })
                    }
                    className="w-full px-4 py-2 border border-border rounded-lg focus:ring-2 focus:ring-accent focus:border-transparent outline-none"
                    placeholder="https://example.com/webhook"
                  />
                </div>
              )}

              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-gray-900">Check Notifications</p>
                  <p className="text-sm text-gray-600">Notify on every check (not just incidents)</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notificationPrefs.check_notifications}
                    onChange={(e) =>
                      setNotificationPrefs({ ...notificationPrefs, check_notifications: e.target.checked })
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-accent" />
                </label>
              </div>

              <div>
                <p className="font-medium text-gray-900 mb-2">Incident Severity Levels</p>
                <p className="text-sm text-gray-600 mb-3">Which severity levels should trigger notifications?</p>
                <div className="flex flex-wrap gap-2">
                  {['low', 'medium', 'high', 'critical'].map((severity) => (
                    <button
                      key={severity}
                      onClick={() => toggleSeverity(severity)}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${notificationPrefs.incident_severity_levels.includes(severity) ? 'bg-accent text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                    >
                      {severity.charAt(0).toUpperCase() + severity.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              {saveMessage && (
                <div
                  className={`p-3 rounded-lg text-sm ${saveMessage.includes('success') ? 'bg-green-50 border border-green-200 text-green-700' : 'bg-red-50 border border-red-200 text-red-700'}`}
                >
                  {saveMessage}
                </div>
              )}

              <button
                onClick={handleSaveNotifications}
                disabled={saving}
                className="flex items-center gap-2 bg-accent text-white px-6 py-2 rounded-lg font-medium hover:bg-blue-600 transition-colors disabled:opacity-50"
              >
                <Save size={18} /> {saving ? 'Saving...' : 'Save Preferences'}
              </button>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}