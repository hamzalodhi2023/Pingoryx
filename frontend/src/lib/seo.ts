/**
 * Single source of truth for public-site metadata.
 *
 * The same data is used in three places:
 *  - the browser (usePageMeta updates the head on client-side navigation),
 *  - the build-time prerender script (scripts/prerender.mjs writes static HTML),
 *  - the sitemap generator (public routes only, never dashboard routes).
 */

import { useEffect } from 'react'

export const SITE_NAME = 'Pingoryx'

/** Verified production origin of the public site. */
export const DEFAULT_SITE_URL = 'https://pingoryx.vercel.app'

/**
 * Canonical origin. VITE_SITE_URL overrides it for another deployment. A blank
 * value is ignored, so an empty line in .env.local cannot produce relative URLs.
 */
const configuredSiteUrl = (import.meta.env.VITE_SITE_URL as string | undefined)?.trim()

export const SITE_URL = (configuredSiteUrl || DEFAULT_SITE_URL).replace(/\/+$/, '')

/** One shared social image for every page. 1200x630 PNG in frontend/public. */
export const OG_IMAGE_URL = `${SITE_URL}/og-image.png`
export const OG_IMAGE_ALT =
  'Pingoryx radar logo on a dark navy background with the text: uptime and API monitoring.'

/** Robots directive for pages that should be indexed. */
export const ROBOTS_INDEX =
  'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
/** Robots directive for public pages that must stay out of search results. */
export const ROBOTS_NOINDEX = 'noindex, follow'

export const CONTACT_EMAIL = 'hamzalodhi2023@gmail.com'
export const GITHUB_URL = 'https://github.com/hamzalodhi2023'
export const LINKEDIN_URL = 'https://www.linkedin.com/in/hamzakhanlodhi'
export const PORTFOLIO_URL = 'https://hamza-khan-lodhi.netlify.app'

export const SOCIAL_LINKS = [
  { label: 'GitHub profile', href: GITHUB_URL, icon: 'github' as const },
  { label: 'LinkedIn profile', href: LINKEDIN_URL, icon: 'linkedin' as const },
  { label: 'Portfolio website', href: PORTFOLIO_URL, icon: 'globe' as const },
]

export interface PageMeta {
  /** Public path, always starts with "/". */
  path: string
  title: string
  description: string
  keywords: string[]
  priority: string
  changeFrequency: 'weekly' | 'monthly' | 'yearly'
  /** Alt text for the social image, when the default does not fit the page. */
  imageAlt?: string
  jsonLd: Record<string, unknown>[]
}

const organizationNode = {
  '@type': 'Organization',
  '@id': `${SITE_URL}/#organization`,
  name: SITE_NAME,
  url: SITE_URL,
  logo: `${SITE_URL}/logo.svg`,
  email: CONTACT_EMAIL,
  sameAs: [GITHUB_URL, LINKEDIN_URL, PORTFOLIO_URL],
}

const websiteNode = {
  '@type': 'WebSite',
  '@id': `${SITE_URL}/#website`,
  url: SITE_URL,
  name: SITE_NAME,
  description:
    'Pingoryx monitors HTTP endpoints, records uptime and latency, and opens incidents when an API fails.',
  publisher: { '@id': `${SITE_URL}/#organization` },
  inLanguage: 'en',
}

const softwareNode = {
  '@type': 'SoftwareApplication',
  '@id': `${SITE_URL}/#software`,
  name: SITE_NAME,
  applicationCategory: 'DeveloperApplication',
  applicationSubCategory: 'Uptime and API monitoring',
  operatingSystem: 'Web',
  url: SITE_URL,
  description:
    'Uptime and API monitoring for HTTP endpoints, with incident detection, latency analytics, public status pages and webhook alerts.',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  publisher: { '@id': `${SITE_URL}/#organization` },
}

function breadcrumb(path: string, name: string) {
  return {
    '@type': 'BreadcrumbList',
    '@id': `${SITE_URL}${path}#breadcrumb`,
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name, item: `${SITE_URL}${path}` },
    ],
  }
}

function webPage(path: string, name: string, description: string) {
  return {
    '@type': 'WebPage',
    '@id': `${SITE_URL}${path}#webpage`,
    url: `${SITE_URL}${path}`,
    name,
    description,
    isPartOf: { '@id': `${SITE_URL}/#website` },
    about: { '@id': `${SITE_URL}/#software` },
    inLanguage: 'en',
  }
}

