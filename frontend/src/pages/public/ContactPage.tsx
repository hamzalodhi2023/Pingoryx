import { ArrowUpRight, Globe, Mail, ShieldAlert } from 'lucide-react'
import PublicLayout from '../../components/marketing/PublicLayout'
import { GithubIcon, LinkedinIcon } from '../../components/BrandIcons'
import { PageHero, Section } from '../../components/marketing/blocks'
import {
  CONTACT_EMAIL,
  GITHUB_URL,
  LINKEDIN_URL,
  PORTFOLIO_URL,
  usePageMeta,
} from '../../lib/seo'

const socials = [
  {
    label: 'GitHub',
    handle: '@hamzalodhi2023',
    href: GITHUB_URL,
    description: 'Source code, issues and project history.',
    icon: <GithubIcon size={17} />,
  },
  {
    label: 'LinkedIn',
    handle: 'hamzakhanlodhi',
    href: LINKEDIN_URL,
    description: 'Professional profile and work history.',
    icon: <LinkedinIcon size={17} />,
  },
  {
    label: 'Portfolio',
    handle: 'hamza-khan-lodhi.netlify.app',
    href: PORTFOLIO_URL,
    description: 'Other projects and case studies.',
    icon: <Globe size={17} aria-hidden />,
  },
]

export default function ContactPage() {
  usePageMeta('/contact')

  return (
    <PublicLayout>
      <PageHero
        eyebrow="Contact"
        title="Talk to the person who builds Pingoryx"
        description="Pingoryx is a small project, so there is no ticket queue and no contact form. Send an email or use one of the links below."
      />

      <Section>
        <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="rounded-xl border border-edge bg-panel p-6 shadow-sm sm:p-8">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/10 text-accent">
              <Mail size={18} aria-hidden />
            </span>
            <h2 className="mt-4 text-xl font-semibold tracking-tight text-ink">Email</h2>
            <p className="mt-2 text-sm text-muted">
              Best for bug reports, account questions and anything that needs a reply.
            </p>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="mt-4 inline-flex max-w-full items-center gap-2 break-all rounded-lg border border-edge bg-canvas px-4 py-3 text-sm font-medium text-ink hover:border-accent/40 hover:text-accent"
            >
              {CONTACT_EMAIL}
              <ArrowUpRight size={15} aria-hidden />
            </a>
            <p className="mt-4 text-xs text-faint">
              Replies usually take a few days. This is a side project, not a 24/7 support desk.
            </p>
          </div>

          <div className="rounded-xl border border-edge bg-panel p-6 shadow-sm sm:p-8">
            <h2 className="text-xl font-semibold tracking-tight text-ink">Find me online</h2>
            <p className="mt-2 text-sm text-muted">
              All links open in a new tab.
            </p>
            <ul className="mt-5 space-y-3">
              {socials.map((social) => (
                <li key={social.label}>
                  <a
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-start gap-3 rounded-lg border border-edge bg-canvas p-3 hover:border-accent/40"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-panel text-muted group-hover:text-accent">
                      {social.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-ink">
                        {social.label}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </span>
                      <span className="block break-all text-xs text-muted">{social.handle}</span>
                      <span className="mt-0.5 block text-xs text-faint">{social.description}</span>
                    </span>
                    <ArrowUpRight size={15} className="mt-1 shrink-0 text-faint" aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      <Section tone="panel" title="Before you write">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="rounded-xl border border-edge bg-canvas p-5">
            <h3 className="text-sm font-semibold text-ink">For a bug report</h3>
            <p className="mt-1.5 text-sm text-muted">
              Include the monitor URL pattern, the expected status, the interval and the time of the
              check. Do not send API keys, tokens or full request headers.
            </p>
          </div>
          <div className="rounded-xl border border-edge bg-canvas p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldAlert size={15} className="text-warning" aria-hidden />
              For a security issue
            </h3>
            <p className="mt-1.5 text-sm text-muted">
              Email first and keep the details out of public issues. Include the affected page or
              function and the steps to reproduce it.
            </p>
          </div>
        </div>
      </Section>
    </PublicLayout>
  )
}
