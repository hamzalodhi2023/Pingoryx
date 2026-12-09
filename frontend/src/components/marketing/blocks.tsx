import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { Button, cx } from '../ui'

/** Small label above a heading. */
export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">{children}</p>
  )
}

/** Page hero used by every inner public page. */
export function PageHero({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string
  title: string
  description: string
  children?: ReactNode
}) {
  return (
    <header className="border-b border-edge bg-panel">
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl lg:text-5xl">
          {title}
        </h1>
        <p className="mt-4 max-w-2xl text-base text-muted sm:text-lg">{description}</p>
        {children ? <div className="mt-7 flex flex-wrap gap-3">{children}</div> : null}
      </div>
    </header>
  )
}

/** Standard content section with an optional heading block. */
export function Section({
  id,
  title,
  description,
  children,
  tone = 'canvas',
  className,
}: {
  id?: string
  title?: string
  description?: string
  children: ReactNode
  tone?: 'canvas' | 'panel'
  className?: string
}) {
  return (
    <section
      id={id}
      className={cx(
        'px-4 py-14 sm:px-6 sm:py-16 lg:px-8',
        tone === 'panel' ? 'border-y border-edge bg-panel' : 'bg-canvas',
        className,
      )}
    >
      <div className="mx-auto max-w-6xl">
        {title ? (
          <div className="max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{title}</h2>
            {description ? <p className="mt-3 text-base text-muted">{description}</p> : null}
          </div>
        ) : null}
        <div className={title ? 'mt-10' : ''}>{children}</div>
      </div>
    </section>
  )
}

/** Two- or three-column card grid. */
export function CardGrid({ children, columns = 3 }: { children: ReactNode; columns?: 2 | 3 }) {
  return (
    <div
      className={cx(
        'grid gap-5',
        columns === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3',
      )}
    >
      {children}
    </div>
  )
}

export function InfoCard({
  icon,
  title,
  children,
  headingLevel = 3,
}: {
  icon?: ReactNode
  title: string
  children: ReactNode
  headingLevel?: 2 | 3
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  return (
    <article className="rounded-xl border border-edge bg-panel p-5 shadow-sm">
      {icon ? (
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/10 text-accent">
          {icon}
        </span>
      ) : null}
      <Heading className={cx('text-base font-semibold text-ink', icon ? 'mt-3' : '')}>{title}</Heading>
      <div className="mt-1.5 space-y-2 text-sm text-muted">{children}</div>
    </article>
  )
}

export function CheckList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2 text-sm text-muted">
          <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" aria-hidden />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}

/** Closing call to action used at the bottom of most public pages. */
export function CtaBand({
  title = 'Start monitoring your endpoints',
  description = 'Create a free workspace, add your first URL and see real check results in the dashboard.',
}: {
  title?: string
  description?: string
}) {
  return (
    <section className="border-t border-edge bg-panel px-4 py-14 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-4xl flex-col items-start gap-5 rounded-2xl border border-edge bg-canvas p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{title}</h2>
          <p className="mt-2 max-w-xl text-sm text-muted">{description}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link to="/sign-up">
            <Button>
              Get started free
              <ArrowRight size={15} aria-hidden />
            </Button>
          </Link>
          <Link to="/docs">
            <Button variant="secondary">Read the docs</Button>
          </Link>
        </div>
      </div>
    </section>
  )
}

/** Long-form text container for policy pages. */
export function Prose({ children }: { children: ReactNode }) {
  return (
    <div
      className={cx(
        'max-w-3xl space-y-4 text-sm leading-relaxed text-muted sm:text-base',
        '[&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-ink',
        '[&_h3]:mt-6 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-ink',
        '[&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5',
        '[&_a]:font-medium [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-2',
        '[&_strong]:font-semibold [&_strong]:text-ink',
        '[&_code]:rounded [&_code]:bg-panel [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-xs [&_code]:text-ink',
      )}
    >
      {children}
    </div>
  )
}