export interface FaqItem {
  question: string
  answer: string
}

/** Shared by the FAQ page and its FAQPage structured data. */
export const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'What is Pingoryx?',
    answer:
      'Pingoryx is an uptime and API monitoring platform. It sends HTTP requests to the endpoints you choose on a schedule, stores the status code and response time of every check, and opens an incident when an endpoint keeps failing.',
  },
  {
    question: 'How often can Pingoryx check an endpoint?',
    answer:
      'You can set any interval from 30 seconds to 24 hours per monitor. The background worker runs about once a minute, so a 30-second interval is the practical minimum and checks may start slightly later than the exact second.',
  },
  {
    question: 'When does Pingoryx open an incident?',
    answer:
      'Two consecutive failed checks open one incident for that monitor. Two consecutive successful checks resolve it and record a recovery time. A single failed check does not open an incident, which keeps short network blips from creating noise.',
  },
  {
    question: 'Which HTTP methods and authentication types are supported?',
    answer:
      'Monitors can use GET, POST, PUT, PATCH, DELETE and HEAD. You can send custom headers and a request body, and authenticate with a bearer token, an API key header, or HTTP basic auth. Credentials are stored on the server and are never returned to the browser.',
  },
  {
    question: 'Can Pingoryx check the response body, not only the status code?',
    answer:
      'Yes. A monitor can include response assertions written as JSON paths, for example data.healthy = true. A check passes only when the status code matches the expected value and every assertion matches.',
  },
  {
    question: 'How do I get alerted when a site goes down?',
    answer:
      'Pingoryx sends webhook alerts to any HTTPS endpoint you control, with no third-party account needed. Email alerts are also supported through a free transactional email provider, once the sender is configured on the deployment.',
  },
  {
    question: 'Do you offer public status pages?',
    answer:
      'Yes. Each workspace can publish a status page with a shareable link. The page shows the current status of each published service, 24-hour uptime, and incidents from the last 30 days. Private monitors stay private unless you add them to a status page.',
  },
  {
    question: 'How long is check history kept?',
    answer:
      'Check history is kept for 30 days and older rows are pruned automatically. Analytics for a date window inside that period stay available, and incident records are kept separately.',
  },
  {
    question: 'Is Pingoryx free?',
    answer:
      'Yes. Pingoryx runs on free tiers of Supabase and Clerk, and the monitoring worker uses free-tier scheduled functions. There is no paid plan, no credit card and no trial timer.',
  },
  {
    question: 'Can I invite my team?',
    answer:
      'Yes. A workspace can be personal or an organization. Owners and admins invite people by email with a role of admin, member or viewer. Invitations expire after 14 days and can be revoked before they are accepted.',
  },
  {
    question: 'Does Pingoryx monitor internal or private addresses?',
    answer:
      'No. Monitors accept public HTTP and HTTPS URLs only. Requests to private, loopback and link-local addresses are blocked in the worker so the monitor cannot be used to reach internal services.',
  },
  {
    question: 'Do I need a credit card to start?',
    answer:
      'No. Create an account with email, Google or GitHub, name a workspace, and add your first endpoint. No payment details are requested at any point.',
  },
]

