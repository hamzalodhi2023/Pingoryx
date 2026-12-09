import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  CheckCircle2,
  Clock,
  Globe,
  Lock,
  Monitor,
  ShieldCheck,
  Users,
} from 'lucide-react'
import PublicLayout from '../../components/marketing/PublicLayout'
import { CardGrid, CtaBand, InfoCard, Section } from '../../components/marketing/blocks'
import { Badge, Button } from '../../components/ui'
import { usePageMeta } from '../../lib/seo'

const capabilities = [
  {
    icon: Monitor,
    title: 'HTTP endpoint checks',
    body: 'GET, POST, PUT, PATCH, DELETE and HEAD requests with custom headers, a request body and bearer, API-key or basic auth.',
    to: '/features#monitoring',
  },
  {
    icon: Activity,
    title: 'Real measurements',
    body: 'Every check stores its status code, response time and outcome. Uptime is successful checks divided by total checks, not an estimate.',
    to: '/features#analytics',
  },
  {
    icon: AlertTriangle,
    title: 'Incident lifecycle',
    body: 'Two failed checks in a row open one incident. Two successful checks resolve it and record how long the outage lasted.',
    to: '/features#incidents',
  },
  {
    icon: BarChart3,
    title: 'Latency analytics',
    body: 'Average, minimum and maximum response time, failure rate and incident count for any date window inside the 30-day history.',
    to: '/features#analytics',
  },
  {
    icon: Globe,
    title: 'Public status pages',
    body: 'Publish a status page per workspace with current service status, 24-hour uptime and the last 30 days of incidents.',
    to: '/features#status-pages',
  },
  {
    icon: Bell,
    title: 'Webhook and email alerts',
    body: 'Send alerts to any HTTPS webhook you control, with no third-party account. Email delivery works through a free email provider.',
    to: '/features#alerts',
  },
]

const steps = [
  {
    title: 'Create a workspace',
    body: 'Start with a personal workspace, or create an organization and invite your team with admin, member or viewer roles.',
  },
  {
    title: 'Add a monitor',
    body: 'Enter the URL, choose the method, expected status, timeout and check interval. Add assertions if the response body matters.',
  },
  {
    title: 'Read the results',
    body: 'The worker checks in the background. The dashboard shows uptime, latency and incidents, and alerts go out when something breaks.',
  },
]

