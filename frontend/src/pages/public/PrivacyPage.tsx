import { Link } from 'react-router-dom'
import PublicLayout from '../../components/marketing/PublicLayout'
import { PageHero, Prose, Section } from '../../components/marketing/blocks'
import { CONTACT_EMAIL, usePageMeta } from '../../lib/seo'

export default function PrivacyPage() {
  usePageMeta('/privacy')

  return (
    <PublicLayout>
      <PageHero
        eyebrow="Legal"
        title="Privacy policy"
        description="What Pingoryx stores, which services process it, and how to ask for deletion."
      />

      <Section>
        <Prose>
          <p>
            <strong>Last updated: 9 December 2026.</strong> This policy applies to the Pingoryx web
            application and public website.
          </p>

          <h2>Who runs Pingoryx</h2>
          <p>
            Pingoryx is an independent project maintained by Hamza Khan Lodhi. You can reach the
            maintainer at{' '}
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> for any privacy question.
          </p>

          <h2>Data we store</h2>
          <p>Pingoryx stores only what it needs to run monitoring for you:</p>
          <ul>
            <li>
              <strong>Account data:</strong> your email address, display name and avatar, plus the
              user identifier issued by the authentication provider.
            </li>
            <li>
              <strong>Workspace data:</strong> workspace name, slug, kind and membership roles.
            </li>
            <li>
              <strong>Monitor configuration:</strong> name, URL, method, expected status, interval,
              timeout, response assertions, and any headers, request body or credentials you add.
            </li>
            <li>
              <strong>Check results:</strong> status code, response time, outcome, error message and
              the time of the check.
            </li>
            <li>
              <strong>Incidents:</strong> title, severity, status, detection time and recovery time.
            </li>
            <li>
              <strong>Notification settings:</strong> webhook URL and the alert channels you enable.
            </li>
            <li>
              <strong>Invitations:</strong> the invited email address, role, status and expiry time.
            </li>
          </ul>

          <h2>Data we do not collect</h2>
          <ul>
            <li>We do not run advertising or tracking pixels on the public website.</li>
            <li>We do not sell or rent personal data.</li>
            <li>We do not read the body of your monitored responses beyond the assertions you set.</li>
          </ul>

          <h2>Services that process data</h2>
          <ul>
            <li>
              <strong>Clerk</strong> handles sign-in, sessions and password reset. Clerk receives your
              email address and authentication events.
            </li>
            <li>
              <strong>Supabase</strong> hosts the Postgres database and the Edge Functions that run
              checks.
            </li>
            <li>
              <strong>An email provider</strong> (Resend on the current deployment) delivers alert and
              invitation emails. It receives the recipient address and the message content.
            </li>
            <li>
              <strong>Your own webhook endpoint</strong> receives incident events when you configure a
              webhook URL.
            </li>
          </ul>

          <h2>Cookies and local storage</h2>
          <p>
            Pingoryx does not set advertising cookies. The application stores a small number of
            preferences in your browser, such as your theme choice and whether the dashboard sidebar
            is collapsed. Clerk stores the session it needs to keep you signed in.
          </p>

          <h2>Retention</h2>
          <p>
            Check history is kept for 30 days and older rows are deleted automatically. Workspace
            data, monitors and incidents stay until you delete them or ask for account deletion.
            Invitation records expire after 14 days.
          </p>

          <h2>Your choices</h2>
          <ul>
            <li>You can edit or delete monitors and workspaces from the dashboard.</li>
            <li>You can remove a webhook URL or turn off email alerts at any time.</li>
            <li>
              You can ask for a copy or deletion of your account data by emailing{' '}
              <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            </li>
          </ul>

          <h2>Security</h2>
          <p>
            Access to data is enforced by Postgres row level security and by Clerk-authenticated
            request tokens. Monitor credentials are stored server-side and are never returned to the
            browser. No system is perfectly secure, so avoid storing production secrets that your
            endpoint does not need.
          </p>

          <h2>Changes to this policy</h2>
          <p>
            If this policy changes in a meaningful way, the date at the top of the page changes too.
            Continued use of Pingoryx after a change means you accept the updated policy.
          </p>

          <h2>Contact</h2>
          <p>
            Questions about this policy go to{' '}
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. You can also read the{' '}
            <Link to="/terms">terms of service</Link>.
          </p>
        </Prose>
      </Section>
    </PublicLayout>
  )
}
