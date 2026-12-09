import { Link } from 'react-router-dom'
import { ArrowRight, Code2, Compass, Eye, Layers, ShieldCheck } from 'lucide-react'
import PublicLayout from '../../components/marketing/PublicLayout'
import { CardGrid, CtaBand, InfoCard, PageHero, Prose, Section } from '../../components/marketing/blocks'
import { usePageMeta } from '../../lib/seo'

export default function AboutPage() {
  usePageMeta('/about')

  return (
    <PublicLayout>
      <PageHero
        eyebrow="About"
        title="A small monitoring tool that shows its work"
        description="Pingoryx is an uptime and API monitoring platform for developers who want to know what happened to an endpoint, not just that something feels wrong."
      >
        <Link
          to="/features"
          className="inline-flex items-center gap-2 rounded-lg border border-edge bg-panel px-4 py-2 text-sm font-medium text-ink hover:bg-canvas"
        >
          See the features
          <ArrowRight size={15} aria-hidden />
        </Link>
      </PageHero>

      <Section title="Why it exists">
        <Prose>
          <p>
            Most outages are discovered by a user, not by the team that owns the service. A monitor
            closes that gap, but many monitoring tools hide the details behind a summary score. When
            the score drops, you still have to guess which check failed and why.
          </p>
          <p>
            Pingoryx takes the opposite approach. Every check is a real HTTP request with a stored
            status code, response time and outcome. Uptime is a count of successful checks divided by
            all checks in the window. If a number looks wrong, you can open the underlying rows and
            see the request that produced it.
          </p>
          <p>
            The project is built and maintained by{' '}
            <a href="https://hamza-khan-lodhi.netlify.app" target="_blank" rel="noopener noreferrer">
              Hamza Khan Lodhi
            </a>
            . It runs on free-tier infrastructure so it can stay free to use.
          </p>
        </Prose>
      </Section>

      <Section tone="panel" title="Principles">
        <CardGrid columns={2}>
          <InfoCard icon={<Eye size={17} aria-hidden />} title="Show the evidence">
            <p>
              No invented uptime percentages and no sample dashboards. The interface shows the checks
              that were actually made, including failures and timeouts.
            </p>
          </InfoCard>
          <InfoCard icon={<ShieldCheck size={17} aria-hidden />} title="Secure by default">
            <p>
              Authentication, row level security and workspace isolation are part of the data layer.
              Monitor credentials never leave the server.
            </p>
          </InfoCard>
          <InfoCard icon={<Compass size={17} aria-hidden />} title="State the limits">
            <p>
              Checks run about once a minute, history is kept for 30 days, and email alerts need a
              configured sender. The product says so instead of hiding it.
            </p>
          </InfoCard>
          <InfoCard icon={<Layers size={17} aria-hidden />} title="Keep it small">
            <p>
              One job done well: HTTP checks, incidents, analytics, status pages and alerts. No
              unrelated modules that make the tool harder to trust.
            </p>
          </InfoCard>
        </CardGrid>
      </Section>

      <Section title="How it is built">
        <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <Prose>
            <p>
              The frontend is a React and TypeScript application built with Vite. Authentication is
              handled by Clerk, and the browser talks to Supabase with a short-lived Clerk token.
            </p>
            <p>
              Data lives in Supabase Postgres. Row level security policies decide which workspace
              rows a request can read or write. Scheduled Edge Functions run the checks, write the
              results and send alerts. A separate worker handles email delivery through a free
              transactional email provider.
            </p>
            <p>
              Public pages are prerendered at build time, so each one is delivered as static HTML
              with its own title, description and structured data. The dashboard stays a protected
              single-page application behind sign-in.
            </p>
          </Prose>
          <div className="rounded-xl border border-edge bg-panel p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Code2 size={16} className="text-accent" aria-hidden />
              Stack
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              <li>React, TypeScript and Vite for the interface</li>
              <li>Clerk for authentication and sessions</li>
              <li>Supabase Postgres with row level security</li>
              <li>Supabase Edge Functions for checks and alerts</li>
              <li>Supabase Cron for the monitoring schedule</li>
              <li>Recharts for latency and uptime charts</li>
            </ul>
          </div>
        </div>
      </Section>

      <Section tone="panel" title="What Pingoryx is not">
        <Prose>
          <ul>
            <li>It is not a log aggregation or tracing platform. It checks endpoints, not request traces.</li>
            <li>It does not run synthetic browser journeys or click through your UI.</li>
            <li>It does not offer paid plans, invoices or enterprise contracts.</li>
            <li>It does not monitor private networks. Only public HTTP and HTTPS URLs are accepted.</li>
          </ul>
        </Prose>
      </Section>

      <CtaBand
        title="Try it with one endpoint"
        description="A free account, one URL and a minute of your time is enough to see how the checks behave."
      />
    </PublicLayout>
  )
}