export default function HomePage() {
  usePageMeta('/')

  return (
    <PublicLayout>
      <section className="relative overflow-hidden border-b border-edge bg-panel">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-accent/10 blur-3xl"
        />
        <div className="mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:px-8">
          <div>
            <Badge tone="brand">Uptime and API monitoring</Badge>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
              Know when your API breaks, not hours later
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted">
              Pingoryx checks your HTTP endpoints on a schedule, records the real status code and
              response time of every request, and opens an incident when an endpoint keeps failing.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to="/sign-up">
                <Button className="w-full sm:w-auto">
                  Start monitoring free
                  <ArrowRight size={16} aria-hidden />
                </Button>
              </Link>
              <Link to="/features">
                <Button variant="secondary" className="w-full sm:w-auto">
                  View features
                </Button>
              </Link>
            </div>
            <p className="mt-4 text-xs text-faint">
              No credit card. Runs on free-tier Supabase and Clerk. Your first check starts as soon
              as the worker runs.
            </p>
          </div>

          <div className="rounded-2xl border border-edge bg-canvas p-5 shadow-sm sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-ink">How a check becomes an incident</p>
              <Badge tone="muted">illustration</Badge>
            </div>
            <ol className="mt-5 space-y-4">
              {[
                {
                  icon: Clock,
                  title: 'Scheduled check',
                  body: 'The worker picks up every monitor whose next check is due and sends the request.',
                },
                {
                  icon: Activity,
                  title: 'Result recorded',
                  body: 'Status code, latency and pass or fail are written to the check history.',
                },
                {
                  icon: AlertTriangle,
                  title: 'Incident opened',
                  body: 'A second failure in a row opens one incident and triggers your alerts.',
                },
                {
                  icon: CheckCircle2,
                  title: 'Recovery recorded',
                  body: 'Two successes in a row resolve the incident with a recovery timestamp.',
                },
              ].map((item, index) => (
                <li key={item.title} className="flex gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                    <item.icon size={15} aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">
                      {index + 1}. {item.title}
                    </p>
                    <p className="mt-0.5 text-sm text-muted">{item.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <Section
        title="Monitoring that reports what actually happened"
        description="No invented uptime numbers and no fake dashboards. Each feature below is part of the product today."
      >
        <CardGrid>
          {capabilities.map((item) => (
            <InfoCard key={item.title} icon={<item.icon size={17} aria-hidden />} title={item.title}>
              <p>{item.body}</p>
              <Link
                to={item.to}
                className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline"
              >
                Read the details
                <ArrowRight size={13} aria-hidden />
              </Link>
            </InfoCard>
          ))}
        </CardGrid>
      </Section>

      <Section tone="panel" title="From URL to first incident in three steps">
        <ol className="grid gap-5 md:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.title} className="rounded-xl border border-edge bg-canvas p-5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-sm font-semibold text-on-accent">
                {index + 1}
              </span>
              <h3 className="mt-3 text-base font-semibold text-ink">{step.title}</h3>
              <p className="mt-1.5 text-sm text-muted">{step.body}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Built for small teams and solo developers">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-edge bg-panel p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Users size={16} className="text-accent" aria-hidden />
              Workspaces and roles
            </h3>
            <p className="mt-2 text-sm text-muted">
              Keep personal projects apart from team infrastructure. Owners and admins invite people
              by email with a role, and every query is limited to the workspace you are in.
            </p>
            <Link
              to="/features#teams"
              className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline"
            >
              How workspaces work
              <ArrowRight size={13} aria-hidden />
            </Link>
          </div>

          <div className="rounded-xl border border-edge bg-panel p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
              <ShieldCheck size={16} className="text-accent" aria-hidden />
              Security by default
            </h3>
            <p className="mt-2 text-sm text-muted">
              Sign-in is handled by Clerk. Data access is enforced by Postgres row level security,
              and monitor credentials are stored server-side and never sent back to the browser.
            </p>
            <Link
              to="/features#security"
              className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline"
            >
              Read the security model
              <ArrowRight size={13} aria-hidden />
            </Link>
          </div>
        </div>
      </Section>

      <Section tone="panel" title="What free actually includes">
        <div className="grid gap-8 lg:grid-cols-2">
          <ul className="space-y-3 text-sm text-muted">
            {[
              'Monitors with intervals from 30 seconds to 24 hours',
              'Custom headers, request bodies and three authentication types',
              'Response assertions on JSON fields',
              '30 days of check history with automatic pruning',
              'Webhook alerts with no third-party account',
              'Public status pages per workspace',
              'Team invitations with roles and 14-day expiry',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" aria-hidden />
                {item}
              </li>
            ))}
          </ul>

          <div className="rounded-xl border border-edge bg-canvas p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Lock size={16} className="text-accent" aria-hidden />
              Honest limitations
            </h3>
            <ul className="mt-3 space-y-3 text-sm text-muted">
              <li>
                Checks run on a schedule of about once a minute, so a 30-second interval is the
                practical minimum and a check can start a little late.
              </li>
              <li>
                Email alerts need a free transactional email key configured on the deployment.
                Webhooks work without one.
              </li>
              <li>
                Monitoring runs from Supabase Edge egress. Requests to private addresses are blocked
                in code, not by network isolation.
              </li>
              <li>
                Check history is kept for 30 days. Longer retention is not offered.
              </li>
            </ul>
          </div>
        </div>
      </Section>

      <Section title="Questions before you start?">
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { to: '/faq', title: 'Read the FAQ', body: 'Intervals, incident rules, alerts and data retention.' },
            { to: '/docs', title: 'Open the docs', body: 'Set up a monitor, read incidents, publish a status page.' },
            { to: '/contact', title: 'Contact the developer', body: 'Email, GitHub and LinkedIn links.' },
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="group rounded-xl border border-edge bg-panel p-5 hover:border-accent/40"
            >
              <p className="text-sm font-semibold text-ink group-hover:text-accent">{item.title}</p>
              <p className="mt-1 text-sm text-muted">{item.body}</p>
            </Link>
          ))}
        </div>
      </Section>

      <CtaBand />
    </PublicLayout>
  )
}
