import { Link } from 'react-router-dom'
import { HelpCircle } from 'lucide-react'
import PublicLayout from '../../components/marketing/PublicLayout'
import { CtaBand, PageHero, Section } from '../../components/marketing/blocks'
import { FAQ_ITEMS, usePageMeta } from '../../lib/seo'

export default function FaqPage() {
  usePageMeta('/faq')

  return (
    <PublicLayout>
      <PageHero
        eyebrow="FAQ"
        title="Questions about uptime monitoring, answered plainly"
        description="How often checks run, when an incident opens, what is stored and what the free tier covers."
      />

      <Section>
        <div className="grid gap-10 lg:grid-cols-[0.55fr_1.45fr]">
          <aside aria-label="Related links" className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-xl border border-edge bg-panel p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <HelpCircle size={16} className="text-accent" aria-hidden />
                Still unsure?
              </h2>
              <p className="mt-2 text-sm text-muted">
                The documentation covers setup steps in more detail.
              </p>
              <ul className="mt-3 space-y-2 text-sm">
                <li>
                  <Link to="/docs" className="font-medium text-accent hover:underline">
                    Read the documentation
                  </Link>
                </li>
                <li>
                  <Link to="/features" className="font-medium text-accent hover:underline">
                    Compare the features
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="font-medium text-accent hover:underline">
                    Contact the developer
                  </Link>
                </li>
              </ul>
            </div>
          </aside>

          <div className="divide-y divide-edge rounded-xl border border-edge bg-panel">
            {FAQ_ITEMS.map((item) => (
              <details key={item.question} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-3 text-sm font-semibold text-ink marker:hidden">
                  <h2 className="text-sm font-semibold text-ink">{item.question}</h2>
                  <span
                    aria-hidden
                    className="mt-0.5 shrink-0 text-faint transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="mt-2 text-sm leading-relaxed text-muted">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </Section>

      <CtaBand
        title="Ready to watch a real endpoint?"
        description="Create a free workspace and add the URL you care about most."
      />
    </PublicLayout>
  )
}
