import { useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { UserButton } from '@clerk/react'
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  ChevronsUpDown,
  Globe,
  LayoutDashboard,
  Menu,
  Monitor,
  Settings,
  User,
  X,
} from 'lucide-react'
import { useApp } from '../../context/AppContext'
import DowntimeAlarmBanner from '../DowntimeAlarmBanner'
import ThemeToggle from './ThemeToggle'
import { Badge, cx } from '../ui'

interface DashboardLayoutProps {
  children: ReactNode
}

const navItems = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/monitors', label: 'Monitors', icon: Monitor },
  { path: '/incidents', label: 'Incidents', icon: AlertTriangle },
  { path: '/analytics', label: 'Analytics', icon: BarChart3 },
  { path: '/status-pages', label: 'Status pages', icon: Globe },
  { path: '/notifications', label: 'Notifications', icon: Bell },
  { path: '/settings', label: 'Settings', icon: Settings },
]

function WorkspaceSwitcher() {
  const { workspaces, workspace, switchWorkspace } = useApp()
  const [open, setOpen] = useState(false)

  if (!workspace) return null

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="flex w-full items-center gap-3 rounded-lg border border-sidebar-ink/10 bg-sidebar-ink/5 px-3 py-2 text-left hover:bg-sidebar-ink/10"
      >
        {workspace.logo_url ? (
          <img src={workspace.logo_url} alt="" className="h-8 w-8 shrink-0 rounded-md object-cover" />
        ) : (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent/20 text-accent">
            {workspace.kind === 'personal' ? <User size={15} /> : <Building2 size={15} />}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-sidebar-ink">{workspace.name}</span>
          <span className="block text-xs text-sidebar-muted">
            {workspace.kind === 'personal' ? 'Personal workspace' : 'Organization'}
          </span>
        </span>
        <ChevronsUpDown size={14} className="shrink-0 text-sidebar-muted" aria-hidden />
      </button>

      {open ? (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} aria-hidden />
          <ul
            role="listbox"
            className="absolute left-0 right-0 top-full z-20 mt-2 max-h-72 overflow-y-auto rounded-lg border border-edge bg-panel p-1 shadow-xl"
          >
            {workspaces.map((candidate) => (
              <li key={candidate.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={candidate.id === workspace.id}
                  onClick={() => {
                    switchWorkspace(candidate.id)
                    setOpen(false)
                  }}
                  className={cx(
                    'flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm',
                    candidate.id === workspace.id ? 'bg-accent/10 text-accent' : 'text-ink hover:bg-canvas',
                  )}
                >
                  {candidate.kind === 'personal' ? <User size={14} /> : <Building2 size={14} />}
                  <span className="min-w-0 flex-1 truncate">{candidate.name}</span>
                </button>
              </li>
            ))}
            <li>
              <Link
                to="/onboarding"
                onClick={() => setOpen(false)}
                className="mt-1 flex w-full items-center gap-2 rounded-md border-t border-edge px-2 py-2 text-sm text-muted hover:bg-canvas hover:text-ink"
              >
                + New workspace
              </Link>
            </li>
          </ul>
        </>
      ) : null}
    </div>
  )
}

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { workspace, role, profile } = useApp()

  const title =
    navItems.find((item) => location.pathname.startsWith(item.path))?.label ??
    (location.pathname.startsWith('/settings') ? 'Settings' : 'Dashboard')

  return (
    <div className="flex min-h-screen bg-canvas">
      <aside
        className={cx(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-primary text-sidebar-ink transition-transform duration-200 lg:static lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-sidebar-ink/10 px-5">
          <Link to="/dashboard" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-sm font-bold text-on-accent">
              P
            </span>
            Pingoryx
          </Link>
          <button className="lg:hidden" onClick={() => setSidebarOpen(false)} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        <div className="px-3 pt-3">
          <WorkspaceSwitcher />
        </div>

        <nav className="mt-3 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive = location.pathname === item.path || location.pathname.startsWith(`${item.path}/`)
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setSidebarOpen(false)}
                aria-current={isActive ? 'page' : undefined}
                className={cx(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors',
                  isActive
                    ? 'bg-accent text-on-accent shadow-sm'
                    : 'text-sidebar-muted hover:bg-primary-light hover:text-sidebar-ink',
                )}
              >
                <Icon size={17} aria-hidden />
                <span className="font-medium">{item.label}</span>
              </Link>
            )
          })}
        </nav>

        <div className="border-t border-sidebar-ink/10 p-3">
          <div className="flex items-center gap-3">
            <UserButton />
            <div className="min-w-0">
              <p className="truncate text-sm text-sidebar-ink">{profile?.full_name || 'Your account'}</p>
              <p className="truncate text-xs text-sidebar-muted">{profile?.email || 'Manage profile'}</p>
            </div>
          </div>
        </div>
      </aside>

      {sidebarOpen ? (
        <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-edge bg-panel/95 px-4 backdrop-blur sm:px-6">
          <button className="lg:hidden" onClick={() => setSidebarOpen(true)} aria-label="Open menu">
            <Menu size={22} />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-ink">{title}</h1>
          {role ? (
            <Badge tone={role === 'viewer' ? 'muted' : 'brand'} className="hidden sm:inline-flex">
              {role}
            </Badge>
          ) : null}
          {workspace?.kind === 'organization' ? (
            <Badge tone="muted" className="hidden md:inline-flex">
              {workspace.slug}
            </Badge>
          ) : null}
          <ThemeToggle />
        </header>
        <DowntimeAlarmBanner />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  )
}