export const PUBLIC_PAGES: Record<string, PageMeta> = {
  '/': {
    path: '/',
    title: 'Pingoryx — Uptime and API Monitoring with Real Checks',
    description:
      'Pingoryx monitors your HTTP endpoints on a schedule, records real uptime and latency, and opens an incident when an API fails. Free to start, no credit card.',
    keywords: [
      'uptime monitoring',
      'API monitoring',
      'website uptime monitoring',
      'HTTP endpoint monitoring',
      'website downtime alerts',
    ],
    priority: '1.0',
    changeFrequency: 'weekly',
    jsonLd: [
      organizationNode,
      websiteNode,
      softwareNode,
      {
        '@type': 'WebPage',
        '@id': `${SITE_URL}/#webpage`,
        url: `${SITE_URL}/`,
        name: 'Pingoryx — Uptime and API Monitoring',
        description:
          'Uptime and API monitoring for HTTP endpoints, with incident detection, latency analytics and webhook alerts.',
        isPartOf: { '@id': `${SITE_URL}/#website` },
        about: { '@id': `${SITE_URL}/#software` },
        inLanguage: 'en',
      },
    ],
  },
  '/features': {
    path: '/features',
    title: 'Features — HTTP Monitoring, Incidents and Analytics | Pingoryx',
    description:
      'See what Pingoryx monitors: HTTP methods, headers and auth, response assertions, incident detection, latency analytics, public status pages and webhook alerts.',
    keywords: [
      'HTTP endpoint monitoring',
      'API monitoring features',
      'uptime monitoring dashboard',
      'website availability monitoring',
    ],
    priority: '0.9',
    changeFrequency: 'monthly',
    jsonLd: [
      webPage(
        '/features',
        'Pingoryx features',
        'HTTP monitoring, incident detection, analytics, status pages and alerts.',
      ),
      breadcrumb('/features', 'Features'),
    ],
  },
  '/about': {
    path: '/about',
    title: 'About Pingoryx — Honest Uptime Monitoring',
    description:
      'Why Pingoryx exists: a small, developer-focused uptime monitor that shows real checks and real numbers, built on free-tier infrastructure.',
    keywords: ['about Pingoryx', 'uptime monitoring tool', 'API monitoring project'],
    priority: '0.6',
    changeFrequency: 'monthly',
    jsonLd: [
      webPage('/about', 'About Pingoryx', 'The purpose and principles behind Pingoryx.'),
      breadcrumb('/about', 'About'),
      {
        '@type': 'AboutPage',
        '@id': `${SITE_URL}/about#aboutpage`,
        url: `${SITE_URL}/about`,
        name: 'About Pingoryx',
        mainEntity: { '@id': `${SITE_URL}/#organization` },
      },
    ],
  },
  '/contact': {
    path: '/contact',
    title: 'Contact Pingoryx — Email and Developer Links',
    description:
      'Contact the Pingoryx developer by email, or find the project on GitHub, LinkedIn and the portfolio site. No contact form, no ticket queue.',
    keywords: ['contact Pingoryx', 'Pingoryx support', 'Pingoryx developer'],
    priority: '0.6',
    changeFrequency: 'yearly',
    jsonLd: [
      webPage('/contact', 'Contact Pingoryx', 'Email and developer links for Pingoryx.'),
      breadcrumb('/contact', 'Contact'),
      {
        '@type': 'ContactPage',
        '@id': `${SITE_URL}/contact#contactpage`,
        url: `${SITE_URL}/contact`,
        name: 'Contact Pingoryx',
        mainEntity: { '@id': `${SITE_URL}/#organization` },
      },
    ],
  },
  '/faq': {
    path: '/faq',
    title: 'FAQ — Uptime Monitoring Questions Answered | Pingoryx',
    description:
      'Answers about check intervals, incident rules, authentication, response assertions, alerts, status pages, data retention and pricing in Pingoryx.',
    keywords: [
      'uptime monitoring FAQ',
      'how often are websites checked',
      'API monitoring questions',
    ],
    priority: '0.8',
    changeFrequency: 'monthly',
    jsonLd: [
      webPage('/faq', 'Pingoryx FAQ', 'Common questions about Pingoryx monitoring.'),
      breadcrumb('/faq', 'FAQ'),
      {
        '@type': 'FAQPage',
        '@id': `${SITE_URL}/faq#faq`,
        mainEntity: FAQ_ITEMS.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: { '@type': 'Answer', text: item.answer },
        })),
      },
    ],
  },
  '/docs': {
    path: '/docs',
    title: 'Documentation — Getting Started with Pingoryx',
    description:
      'Documentation overview for Pingoryx: create a workspace, add a monitor, read incidents, publish a status page, configure alerts and understand the security model.',
    keywords: ['Pingoryx documentation', 'uptime monitoring setup', 'monitor API endpoint guide'],
    priority: '0.8',
    changeFrequency: 'monthly',
    jsonLd: [
      webPage('/docs', 'Pingoryx documentation', 'How to set up and use Pingoryx.'),
      breadcrumb('/docs', 'Docs'),
      {
        '@type': 'TechArticle',
        '@id': `${SITE_URL}/docs#article`,
        headline: 'Getting started with Pingoryx',
        description:
          'Set up a workspace, add HTTP monitors, read incidents and publish a status page.',
        author: { '@id': `${SITE_URL}/#organization` },
        publisher: { '@id': `${SITE_URL}/#organization` },
        inLanguage: 'en',
      },
    ],
  },
  '/privacy': {
    path: '/privacy',
    title: 'Privacy Policy | Pingoryx',
    description:
      'What Pingoryx stores, which services process it, how long check history is kept, and how to request deletion of your account data.',
    keywords: ['Pingoryx privacy policy', 'uptime monitoring privacy'],
    priority: '0.3',
    changeFrequency: 'yearly',
    jsonLd: [
      webPage('/privacy', 'Privacy policy', 'How Pingoryx handles account and monitoring data.'),
      breadcrumb('/privacy', 'Privacy'),
    ],
  },
  '/terms': {
    path: '/terms',
    title: 'Terms of Service | Pingoryx',
    description:
      'The terms that apply when you use Pingoryx: account rules, acceptable use of monitors, service availability and liability.',
    keywords: ['Pingoryx terms of service', 'uptime monitoring terms'],
    priority: '0.3',
    changeFrequency: 'yearly',
    jsonLd: [
      webPage('/terms', 'Terms of service', 'The terms that apply when you use Pingoryx.'),
      breadcrumb('/terms', 'Terms'),
    ],
  },
}

