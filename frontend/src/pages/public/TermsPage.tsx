import { Link } from 'react-router-dom'
import PublicLayout from '../../components/marketing/PublicLayout'
import { PageHero, Prose, Section } from '../../components/marketing/blocks'
import { CONTACT_EMAIL, usePageMeta } from '../../lib/seo'

export default function TermsPage() {
  usePageMeta('/terms')

  return (
    <PublicLayout>
      <PageHero
        eyebrow="Legal"
        title="Terms of service"
        description="The rules that apply when you create an account and use Pingoryx to monitor endpoints."
      />

      <Section>
        <Prose>
          <p>
            <strong>Last updated: 9 December 2026.</strong> By creating an account or using Pingoryx,
            you agree to these terms.
          </p>

          <h2>1. The service</h2>
          <p>
            Pingoryx sends HTTP requests to endpoints you configure on a schedule, stores the result
            of each check, opens incidents for repeated failures and can send alerts. The service is
            provided free of charge on free-tier infrastructure.
          </p>

          <h2>2. Your account</h2>
          <ul>
            <li>You must provide accurate account information and keep your sign-in secure.</li>
            <li>You are responsible for activity under your account and your workspaces.</li>
            <li>You must be old enough to enter a binding agreement in your country.</li>
            <li>One person should not share a single account to avoid the authentication provider's limits.</li>
          </ul>

          <h2>3. Acceptable use</h2>
          <p>You agree not to use Pingoryx to:</p>
          <ul>
            <li>Monitor endpoints you do not own or have permission to test.</li>
            <li>Send requests at a rate or volume that harms a third-party service.</li>
            <li>Reach private, internal or loopback addresses. The worker blocks these, and attempting it is a breach of these terms.</li>
            <li>Probe, scan or overload infrastructure that does not belong to you.</li>
            <li>Store unlawful content in monitor names, descriptions or request bodies.</li>
            <li>Attempt to bypass authentication, row level security or workspace isolation.</li>
          </ul>

          <h2>4. Your data and content</h2>
          <p>
            You keep ownership of the monitor configuration and data you add. You grant Pingoryx
            permission to store and process it so the service can run. Monitor credentials are stored
            server-side and are not shown back to the browser. Do not store secrets that your endpoint
            does not require.
          </p>

          <h2>5. Availability</h2>
          <p>
            Pingoryx runs on free-tier services and is offered as is, without an uptime guarantee or
            a service level agreement. Checks may be delayed, skipped or fail because of limits on the
            underlying platform. Do not rely on Pingoryx as the only way to detect an outage of a
            critical system.
          </p>

          <h2>6. Changes and termination</h2>
          <ul>
            <li>Features may change, and free-tier limits may force a change in behaviour.</li>
            <li>You can stop using the service at any time and ask for account deletion.</li>
            <li>Access may be suspended if an account breaks these terms or endangers the service.</li>
          </ul>

          <h2>7. Limitation of liability</h2>
          <p>
            To the extent permitted by law, Pingoryx and its maintainer are not liable for indirect or
            consequential loss, lost profits, or losses caused by missed, delayed or incorrect
            monitoring results. The service is free, and your remedy for a problem with it is to stop
            using it.
          </p>

          <h2>8. Third-party services</h2>
          <p>
            Pingoryx depends on Clerk, Supabase and an email provider. Your use of those services is
            also subject to their own terms. See the <Link to="/privacy">privacy policy</Link> for what
            each service processes.
          </p>

          <h2>9. Contact</h2>
          <p>
            Questions about these terms go to{' '}
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
          </p>
        </Prose>
      </Section>
    </PublicLayout>
  )
}
