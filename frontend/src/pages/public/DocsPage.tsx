import { Link } from 'react-router-dom'
import { ArrowRight, BookOpen, Clock, Globe, KeyRound, MessageSquare, Monitor, Users } from 'lucide-react'
import PublicLayout from '../../components/marketing/PublicLayout'
import { CardGrid, CtaBand, InfoCard, PageHero, Section } from '../../components/marketing/blocks'
import { usePageMeta } from '../../lib/seo'

const sections = [
  {
    id: 'quick-start',
    icon: BookOpen,
    title: 'Quick start',
    steps: [
      'Create an account with email, Google or GitHub, then name a workspace.',
      'Open Monitors and choose New monitor.',
      'Enter a public https URL, keep the expected status at 200 and set the interval.',
      'Save. The worker picks the monitor up on the next scheduled run.',
      'Open the monitor page to see check history as results arrive.',
    ],
  },
  {
    id: 'monitors',
    icon: Monitor,
    title: 'Monitors',
    steps: [
      'Choose a method: GET, POST, PUT, PATCH, DELETE or HEAD.',
      'Set the expected status code. Use 204 for endpoints that return no content.',
      'Set the timeout between 1 and 30 seconds. A slow endpoint should get a longer timeout.',
      'Set the interval between 30 seconds and 24 hours.',
      'Optional: add headers, a request body and authentication.',
      'Optional: add JSON assertions such as data.status = ok.',
      'Pause a monitor instead of deleting it when you want to keep its history.',
    ],
  },
  {
    id: 'incidents',
    icon: Clock,
    title: 'Incidents',
    steps: [
      'Two failed checks in a row open one incident for the monitor.',
      'Two successful checks in a row resolve it and record a recovery time.',
      'The incident list shows the severity, detection time and current state.',
      'Use Check now after a fix to confirm the endpoint is healthy again.',
    ],
  },
  {
    id: 'status-pages',
    icon: Globe,
    title: 'Status pages',
    steps: [
      'Create a status page in Status pages and give it a name and slug.',
      'Publish the monitors you want to show. Unpublished monitors stay private.',
      'Share the public link, which looks like /status/your-slug.',
      'The page refreshes itself every 60 seconds while it is open.',
    ],
  },
  {
    id: 'notifications',
    icon: MessageSquare,
    title: 'Notifications',
    steps: [
      'Set a webhook URL to receive incident events as JSON.',
      'Enable email alerts if the deployment has a sender and email key configured.',
      'Alerts fire when an incident opens and when it resolves, not on every failed check.',
    ],
  },
  {
    id: 'workspaces',
    icon: Users,
    title: 'Workspaces and access',
    steps: [
      'A personal workspace is private to you. An organization workspace is shared.',
      'Owners and admins can invite people by email with a role.',
      'Invitation links expire after 14 days and can be revoked or resent.',
      'Viewers get read-only access to the workspace.',
    ],
  },
]

export default function DocsPage() {
  usePageMeta('/docs')

  return (
    <PublicLayout>
      <PageHero
        eyebrow="Documentation"
        title="Getting started with Pingoryx"
        description="A short guide to the parts of the product you will use: monitors, incidents, status pages, alerts and workspaces."
      >
        <Link
          to="/sign-up"
          className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:bg-accent/90"
        >
          Create a free account
          <ArrowRight size={15} aria-hidden />
        </Link>
        <Link
          to="/faq"
          className="inline-flex items-center gap-2 rounded-lg border border-edge bg-panel px-4 py-2 text-sm font-medium text-ink hover:bg-canvas"
        >
          Read the FAQ
        </Link>
      </PageHero>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[0.5fr_1.5fr]">
          <nav aria-label="Documentation contents" className="lg:sticky lg:top-24 lg:self-start">
            <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-faint">Contents</h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              {sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`} className="text-muted hover:text-accent">
                    {section.title}
                  </a>
                </li>
              ))}
              <li>
                <a href="#security" className="text-muted hover:text-accent">
                  Security and limits
                </a>
              </li>
            </ul>
          </nav>

          <div className="min-w-0 space-y-10">
            {sections.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-24">
                <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-ink">
                  <section.icon size={18} className="text-accent" aria-hidden />
                  {section.title}
                </h2>
                <ol className="mt-4 space-y-3">
                  {section.steps.map((step, index) => (
                    <li key={step} className="flex gap-3 text-sm text-muted">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/10 text-xs font-semibold text-accent">
                        {index + 1}
                      </span>
                      <span className="pt-0.5">{step}</span>
                    </li>
                  ))}
                </ol>
              </section>
            ))}

            <section id="security" className="scroll-mt-24">
              <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-ink">
                <KeyRound size={18} className="text-accent" aria-hidden />
                Security and limits
              </h2>
              <h3 className="mt-4 text-base font-semibold text-ink">Where your credentials live</h3>
              <p className="mt-1.5 text-sm text-muted">
                Monitor headers, request bodies and authentication values are stored on the server
                and are never returned to the browser. Editing a monitor without entering new values
                keeps the existing configuration.
              </p>
              <h3 className="mt-5 text-base font-semibold text-ink">Who can read your data</h3>
              <p className="mt-1.5 text-sm text-muted">
                Row level security limits every query to workspaces where you are an active member.
                Public status pages expose only the monitors and incidents you publish.
              </p>
              <h3 className="mt-5 text-base font-semibold text-ink">Known limits</h3>
              <ul className="mt-1.5 list-disc space-y-1.5 pl-5 text-sm text-muted">
                <li>The worker runs about once a minute, so checks may start slightly late.</li>
                <li>Check history is kept for 30 days, then pruned.</li>
                <li>Only public HTTP and HTTPS URLs can be monitored.</li>
                <li>Email alerts need a configured sender on the deployment.</li>
              </ul>
            </section>
          </div>
        </div>
      </Section>

      <Section tone="panel" title="Related pages">
        <CardGrid>
          <InfoCard icon={<Monitor size={17} aria-hidden />} title="Features">
            <p>
              A full list of what each monitor setting does, with the incident rules in detail.
            </p>
            <Link to="/features" className="font-medium text-accent hover:underline">
              Open the feature guide
            </Link>
          </InfoCard>
          <InfoCard icon={<MessageSquare size={17} aria-hidden />} title="FAQ">
            <p>Short answers about intervals, retention, alerts and pricing.</p>
            <Link to="/faq" className="font-medium text-accent hover:underline">
              Read the FAQ
            </Link>
          </InfoCard>
          <InfoCard icon={<Users size={17} aria-hidden />} title="Contact">
            <p>Send a bug report or ask about the project directly.</p>
            <Link to="/contact" className="font-medium text-accent hover:underline">
              Contact details
            </Link>
          </InfoCard>
        </CardGrid>
      </Section>

      <CtaBand
        title="Follow the guide in the app"
        description="Create a workspace and add the first monitor while the steps are fresh."
      />
    </PublicLayout>
  )
}
