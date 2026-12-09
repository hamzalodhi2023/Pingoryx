import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { ArrowRight, Mail, Menu, X } from 'lucide-react'
import Logo from '../Logo'
import ThemeToggle from '../layout/ThemeToggle'
import { GithubIcon, LinkedinIcon } from '../BrandIcons'
import { Button, cx } from '../ui'
import { CONTACT_EMAIL, GITHUB_URL, LINKEDIN_URL, PORTFOLIO_URL, SITE_NAME } from '../../lib/seo'

const SITE_YEAR = new Date().getFullYear()

const NAV_LINKS = [
  { to: '/features', label: 'Features' },
  { to: '/docs', label: 'Docs' },
  { to: '/faq', label: 'FAQ' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
]

const FOOTER_GROUPS = [
  {
    title: 'Product',
    links: [
      { to: '/features', label: 'Features' },
      { to: '/docs', label: 'Documentation' },
      { to: '/faq', label: 'FAQ' },
    ],
  },
  {
    title: 'Company',
    links: [
      { to: '/about', label: 'About Pingoryx' },
      { to: '/contact', label: 'Contact' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { to: '/privacy', label: 'Privacy policy' },
      { to: '/terms', label: 'Terms of service' },
    ],
  },
]

function PublicNav() {
  const [open, setOpen] = useState(false)
  const toggleRef = useRef<HTMLButtonElement>(null)

  // Escape closes the mobile panel and returns focus to the button that opened it.
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        toggleRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <header className="sticky top-0 z-50 border-b border-edge bg-panel/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="flex shrink-0 items-center gap-2 text-lg font-semibold tracking-tight text-ink"
          aria-label={`${SITE_NAME} home`}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10">
            <Logo variant="icon" size={18} dark={false} />
          </span>
          <span className="lowercase">pingoryx</span>
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) =>
                cx(
                  'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-canvas hover:text-ink',
                )
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <div className="hidden sm:block">
            <ThemeToggle />
          </div>
          <Link
            to="/sign-in"
            className="hidden rounded-lg px-3 py-2 text-sm font-medium text-muted hover:text-ink sm:block"
          >
            Sign in
          </Link>
          <Link to="/sign-up" className="hidden sm:block">
            <Button size="sm">
              Get started
              <ArrowRight size={14} aria-hidden />
            </Button>
          </Link>
          <button
            ref={toggleRef}
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls="public-mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            className="rounded-lg border border-edge p-2 text-muted hover:bg-canvas hover:text-ink lg:hidden"
          >
            {open ? <X size={18} aria-hidden /> : <Menu size={18} aria-hidden />}
          </button>
        </div>
      </div>

      {open ? (
        <div id="public-mobile-menu" className="border-t border-edge bg-panel lg:hidden">
          <nav aria-label="Mobile" className="mx-auto max-w-7xl px-4 py-3 sm:px-6">
            <ul className="space-y-1">
              {NAV_LINKS.map((link) => (
                <li key={link.to}>
                  <NavLink
                    to={link.to}
                    onClick={() => setOpen(false)}
                    className={({ isActive }) =>
                      cx(
                        'block rounded-lg px-3 py-2.5 text-sm font-medium',
                        isActive ? 'bg-accent/10 text-accent' : 'text-ink hover:bg-canvas',
                      )
                    }
                  >
                    {link.label}
                  </NavLink>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-col gap-2 border-t border-edge pt-3">
              <Link
                to="/sign-in"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-canvas"
              >
                Sign in
              </Link>
              <Link to="/sign-up" onClick={() => setOpen(false)}>
                <Button className="w-full">Get started free</Button>
              </Link>
              <div className="pt-1">
                <ThemeToggle />
              </div>
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  )
}

function PublicFooter() {
  return (
    <footer className="border-t border-edge bg-panel">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div>
            <Link to="/" className="flex items-center gap-2 text-base font-semibold text-ink">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent/10">
                <Logo variant="icon" size={16} dark={false} />
              </span>
              <span className="lowercase">pingoryx</span>
            </Link>
            <p className="mt-3 max-w-xs text-sm text-muted">
              Uptime and API monitoring for HTTP endpoints. Real checks, real latency, clear
              incidents.
            </p>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-ink hover:text-accent"
            >
              <Mail size={15} aria-hidden />
              {CONTACT_EMAIL}
            </a>
          </div>

          {FOOTER_GROUPS.map((group) => (
            <nav key={group.title} aria-label={group.title}>
              <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-faint">
                {group.title}
              </h2>
              <ul className="mt-3 space-y-2">
                {group.links.map((link) => (
                  <li key={link.to}>
                    <Link to={link.to} className="text-sm text-muted hover:text-ink">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-10 flex flex-col gap-4 border-t border-edge pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-faint">
            © {SITE_YEAR} Pingoryx. Built on free-tier infrastructure.
          </p>
          <ul className="flex items-center gap-2">
            <li>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Pingoryx on GitHub (opens in a new tab)"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-edge text-muted hover:bg-canvas hover:text-ink"
              >
                <GithubIcon size={16} />
              </a>
            </li>
            <li>
              <a
                href={LINKEDIN_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Hamza Khan Lodhi on LinkedIn (opens in a new tab)"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-edge text-muted hover:bg-canvas hover:text-ink"
              >
                <LinkedinIcon size={16} />
              </a>
            </li>
            <li>
              <a
                href={PORTFOLIO_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Developer portfolio (opens in a new tab)"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-edge text-muted hover:bg-canvas hover:text-ink"
              >
                <span aria-hidden className="text-xs font-semibold">
                  HK
                </span>
              </a>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  )
}

/** Shell for every public marketing page. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-panel focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink focus:shadow-lg"
      >
        Skip to main content
      </a>
      <PublicNav />
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <PublicFooter />
    </div>
  )
}