/**
 * Sign-in and sign-up are real public pages, so they are indexable and listed in
 * the sitemap. Their body is rendered by the client (Clerk needs a browser), so
 * the build writes their head tags into a static shell instead of prerendering
 * the form. They carry no breadcrumb: they are not part of the marketing tree.
 */
export const AUTH_PAGES: Record<string, PageMeta> = {
  '/sign-in': {
    path: '/sign-in',
    title: 'Sign In to Pingoryx | Uptime Monitoring',
    description:
      'Sign in to your Pingoryx workspace to manage HTTP monitors, read uptime and latency, and respond to incidents. Email and password, Google or GitHub.',
    keywords: ['Pingoryx sign in', 'uptime monitoring login', 'API monitoring dashboard login'],
    priority: '0.5',
    changeFrequency: 'yearly',
    jsonLd: [webPage('/sign-in', 'Sign in', 'Sign in to a Pingoryx workspace.')],
  },
  '/sign-up': {
    path: '/sign-up',
    title: 'Create a Free Account | Pingoryx Uptime Monitoring',
    description:
      'Create a free Pingoryx account and add your first HTTP monitor in minutes. Sign up with email, Google or GitHub. No credit card and no trial timer.',
    keywords: ['Pingoryx sign up', 'free uptime monitoring account', 'create monitoring account'],
    priority: '0.5',
    changeFrequency: 'yearly',
    jsonLd: [webPage('/sign-up', 'Create an account', 'Create a free Pingoryx account.')],
  },
}

/** Marketing routes, in sitemap order. */
export const PUBLIC_PATHS = Object.keys(PUBLIC_PAGES)

/** Auth routes that are public and indexable. */
export const AUTH_PATHS = Object.keys(AUTH_PAGES)

/** Every page that is both prerendered and listed in sitemap.xml. */
export const INDEXABLE_PAGES: Record<string, PageMeta> = { ...PUBLIC_PAGES, ...AUTH_PAGES }
export const INDEXABLE_PATHS = Object.keys(INDEXABLE_PAGES)

/** Paths that must never be indexed or published in the sitemap. */
export const PRIVATE_PATHS = [
  '/dashboard',
  '/monitors',
  '/monitors/new',
  '/monitors/:id',
  '/incidents',
  '/analytics',
  '/status-pages',
  '/notifications',
  '/settings',
  '/onboarding',
  '/invite/:token',
  '/sso-callback',
] as const

