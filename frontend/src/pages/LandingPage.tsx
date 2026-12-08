import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  CheckCircle2,
  Globe,
  Lock,
  Monitor,
  Shield,
  Zap,
} from 'lucide-react'
import ThemeToggle from '../components/layout/ThemeToggle'
import Logo from '../components/Logo'
import { Badge, Button } from '../components/ui'

const features = [
  {
    icon: Monitor,
    title: 'HTTP monitoring',
    body: 'GET, POST, PUT, PATCH, DELETE and HEAD checks with configurable headers, bodies and auth.',
  },
  {
    icon: Activity,
    title: 'Real measurements',
    body: 'Every check stores the status code, latency and outcome. Uptime is successful checks ÷ total checks.',
  },
  {
    icon: AlertTriangle,
    title: 'Incident lifecycle',
    body: 'Two consecutive failures open one incident; two consecutive successes resolve it with a recovery time.',
  },
  {
    icon: BarChart3,
    title: 'Analytics',
    body: 'Uptime, failure rate, average/min/max latency and incident frequency for any date window.',
  },
  {
    icon: Shield,
    title: 'Hardened by default',
    body: 'Clerk-authenticated request tokens and Postgres row level security on every workspace-scoped table.',
  },
  {
    icon: Bell,
    title: 'Alerts',
    body: 'Webhook alerts work with no third-party account. Email delivery is supported through a free provider.',
  },
]

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-canvas">
      <nav className="sticky top-0 z-50 border-b border-edge bg-panel/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2 text-lg font-semibold text-ink">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 text-accent">
                <Logo variant="icon" size={18} dark={false} />
              </span>
            Pingoryx
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle />
            <Link to="/sign-in" className="hidden text-sm font-medium text-muted hover:text-ink sm:block">
              Sign in
            </Link>
            <Link to="/sign-up">
              <Button size="sm">Get started free</Button>
            </Link>
          </div>
        </div>
      </nav>

      <header className="px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <Badge tone="brand">Free and open source stack</Badge>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
            Know the moment your API breaks
          </h1>
          <p className="mt-2 text-xs text-faint">
            Runs on Supabase and Clerk free tiers. No credit card, no fake dashboards.
          </p>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-muted">
            Pingoryx checks your endpoints on a schedule, records real uptime and latency, and opens
            incidents when something goes wrong — with personal or team workspaces.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link to="/sign-up">
              <Button className="w-full sm:w-auto">Start monitoring free</Button>
            </Link>
            <Link to="/sign-in">
              <Button variant="secondary" className="w-full sm:w-auto">
                Sign in
              </Button>
            </Link>
          </div>
          <p className="mt-4 text-xs text-faint">
            Runs on Supabase and Clerk free tiers. No credit card, no fake dashboards.
          </p>
        </div>
      </header>

      <section className="border-t border-edge bg-panel px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <h2 className="text-center text-2xl font-semibold tracking-tight text-ink">
            Built for real monitoring work
          </h2>
          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => (
              <div key={feature.title} className="rounded-xl border border-edge bg-canvas p-5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/10 text-accent">
                  <feature.icon size={17} />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-ink">{feature.title}</h3>
                <p className="mt-1 text-sm text-muted">{feature.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-5xl">
          <h2 className="text-center text-2xl font-semibold tracking-tight text-ink">How it works</h2>
          <ol className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              { step: '1', title: 'Choose a workspace', body: 'Start personal, or create an organization and invite your team with roles.' },
              { step: '2', title: 'Add monitors', body: 'Point Pingoryx at your endpoints and set the interval, timeout and expected status.' },
              { step: '3', title: 'Watch incidents', body: 'The worker checks in the background, opens incidents and notifies you when things recover.' },
            ].map((item) => (
              <li key={item.step} className="rounded-xl border border-edge bg-panel p-5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-sm font-semibold text-on-accent">
                  {item.step}
                </span>
                <h3 className="mt-3 text-sm font-semibold text-ink">{item.title}</h3>
                <p className="mt-1 text-sm text-muted">{item.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="border-t border-edge bg-panel px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-2">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-ink">What free actually includes</h2>
            <ul className="mt-6 space-y-3 text-sm text-muted">
              {[
                'Unlimited monitors and members within free-tier limits',
                'Checks as often as every 30 seconds',
                '30-day check history with automatic pruning',
                'Webhook alerts with no third-party account',
                'Public status pages you control',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-edge bg-canvas p-6">
            <div className="flex items-center gap-2 text-sm font-medium text-ink">
              <Lock size={15} className="text-accent" /> Honest limitations
            </div>
            <ul className="mt-4 space-y-3 text-sm text-muted">
              <li className="flex items-start gap-2">
                <Zap size={15} className="mt-0.5 shrink-0 text-warning" />
                Checks run on a schedule (Supabase Cron, about once a minute), not instantly on demand.
              </li>
              <li className="flex items-start gap-2">
                <Globe size={15} className="mt-0.5 shrink-0 text-warning" />
                Email alerts need a free transactional email key configured on the worker; webhooks work
                without one.
              </li>
              <li className="flex items-start gap-2">
                <Shield size={15} className="mt-0.5 shrink-0 text-warning" />
                Monitoring runs from Supabase Edge egress, so SSRF filtering is enforced in code rather
                than by network isolation.
              </li>
            </ul>
          </div>
        </div>
      </section>

      <footer className="border-t border-edge px-4 py-8 text-center text-xs text-faint">
        <p>Pingoryx — self-hosted API monitoring on free-tier infrastructure.</p>
      </footer>
    </div>
  )
}
