/**
 * Public website: routes, metadata, structured data and crawl rules.
 *
 * These tests guard the parts of SEO that are easy to break silently: a route
 * that exists in the app but not in the sitemap, a duplicated title, a private
 * dashboard route leaking into the sitemap, a public page that is blocked by
 * robots.txt, or a wrong contact address.
 */

import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import {
  AUTH_PAGES,
  AUTH_PATHS,
  CONTACT_EMAIL,
  FAQ_ITEMS,
  GITHUB_URL,
  INDEXABLE_PAGES,
  INDEXABLE_PATHS,
  LINKEDIN_URL,
  PORTFOLIO_URL,
  PRIVATE_PATHS as SEO_PRIVATE_PATHS,
  PUBLIC_PAGES,
  PUBLIC_PATHS,
  SITE_URL,
  buildHeadTags,
  canonicalUrl,
  metaTags,
} from '../../frontend/src/lib/seo'

const repoRoot = path.resolve(__dirname, '../..')

function read(relativePath: string): string {
  return readFileSync(path.join(repoRoot, relativePath), 'utf8')
}

const EXPECTED_PATHS = [
  '/',
  '/features',
  '/about',
  '/contact',
  '/faq',
  '/docs',
  '/privacy',
  '/terms',
]

/** Routes behind Clerk authentication. Never indexable, never in the sitemap. */
const PRIVATE_PATHS = [
  '/dashboard',
  '/monitors',
  '/incidents',
  '/analytics',
  '/status-pages',
  '/notifications',
  '/settings',
  '/onboarding',
  '/invite',
  '/sso-callback',
]

/** Public but intentionally kept out of search results. */
const NOINDEX_PATHS = ['/status/', '/404']