export function canonicalUrl(path: string): string {
  return path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}`
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export interface MetaTag {
  attribute: 'name' | 'property'
  key: string
  content: string
}

/**
 * Every meta tag a public page needs, in one list. The prerender script and the
 * browser hook both read this list, so the static HTML and client-side head can
 * never disagree.
 */
export function metaTags(meta: PageMeta): MetaTag[] {
  const url = canonicalUrl(meta.path)
  const imageAlt = meta.imageAlt ?? OG_IMAGE_ALT
  return [
    { attribute: 'name', key: 'description', content: meta.description },
    { attribute: 'name', key: 'keywords', content: meta.keywords.join(', ') },
    { attribute: 'name', key: 'robots', content: ROBOTS_INDEX },
    { attribute: 'name', key: 'author', content: SITE_NAME },
    { attribute: 'property', key: 'og:type', content: 'website' },
    { attribute: 'property', key: 'og:site_name', content: SITE_NAME },
    { attribute: 'property', key: 'og:locale', content: 'en_US' },
    { attribute: 'property', key: 'og:title', content: meta.title },
    { attribute: 'property', key: 'og:description', content: meta.description },
    { attribute: 'property', key: 'og:url', content: url },
    { attribute: 'property', key: 'og:image', content: OG_IMAGE_URL },
    { attribute: 'property', key: 'og:image:type', content: 'image/png' },
    { attribute: 'property', key: 'og:image:width', content: '1200' },
    { attribute: 'property', key: 'og:image:height', content: '630' },
    { attribute: 'property', key: 'og:image:alt', content: imageAlt },
    { attribute: 'name', key: 'twitter:card', content: 'summary_large_image' },
    { attribute: 'name', key: 'twitter:title', content: meta.title },
    { attribute: 'name', key: 'twitter:description', content: meta.description },
    { attribute: 'name', key: 'twitter:image', content: OG_IMAGE_URL },
    { attribute: 'name', key: 'twitter:image:alt', content: imageAlt },
  ]
}

/**
 * Head markup for one public page. Used by the prerender script so the HTML that
 * crawlers receive already has the correct title, description and structured data.
 */
export function buildHeadTags(meta: PageMeta): string {
  const tags = [
    `<title>${escapeAttribute(meta.title)}</title>`,
    ...metaTags(meta).map(
      (tag) =>
        `<meta ${tag.attribute}="${tag.key}" content="${escapeAttribute(tag.content)}" />`,
    ),
    `<link rel="canonical" href="${canonicalUrl(meta.path)}" />`,
    `<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': meta.jsonLd,
    })}</script>`,
  ]
  return tags.join('\n    ')
}

/* ------------------------------------------------------------------ browser */

function upsertMeta(attribute: 'name' | 'property', key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`)
  if (!element) {
    element = document.createElement('meta')
    element.setAttribute(attribute, key)
    document.head.appendChild(element)
  }
  element.setAttribute('content', content)
}

function upsertCanonical(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!link) {
    link = document.createElement('link')
    link.rel = 'canonical'
    document.head.appendChild(link)
  }
  link.href = href
}

function upsertJsonLd(jsonLd: Record<string, unknown>[]) {
  const id = 'pingoryx-page-jsonld'
  let script = document.getElementById(id) as HTMLScriptElement | null
  if (!script) {
    script = document.createElement('script')
    script.id = id
    script.type = 'application/ld+json'
    document.head.appendChild(script)
  }
  script.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': jsonLd })
}

/** Apply a public page's metadata in the browser (client-side navigation). */
export function usePageMeta(path: string) {
  useEffect(() => {
    const meta = INDEXABLE_PAGES[path]
    if (!meta) return
    document.title = meta.title
    for (const tag of metaTags(meta)) {
      upsertMeta(tag.attribute, tag.key, tag.content)
    }
    upsertCanonical(canonicalUrl(path))
    upsertJsonLd(meta.jsonLd)
  }, [path])
}

/**
 * Keep a public page out of search results without blocking the crawler, so the
 * noindex directive can actually be read. Used for dynamic status pages.
 */
export function useNoIndex(title?: string) {
  useEffect(() => {
    if (title) document.title = title
    upsertMeta('name', 'robots', ROBOTS_NOINDEX)
    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    canonical?.remove()
    const jsonLd = document.getElementById('pingoryx-page-jsonld')
    jsonLd?.remove()
  }, [title])
}

/**
 * Keep authenticated screens out of search results. robots.txt already disallows
 * them; this covers a crawler that follows a direct link.
 */
export function usePrivatePage() {
  useEffect(() => {
    upsertMeta('name', 'robots', 'noindex, nofollow')
    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    canonical?.remove()
    const jsonLd = document.getElementById('pingoryx-page-jsonld')
    jsonLd?.remove()
  }, [])
}
