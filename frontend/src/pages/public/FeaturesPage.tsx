import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Clock,
  Code2,
  Globe,
  KeyRound,
  Lock,
  ShieldCheck,
  Users,
} from 'lucide-react'
import PublicLayout from '../../components/marketing/PublicLayout'
import { CardGrid, CtaBand, InfoCard, PageHero, Section } from '../../components/marketing/blocks'
import { Badge } from '../../components/ui'
import { usePageMeta } from '../../lib/seo'

export default function FeaturesPage() {
  usePageMeta('/features')

  return (
    <PublicLayout>
      <PageHero
        eyebrow="Features"
        title="Everything Pingoryx checks, and what it does with the result"
        description="A monitor is only useful if the check is honest. Pingoryx sends a real HTTP request, stores what came back, and turns repeated failures into one incident you can act on."
      >
        <Link
          to="/sign-up"
          className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:bg-accent/90"
        >
          Start monitoring free
          <ArrowRight size={15} aria-hidden />
        </Link>
        <Link
          to="/docs"
          className="inline-flex items-center gap-2 rounded-lg border border-edge bg-panel px-4 py-2 text-sm font-medium text-ink hover:bg-canvas"
        >
          Read the docs
        </Link>
      </PageHero>

      <Section
        id="monitoring"
        title="HTTP endpoint monitoring"
        description="Configure the request the same way your client would send it."
      >
        <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-semibold text-ink">Request control</h3>
              <ul className="mt-2 space-y-2 text-sm text-muted">
                <li>
                  <strong className="text-ink">Methods:</strong> GET, POST, PUT, PATCH, DELETE and
                  HEAD.
                </li>
                <li>
                  <strong className="text-ink">Headers:</strong> add any header your endpoint needs,
                  one per line.
                </li>
                <li>
                  <strong className="text-ink">Body:</strong> send a JSON or text payload with POST,
                  PUT, PATCH and DELETE.
                </li>
                <li>
                  <strong className="text-ink">Auth:</strong> bearer token, API key header, or HTTP
                  basic auth.
                </li>
              </ul>
            </div>
            <div>
              <h3 className="text-base font-semibold text-ink">Pass or fail rules</h3>
              <ul className="mt-2 space-y-2 text-sm text-muted">
                <li>
                  <strong className="text-ink">Expected status:</strong> any code from 100 to 599.
                  A 204 endpoint does not need to return 200.
                </li>
                <li>
                  <strong className="text-ink">Timeout:</strong> 1 to 30 seconds per request.
                </li>
                <li>
                  <strong className="text-ink">Interval:</strong> 30 seconds to 24 hours, set per
                  monitor.
                </li>
                <li>
                  <strong className="text-ink">Assertions:</strong> check JSON fields with dot paths,
                  for example <code className="rounded bg-panel px-1 text-xs text-ink">data.healthy = true</code>.
                  A check passes only when the status code and every assertion match.
                </li>
              </ul>
            </div>
          </div>

          <div className="rounded-xl border border-edge bg-panel p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-ink">Example monitor</p>
              <Badge tone="brand">GET</Badge>
            </div>
            <dl className="mt-4 space-y-3 text-sm">
              {[
                ['URL', 'https://api.example.com/health'],
                ['Expected status', '200'],
                ['Check every', '60 seconds'],
                ['Timeout', '10 seconds'],
                ['Assertion', 'data.healthy = true'],
                ['Auth', 'Bearer token (stored server-side)'],
              ].map(([label, value]) => (
                <div key={label} className="flex flex-col gap-0.5 border-b border-edge pb-2 last:border-0 last:pb-0 sm:flex-row sm:justify-between sm:gap-4">
                  <dt className="text-muted">{label}</dt>
                  <dd className="break-all font-medium text-ink sm:text-right">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-xs text-faint">
              Example values only. Your monitor uses your own URL and settings.
            </p>
          </div>
        </div>
      </Section>

      <Section
        id="incidents"
        tone="panel"
        title="Incident detection without the noise"
        description="One failed request is often a network blip. Pingoryx waits for a pattern before it raises an incident."
      >
        <CardGrid>
          <InfoCard icon={<AlertTriangle size={17} aria-hidden />} title="Two failures open an incident">
            <p>
              A monitor must fail twice in a row before an incident is created. The incident records
              the monitor, the workspace, a severity and the detection time.
            </p>
          </InfoCard>
          <InfoCard icon={<Activity size={17} aria-hidden />} title="Two successes resolve it">
            <p>
              Recovery needs two consecutive successful checks. The incident closes with a resolved
              timestamp, so the outage duration is real and not guessed.
            </p>
          </InfoCard>
          <InfoCard icon={<Clock size={17} aria-hidden />} title="One incident per outage">
            <p>
              Repeated failures do not create a new incident every minute. The existing open incident
              stays open until the monitor recovers.
            </p>
          </InfoCard>
          <InfoCard icon={<Bell size={17} aria-hidden />} title="Alerts on state change">
            <p>
              Notifications fire when an incident opens and when it resolves, not on every failed
              check. That keeps your inbox and your webhook handler quiet during a long outage.
            </p>
          </InfoCard>
          <InfoCard icon={<Code2 size={17} aria-hidden />} title="Manual checks">
            <p>
              Run a check from the monitor page when you change a configuration. The result is stored
              like any scheduled check, so you can confirm the fix immediately.
            </p>
          </InfoCard>
          <InfoCard icon={<BarChart3 size={17} aria-hidden />} title="Incident history">
            <p>
              The incidents page lists open and resolved incidents per workspace. Public status pages
              show the last 30 days of incidents for the services you publish.
            </p>
          </InfoCard>
        </CardGrid>
      </Section>

      <Section
        id="analytics"
        title="Analytics you can check against the raw data"
        description="Every number comes from stored check rows, so you can trace it back."
      >
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { title: 'Uptime', body: 'Successful checks divided by total checks in the selected window.' },
            { title: 'Failure rate', body: 'Failed checks as a share of all checks, including timeouts and errors.' },
            { title: 'Latency', body: 'Average, minimum and maximum response time for successful checks.' },
            { title: 'Incident count', body: 'How many incidents started in the window, per monitor or workspace.' },
          ].map((item) => (
            <div key={item.title} className="rounded-xl border border-edge bg-panel p-5">
              <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
              <p className="mt-1.5 text-sm text-muted">{item.body}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 max-w-3xl text-sm text-muted">
          Check history is kept for 30 days and older rows are pruned automatically. Pick any date
          window inside that period to compare a quiet week with a bad one.
        </p>
      </Section>

      <Section
        id="status-pages"
        tone="panel"
        title="Public status pages"
        description="A shareable page for the services your users care about, without exposing the rest of your workspace."
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-edge bg-canvas p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Globe size={16} className="text-accent" aria-hidden />
              What a status page shows
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              <li>Current status per published service: operational, disruption, maintenance or awaiting first check.</li>
              <li>24-hour uptime for each service.</li>
              <li>Incidents from the last 30 days with detection and recovery times.</li>
              <li>A refresh every 60 seconds while the page is open.</li>
            </ul>
          </div>
          <div className="rounded-xl border border-edge bg-canvas p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Lock size={16} className="text-accent" aria-hidden />
              What it never shows
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              <li>Monitors you did not add to the page.</li>
              <li>Request headers, bodies or credentials.</li>
              <li>Other workspaces, members or billing details.</li>
              <li>Private analytics outside the published summary.</li>
            </ul>
          </div>
        </div>
      </Section>

      <Section id="alerts" title="Alerts that reach you">
        <CardGrid columns={2}>
          <InfoCard icon={<Code2 size={17} aria-hidden />} title="Webhook alerts">
            <p>
              Send incident events to any HTTPS endpoint you control. No Slack app, no PagerDuty
              account and no third-party signup. The payload is JSON, so you can route it wherever
              your team already works.
            </p>
          </InfoCard>
          <InfoCard icon={<Bell size={17} aria-hidden />} title="Email alerts">
            <p>
              Email delivery uses a free transactional email provider. It is enabled when the
              deployment has a sender and API key configured; until then, webhook alerts still work
              and the worker logs the missing configuration.
            </p>
          </InfoCard>
        </CardGrid>
      </Section>

      <Section
        id="teams"
        tone="panel"
        title="Workspaces, roles and invitations"
        description="Keep personal projects and team infrastructure in separate places."
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Users size={16} className="text-accent" aria-hidden />
              Roles
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              <li><strong className="text-ink">Owner:</strong> full control of the workspace and its members.</li>
              <li><strong className="text-ink">Admin:</strong> manage monitors, status pages and invitations.</li>
              <li><strong className="text-ink">Member:</strong> work with monitors and incidents.</li>
              <li><strong className="text-ink">Viewer:</strong> read-only access to workspace data.</li>
            </ul>
          </div>
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
              <KeyRound size={16} className="text-accent" aria-hidden />
              Invitations
            </h3>
            <p className="mt-3 text-sm text-muted">
              Invite someone by email and choose their role. The invitation link carries a random
              token, expires after 14 days, and can be revoked before it is accepted. The role is
              stored on the server and is never taken from the URL.
            </p>
            <p className="mt-3 text-sm text-muted">
              The members tab shows the invited address, the role, a copyable link and the delivery
              status of the email, so you can resend it if delivery failed.
            </p>
          </div>
        </div>
      </Section>

      <Section
        id="security"
        title="Security model"
        description="Monitoring data is sensitive. Access is enforced in the database, not only in the interface."
      >
        <CardGrid>
          <InfoCard icon={<ShieldCheck size={17} aria-hidden />} title="Authentication with Clerk">
            <p>
              Sign-in, password reset and Google or GitHub login are handled by Clerk. The frontend
              sends a short-lived token with every Supabase request.
            </p>
          </InfoCard>
          <InfoCard icon={<Lock size={17} aria-hidden />} title="Row level security">
            <p>
              Every workspace-scoped table has row level security. A query can only return rows from
              workspaces you are an active member of, whatever the client sends.
            </p>
          </InfoCard>
          <InfoCard icon={<KeyRound size={17} aria-hidden />} title="Secrets stay server-side">
            <p>
              Monitor headers, bodies and credentials are stored server-side and are never returned
              to the browser. Service-role keys exist only in Edge Function secrets.
            </p>
          </InfoCard>
          <InfoCard icon={<Globe size={17} aria-hidden />} title="SSRF protection">
            <p>
              Monitors accept public HTTP and HTTPS URLs only. Private, loopback and link-local
              addresses are rejected, so a monitor cannot be pointed at internal services.
            </p>
          </InfoCard>
        </CardGrid>
      </Section>

      <CtaBand
        title="Add your first endpoint in a minute"
        description="Create a workspace, paste a URL and let the worker do the first check."
      />
    </PublicLayout>
  )
}
