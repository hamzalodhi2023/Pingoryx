import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useClerk, useUser } from '@clerk/react'
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  ChevronUp,
  ChevronsUpDown,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  ShieldCheck,
  User,
  UserRound,
  X,
} from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { usePrivatePage } from '../../lib/seo'
import DowntimeAlarmBanner from '../DowntimeAlarmBanner'
import Logo from '../Logo'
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

const SIDEBAR_STATE_KEY = 'pingoryx:sidebar-collapsed'

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STATE_KEY) === '1'
  } catch {
    return false
  }
}

function WorkspaceSwitcher({ collapsed }: { collapsed: boolean }) {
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
        aria-label={collapsed ? `Workspace: ${workspace.name}` : undefined}
        title={collapsed ? workspace.name : undefined}
        className={cx(
          'flex w-full items-center gap-3 rounded-lg border border-sidebar-ink/10 bg-sidebar-ink/5 px-3 py-2 text-left hover:bg-sidebar-ink/10',
          collapsed && 'lg:justify-center lg:px-0',
        )}
      >
        {workspace.logo_url ? (
          <img src={workspace.logo_url} alt="" className="h-8 w-8 shrink-0 rounded-md object-cover" />
        ) : (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent/20 text-accent">
            {workspace.kind === 'personal' ? <User size={15} /> : <Building2 size={15} />}
          </span>
        )}
        <span className={cx('min-w-0 flex-1', collapsed && 'lg:hidden')}>
          <span className="block truncate text-sm font-medium text-sidebar-ink">{workspace.name}</span>
          <span className="block truncate text-xs text-sidebar-muted">
            {workspace.kind === 'personal' ? 'Personal workspace' : 'Organization'}
          </span>
        </span>
        <ChevronsUpDown
          size={14}
          className={cx('shrink-0 text-sidebar-muted', collapsed && 'lg:hidden')}
          aria-hidden
        />
      </button>

      {open ? (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} aria-hidden />
          <ul
            role="listbox"
            aria-label="Workspaces"
            className="absolute left-0 top-full z-20 mt-2 max-h-72 w-60 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-lg border border-edge bg-panel p-1 shadow-xl"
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
                  {candidate.kind === 'personal' ? (
                    <User size={14} className="shrink-0" />
                  ) : (
                    <Building2 size={14} className="shrink-0" />
                  )}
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
                <Plus size={14} className="shrink-0" aria-hidden /> New workspace
              </Link>
            </li>
          </ul>
        </>
      ) : null}
    </div>
  )
}

/**
 * Account menu built from our own primitives instead of Clerk's `<UserButton>`.
 *
 * `<UserButton>` renders a Clerk-hosted popover (its logo, "Secured by Clerk" and
 * "Developed by Clerk" links) that cannot be removed on a development instance. This
 * menu keeps the same actions — profile, sign-in/security, sign out — without the
 * third-party chrome. Clerk's own profile modal is still used for security settings,
 * because password/email management belongs to the auth provider.
 */
