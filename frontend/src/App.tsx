import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import type { ReactNode } from 'react'
import { AuthenticateWithRedirectCallback } from '@clerk/react'
import HomePage from './pages/public/HomePage'
import FeaturesPage from './pages/public/FeaturesPage'
import AboutPage from './pages/public/AboutPage'
import ContactPage from './pages/public/ContactPage'
import FaqPage from './pages/public/FaqPage'
import DocsPage from './pages/public/DocsPage'
import PrivacyPage from './pages/public/PrivacyPage'
import TermsPage from './pages/public/TermsPage'
import SignInPage from './pages/SignInPage'
import SignUpPage from './pages/SignUpPage'
import Dashboard from './pages/Dashboard'
import MonitorsPage from './pages/MonitorsPage'
import MonitorDetailPage from './pages/MonitorDetailPage'
import CreateMonitorPage from './pages/CreateMonitorPage'
import IncidentsPage from './pages/IncidentsPage'
import AnalyticsPage from './pages/AnalyticsPage'
import StatusPagesPage from './pages/StatusPagesPage'
import PublicStatusPage from './pages/PublicStatusPage'
import NotificationsPage from './pages/NotificationsPage'
import SettingsPage from './pages/SettingsPage'
import WorkspaceSetupPage from './pages/WorkspaceSetupPage'
import InvitePage from './pages/InvitePage'
import NotFoundPage from './pages/NotFoundPage'
import ProtectedRoute from './components/layout/ProtectedRoute'
import WorkspaceGate from './components/layout/WorkspaceGate'

function Protected({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute>
      <WorkspaceGate>{children}</WorkspaceGate>
    </ProtectedRoute>
  )
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public marketing pages. Each one is prerendered to static HTML at build time. */}
        <Route path="/" element={<HomePage />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/faq" element={<FaqPage />} />
        <Route path="/docs" element={<DocsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />

        <Route path="/sign-in/*" element={<SignInPage />} />
        <Route path="/sign-up/*" element={<SignUpPage />} />
        <Route path="/sso-callback" element={<AuthenticateWithRedirectCallback />} />
        <Route path="/status/:slug" element={<PublicStatusPage />} />

        <Route path="/onboarding" element={<ProtectedRoute><WorkspaceSetupPage /></ProtectedRoute>} />
        <Route path="/invite/:token" element={<ProtectedRoute><InvitePage /></ProtectedRoute>} />

        <Route path="/dashboard" element={<Protected><Dashboard /></Protected>} />
        <Route path="/monitors" element={<Protected><MonitorsPage /></Protected>} />
        <Route path="/monitors/new" element={<Protected><CreateMonitorPage /></Protected>} />
        <Route path="/monitors/:id" element={<Protected><MonitorDetailPage /></Protected>} />
        <Route path="/incidents" element={<Protected><IncidentsPage /></Protected>} />
        <Route path="/analytics" element={<Protected><AnalyticsPage /></Protected>} />
        <Route path="/status-pages" element={<Protected><StatusPagesPage /></Protected>} />
        <Route path="/notifications" element={<Protected><NotificationsPage /></Protected>} />
        <Route path="/settings" element={<Protected><SettingsPage /></Protected>} />

        <Route path="/404" element={<NotFoundPage />} />
        <Route path="*" element={<Navigate to="/404" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