describe('route inventory', () => {
  it('defines exactly the requested marketing pages', () => {
    expect(PUBLIC_PATHS).toEqual(EXPECTED_PATHS)
  })

  it('treats sign-in and sign-up as indexable public pages', () => {
    expect(AUTH_PATHS).toEqual(['/sign-in', '/sign-up'])
    expect(INDEXABLE_PATHS).toEqual([...PUBLIC_PATHS, ...AUTH_PATHS])
    for (const routePath of AUTH_PATHS) {
      expect(AUTH_PAGES[routePath].title.length).toBeGreaterThan(20)
      expect(AUTH_PAGES[routePath].description.length).toBeGreaterThan(70)
    }
  })

  it('classifies every route in App.tsx', () => {
    const app = read('frontend/src/App.tsx')
    const routes = [...app.matchAll(/<Route path="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((routePath) => routePath !== '*')
      .map((routePath) => routePath.replace(/\/\*$/, '').replace(/\/:.*$/, ''))

    expect(routes.length).toBeGreaterThan(15)
    for (const routePath of new Set(routes)) {
      const isPrivate = PRIVATE_PATHS.some(
        (prefix) => routePath === prefix || routePath.startsWith(`${prefix}/`),
      )
      const classified =
        INDEXABLE_PATHS.includes(routePath) || isPrivate || routePath === '/status' || routePath === '/404'
      expect(classified, `unclassified route ${routePath}`).toBe(true)
    }
  })

  it('does not create pricing, blog or dynamic slug pages', () => {
    for (const forbidden of ['/pricing', '/blog', '/posts']) {
      expect(PUBLIC_PATHS).not.toContain(forbidden)
    }
    const app = read('frontend/src/App.tsx')
    expect(app).not.toMatch(/path="\/pricing"/)
    expect(app).not.toMatch(/path="\/blog/)
  })

  it('registers a React route and a prerender entry for every indexable page', () => {
    const app = read('frontend/src/App.tsx')
    const entry = read('frontend/src/prerender/entry-server.tsx')
    for (const routePath of PUBLIC_PATHS) {
      expect(app).toContain(`path="${routePath}"`)
      expect(entry).toContain(`'${routePath}'`)
    }
    for (const routePath of AUTH_PATHS) {
      expect(app).toContain(`path="${routePath}/*"`)
    }
  })

  it('keeps every public route outside the protected wrapper', () => {
    const app = read('frontend/src/App.tsx')
    for (const routePath of [...PUBLIC_PATHS, ...AUTH_PATHS]) {
      const line = app.split('\n').find((entry) => entry.includes(`path="${routePath}`))
      expect(line, `route line for ${routePath}`).toBeDefined()
      expect(line).not.toContain('<Protected>')
    }
    // Dashboard pages must stay behind authentication.
    expect(app.split('\n').filter((line) => line.includes('<Protected>')).length).toBe(9)
  })
})

describe('page metadata', () => {
  it('has a unique title and description for every indexable page', () => {
    const titles = INDEXABLE_PATHS.map((routePath) => INDEXABLE_PAGES[routePath].title)
    const descriptions = INDEXABLE_PATHS.map((routePath) => INDEXABLE_PAGES[routePath].description)
    expect(new Set(titles).size).toBe(titles.length)
    expect(new Set(descriptions).size).toBe(descriptions.length)
  })

  it('keeps titles and descriptions within useful search-result lengths', () => {
    for (const routePath of INDEXABLE_PATHS) {
      const page = INDEXABLE_PAGES[routePath]
      expect(page.title.length).toBeGreaterThanOrEqual(20)
      expect(page.title.length).toBeLessThanOrEqual(70)
      expect(page.description.length).toBeGreaterThanOrEqual(70)
      expect(page.description.length).toBeLessThanOrEqual(165)
    }
  })

  it('writes the full head set for every indexable page', () => {
    for (const routePath of INDEXABLE_PATHS) {
      const page = INDEXABLE_PAGES[routePath]
      const head = buildHeadTags(page)
      const keys = new Set(metaTags(page).map((tag) => tag.key))

      for (const required of [
        'description',
        'robots',
        'og:type',
        'og:title',
        'og:description',
        'og:url',
        'og:site_name',
        'og:locale',
        'og:image',
        'og:image:alt',
        'og:image:width',
        'og:image:height',
        'twitter:card',
        'twitter:title',
        'twitter:description',
        'twitter:image',
        'twitter:image:alt',
      ]) {
        expect(keys.has(required), `${routePath} is missing ${required}`).toBe(true)
      }

      expect(head).toContain(`<link rel="canonical" href="${canonicalUrl(routePath)}" />`)
      expect(head).toContain(`<meta property="og:title" content="${page.title}" />`)
      expect(head).toContain(`<meta property="og:description" content="${page.description}" />`)
      expect(head).toContain('<meta name="twitter:card" content="summary_large_image" />')
      expect(head).toContain('<meta property="og:image:width" content="1200" />')
      expect(head).toContain('<meta property="og:image:height" content="630" />')
      expect(head.match(/<title>/g)).toHaveLength(1)
      expect(head).not.toContain('content=""')
    }
  })

  it('marks the sitemap pages as indexable', () => {
    for (const routePath of INDEXABLE_PATHS) {
      const head = buildHeadTags(INDEXABLE_PAGES[routePath])
      expect(head).toContain('<meta name="robots" content="index, follow')
      expect(head).not.toContain('noindex')
    }
  })

  it('points the canonical URL at the configured origin', () => {
    expect(canonicalUrl('/')).toBe(`${SITE_URL}/`)
    expect(canonicalUrl('/features')).toBe(`${SITE_URL}/features`)
    expect(SITE_URL.endsWith('/')).toBe(false)
  })

  it('escapes quotes so metadata cannot break the document', () => {
    const head = buildHeadTags({
      ...PUBLIC_PAGES['/'],
      title: 'A "quoted" title',
      description: 'A "quoted" description',
    })
    expect(head).toContain('&quot;')
    expect(head).not.toContain('content="A "quoted"')
  })
})

describe('structured data', () => {
  function graphFor(routePath: string): Array<Record<string, unknown>> {
    const head = buildHeadTags(INDEXABLE_PAGES[routePath])
    const match = head.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)
    expect(match).not.toBeNull()
    const parsed = JSON.parse(match![1]) as { '@graph': Array<Record<string, unknown>> }
    return parsed['@graph']
  }

  it('describes the organisation, website and application on the homepage', () => {
    const types = graphFor('/').map((node) => node['@type'])
    expect(types).toContain('Organization')
    expect(types).toContain('WebSite')
    expect(types).toContain('SoftwareApplication')
  })

  it('adds a breadcrumb trail to every marketing page below the homepage', () => {
    for (const routePath of PUBLIC_PATHS.filter((entry) => entry !== '/')) {
      expect(graphFor(routePath).map((node) => node['@type'])).toContain('BreadcrumbList')
    }
  })

  it('describes every page with a WebPage node of its own URL', () => {
    for (const routePath of INDEXABLE_PATHS) {
      const page = graphFor(routePath).find((node) => node['@type'] === 'WebPage' || node['@type'] === 'AboutPage' || node['@type'] === 'ContactPage')
      expect(page, `${routePath} WebPage node`).toBeDefined()
      expect(String(page!['@id'])).toContain(`${SITE_URL}${routePath}`)
    }
  })

  it('publishes the FAQ as FAQPage questions', () => {
    const faq = graphFor('/faq').find((node) => node['@type'] === 'FAQPage')
    expect(faq).toBeDefined()
    const questions = (faq as { mainEntity: unknown[] }).mainEntity
    expect(questions).toHaveLength(FAQ_ITEMS.length)
  })

  it('does not invent ratings, reviews or statistics', () => {
    for (const routePath of INDEXABLE_PATHS) {
      const json = JSON.stringify(graphFor(routePath))
      expect(json).not.toContain('aggregateRating')
      expect(json).not.toContain('reviewCount')
      expect(json).not.toContain('ratingValue')
    }
  })

  it('uses the contact and profile URLs that belong to this project', () => {
    expect(CONTACT_EMAIL).toBe('hamzalodhi2023@gmail.com')
    expect(GITHUB_URL).toBe('https://github.com/hamzalodhi2023')
    expect(LINKEDIN_URL).toBe('https://www.linkedin.com/in/hamzakhanlodhi')
    expect(PORTFOLIO_URL).toBe('https://hamza-khan-lodhi.netlify.app')

    const contact = read('frontend/src/pages/public/ContactPage.tsx')
    expect(contact).not.toMatch(/your-email|placeholder|example\.com/i)
    expect(contact).toContain('target="_blank"')
    expect(contact).toContain('rel="noopener noreferrer"')
  })
})

describe('semantic structure', () => {
  it('gives each marketing page exactly one h1', () => {
    const pages = [
      'HomePage',
      'FeaturesPage',
      'AboutPage',
      'ContactPage',
      'FaqPage',
      'DocsPage',
      'PrivacyPage',
      'TermsPage',
    ]
    const countH1 = (source: string) => (source.match(/<h1[\s>]/g) ?? []).length

    // Pages that delegate their hero to <PageHero> must not add a second h1.
    const hero = read('frontend/src/components/marketing/blocks.tsx')
    const heroStart = hero.indexOf('export function PageHero')
    const heroSource = hero.slice(heroStart, hero.indexOf('export function Section'))
    expect(countH1(heroSource)).toBe(1)

    for (const page of pages) {
      const source = read(`frontend/src/pages/public/${page}.tsx`)
      const ownH1 = countH1(source)
      const usesHero = source.includes('<PageHero')
      expect(ownH1, `${page} h1 count`).toBe(usesHero ? 0 : 1)
      expect(usesHero || page === 'HomePage', `${page} uses a hero`).toBe(true)
    }
  })

  it('gives sign-in, sign-up and the error page one h1', () => {
    for (const file of [
      'frontend/src/pages/SignInPage.tsx',
      'frontend/src/pages/SignUpPage.tsx',
      'frontend/src/pages/NotFoundPage.tsx',
    ]) {
      const source = read(file)
      expect((source.match(/<h1[\s>]/g) ?? []).length, file).toBe(1)
    }
  })

  it('uses a description list, not a form, on the contact page', () => {
    const contact = read('frontend/src/pages/public/ContactPage.tsx')
    expect(contact).not.toContain('<form')
    expect(contact).not.toContain('onSubmit')
  })

  it('opens every external link in a new tab safely', () => {
    const files = [
      'frontend/src/components/marketing/PublicLayout.tsx',
      'frontend/src/pages/public/ContactPage.tsx',
      'frontend/src/pages/public/AboutPage.tsx',
    ]
    for (const file of files) {
      const source = read(file)
      const anchors = source.match(/<a\s[^>]*>/g) ?? []
      for (const anchor of anchors) {
        if (!anchor.includes('href={')) continue
        if (anchor.includes('mailto')) continue
        expect(anchor).toContain('target="_blank"')
        expect(anchor).toContain('rel="noopener noreferrer"')
      }
    }
  })

  it('links only to routes that exist', () => {
    const app = read('frontend/src/App.tsx')
    const knownRoutes = new Set([...INDEXABLE_PATHS, '/dashboard'])
    const layout = read('frontend/src/components/marketing/PublicLayout.tsx')
    const targets = [...layout.matchAll(/to="(\/[a-z-]*)"/g)].map((match) => match[1])
    expect(targets.length).toBeGreaterThan(5)
    for (const target of targets) {
      expect(knownRoutes.has(target), `unknown link target ${target}`).toBe(true)
      const registered = app.includes(`path="${target}"`) || app.includes(`path="${target}/*"`)
      expect(registered, `${target} is registered in App.tsx`).toBe(true)
    }
  })
})

describe('crawl rules and prerendering', () => {
  it('allows the public pages and blocks only private routes in robots.txt', () => {
    const robots = read('frontend/public/robots.txt')
    expect(robots).toContain('Allow: /')
    expect(robots).toContain('Allow: /sign-in')
    expect(robots).toContain('Allow: /sign-up')
    expect(robots).toContain('Allow: /status/')
    expect(robots).toContain('Sitemap: https://pingoryx.app/sitemap.xml')

    for (const routePath of PUBLIC_PATHS) {
      if (routePath !== '/') expect(robots).toContain(`Allow: ${routePath}`)
    }
    for (const privatePath of PRIVATE_PATHS) {
      expect(robots).toContain(`Disallow: ${privatePath}`)
    }
    // Sign-in and sign-up must never be disallowed.
    expect(robots).not.toMatch(/Disallow: \/sign-(in|up)/)
    // Rendering assets must stay crawlable.
    expect(robots).not.toMatch(/Disallow: \/(assets|\*\.js|\*\.css)/)
    // Private paths must not also be allowed.
    expect(robots).not.toContain('Allow: /dashboard')
  })

  it('keeps private and noindex routes out of the sitemap source', () => {
    for (const privatePath of [...PRIVATE_PATHS, ...SEO_PRIVATE_PATHS]) {
      expect(INDEXABLE_PATHS).not.toContain(privatePath)
    }
    for (const noindexPath of NOINDEX_PATHS) {
      expect(INDEXABLE_PATHS).not.toContain(noindexPath)
    }
    expect(INDEXABLE_PATHS.some((entry) => entry.startsWith('/status/'))).toBe(false)
    expect(INDEXABLE_PATHS).not.toContain('/404')
  })

  it('builds sitemap.xml from the indexable routes, with real dates only', () => {
    const script = read('frontend/scripts/prerender.mjs')
    expect(script).toContain('INDEXABLE_PATHS')
    expect(script).toContain("path.join(distDir, 'sitemap.xml')")
    expect(script).toContain('lastModified')
    expect(script).toContain("execFileSync('git'")
    expect(script).not.toContain('/dashboard')
  })

  it('prerenders one HTML file per public route and a metadata shell for auth', () => {
    const script = read('frontend/scripts/prerender.mjs')
    expect(script).toContain('renderRoute(routePath)')
    expect(script).toContain("path.join(outDir, 'index.html')")
    expect(script).toContain('headOnlyHtml')
  })

  it('runs the prerender step in the production build', () => {
    const pkg = JSON.parse(read('frontend/package.json')) as {
      scripts: Record<string, string>
    }
    expect(pkg.scripts.build).toContain('vite build')
    expect(pkg.scripts.build).toContain('--ssr')
    expect(pkg.scripts.build).toContain('prerender.mjs')
    expect(pkg.scripts['seo:verify']).toContain('seo-verify.mjs')
  })

  it('keeps the SPA fallback so direct navigation and refresh still work', () => {
    const vercel = JSON.parse(read('frontend/vercel.json')) as {
      rewrites: Array<{ source: string; destination: string }>
    }
    expect(vercel.rewrites).toContainEqual({ source: '/(.*)', destination: '/index.html' })
  })

  it('marks authenticated screens as noindex and nofollow', () => {
    const layout = read('frontend/src/components/layout/DashboardLayout.tsx')
    expect(layout).toContain('usePrivatePage()')
    const seo = read('frontend/src/lib/seo.ts')
    expect(seo).toContain("'noindex, nofollow'")
  })

  it('marks the public status page and the 404 page as noindex', () => {
    expect(read('frontend/src/pages/PublicStatusPage.tsx')).toContain('useNoIndex(')
    expect(read('frontend/src/pages/NotFoundPage.tsx')).toContain('useNoIndex(')
  })

  it('does not render private data on public pages', () => {
    for (const page of [
      'HomePage',
      'FeaturesPage',
      'AboutPage',
      'ContactPage',
      'FaqPage',
      'DocsPage',
      'PrivacyPage',
      'TermsPage',
    ]) {
      const source = read(`frontend/src/pages/public/${page}.tsx`)
      expect(source).not.toContain('useApp(')
      expect(source).not.toContain('supabase')
      expect(source).not.toContain('workspace_id')
    }
  })

  it('ships the social image at 1200x630', () => {
    const svg = read('frontend/scripts/og-image.svg')
    expect(svg).toContain('width="1200" height="630"')
    expect(svg).toContain('#27C5F5')
    expect(svg).toContain('pingoryx')
    expect(existsSync(path.join(repoRoot, 'frontend/public/og-image.png'))).toBe(true)
  })
})