function AccountMenu({ collapsed }: { collapsed: boolean }) {
  const { profile } = useApp()
  const { user } = useUser()
  const clerk = useClerk()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  const name = profile?.full_name || user?.fullName || 'Your account'
  const email = profile?.email || user?.primaryEmailAddress?.emailAddress || 'Manage your profile'
  const initial = (profile?.first_name || name || email).trim().charAt(0).toUpperCase() || 'U'

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [open])

  const avatar = user?.imageUrl ? (
    <img src={user.imageUrl} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
  ) : (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/20 text-sm font-semibold text-accent">
      {initial}
    </span>
  )

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={collapsed ? `Account: ${name}` : undefined}
        title={collapsed ? name : undefined}
        className={cx(
          'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-primary-light',
          collapsed && 'lg:justify-center lg:px-0',
        )}
      >
        {avatar}
        <span className={cx('min-w-0 flex-1', collapsed && 'lg:hidden')}>
          <span className="block truncate text-sm font-medium text-sidebar-ink">{name}</span>
          <span className="block truncate text-xs text-sidebar-muted">{email}</span>
        </span>
        <ChevronUp
          size={14}
          className={cx('shrink-0 text-sidebar-muted transition-transform', open && 'rotate-180', collapsed && 'lg:hidden')}
          aria-hidden
        />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Account"
          className="absolute bottom-full left-0 z-20 mb-2 w-60 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-lg border border-edge bg-panel shadow-xl"
        >
          <div className="flex items-start gap-3 border-b border-edge px-3 py-3">
            {avatar}
            <div className="min-w-0">
              <p className="break-words text-sm font-medium text-ink">{name}</p>
              <p className="break-all text-xs text-muted">{email}</p>
            </div>
          </div>
          <div className="p-1">
            <Link
              role="menuitem"
              to="/settings"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-ink hover:bg-canvas"
            >
              <UserRound size={15} className="shrink-0" /> Profile &amp; settings
            </Link>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                void clerk.openUserProfile()
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm text-ink hover:bg-canvas"
            >
              <ShieldCheck size={15} className="shrink-0" /> Sign-in &amp; security
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                void clerk.signOut({ redirectUrl: '/' })
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm text-ink hover:bg-canvas"
            >
              <LogOut size={15} className="shrink-0" /> Sign out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  const location = useLocation()
  usePrivatePage()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const { workspace, role } = useApp()
  const menuButtonRef = useRef<HTMLButtonElement>(null)

  const toggleCollapsed = () => {
    setCollapsed((previous) => {
      const next = !previous
      try {
        window.localStorage.setItem(SIDEBAR_STATE_KEY, next ? '1' : '0')
      } catch {
        // storage may be unavailable; the sidebar still works for this session
      }
      return next
    })
  }

  // Mobile drawer: Escape closes it, the page behind it cannot scroll, and focus goes
  // back to the button that opened it.
  useEffect(() => {
    if (!sidebarOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSidebarOpen(false)
        menuButtonRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [sidebarOpen])

  const title =
    navItems.find((item) => location.pathname.startsWith(item.path))?.label ??
    (location.pathname.startsWith('/settings') ? 'Settings' : 'Dashboard')

  return (
    <div className="flex min-h-screen w-full bg-canvas">
      <aside
        id="app-sidebar"
        aria-label="Sidebar"
        className={cx(
          'fixed inset-y-0 left-0 z-50 flex w-64 max-w-[85vw] flex-col bg-primary text-sidebar-ink transition-[transform,width] duration-200',
          'lg:sticky lg:top-0 lg:h-screen lg:max-w-none lg:shrink-0 lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
          collapsed ? 'lg:w-[4.75rem]' : 'lg:w-64',
        )}
      >
        <div className={cx('flex h-16 shrink-0 items-center justify-between gap-2 border-b border-sidebar-ink/10', collapsed ? 'px-3 lg:justify-center' : 'px-4')}>
          <Link
            to="/dashboard"
            className={cx('flex min-w-0 items-center gap-2 text-lg font-semibold tracking-tight', collapsed && 'lg:gap-0')}
            aria-label="Pingoryx dashboard"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent/10">
              <Logo variant="icon" size={20} dark={false} />
            </span>
            <span className={cx('truncate', collapsed && 'lg:hidden')}>pingoryx</span>
          </Link>
          <button
            type="button"
            className="shrink-0 rounded-md p-1 text-sidebar-muted hover:bg-primary-light hover:text-sidebar-ink lg:hidden"
            onClick={() => {
              setSidebarOpen(false)
              menuButtonRef.current?.focus()
            }}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <div className={cx('pt-3', collapsed ? 'px-2' : 'px-3')}>
          <WorkspaceSwitcher collapsed={collapsed} />
        </div>

        <nav
          aria-label="Main"
          className={cx('mt-3 flex-1 space-y-1 overflow-y-auto pb-4', collapsed ? 'px-2' : 'px-3')}
        >
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive = location.pathname === item.path || location.pathname.startsWith(`${item.path}/`)
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setSidebarOpen(false)}
                aria-current={isActive ? 'page' : undefined}
                title={collapsed ? item.label : undefined}
                className={cx(
                  'flex items-center gap-3 rounded-lg py-2.5 text-sm transition-colors',
                  collapsed ? 'px-3 lg:justify-center lg:px-0' : 'px-3',
                  isActive
                    ? 'bg-accent text-on-accent shadow-sm'
                    : 'text-sidebar-muted hover:bg-primary-light hover:text-sidebar-ink',
                )}
              >
                <Icon size={17} className="shrink-0" aria-hidden />
                <span className={cx('font-medium', collapsed && 'lg:sr-only')}>{item.label}</span>
              </Link>
            )
          })}
        </nav>

        <div className="shrink-0 space-y-1 border-t border-sidebar-ink/10 p-2">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-controls="app-sidebar"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cx(
              'hidden w-full items-center gap-3 rounded-lg px-2 py-2 text-sm text-sidebar-muted hover:bg-primary-light hover:text-sidebar-ink lg:flex',
              collapsed && 'lg:justify-center lg:px-0',
            )}
          >
            {collapsed ? (
              <PanelLeftOpen size={17} className="shrink-0" aria-hidden />
            ) : (
              <PanelLeftClose size={17} className="shrink-0" aria-hidden />
            )}
            <span className={cx('font-medium', collapsed && 'sr-only')}>
              {collapsed ? 'Expand' : 'Collapse'}
            </span>
          </button>
          <AccountMenu collapsed={collapsed} />
        </div>
      </aside>

      {sidebarOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden
        />
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 min-w-0 items-center gap-3 border-b border-edge bg-panel/95 px-4 backdrop-blur sm:px-6">
          <button
            ref={menuButtonRef}
            type="button"
            className="shrink-0 rounded-md p-1 text-muted hover:bg-canvas hover:text-ink lg:hidden"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu"
            aria-expanded={sidebarOpen}
            aria-controls="app-sidebar"
          >
            <Menu size={22} />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-ink" title={title}>
            {title}
          </h1>
          {role ? (
            <Badge tone={role === 'viewer' ? 'muted' : 'brand'} className="hidden shrink-0 sm:inline-flex">
              {role}
            </Badge>
          ) : null}
          {workspace?.kind === 'organization' ? (
            <Badge tone="muted" className="hidden shrink-0 md:inline-flex">
              {workspace.slug}
            </Badge>
          ) : null}
          <ThemeToggle />
        </header>
        <DowntimeAlarmBanner />
        <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  )
}
