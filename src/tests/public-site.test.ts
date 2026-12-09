/**
 * Public marketing site: routes, metadata, structured data and crawl rules.
 *
 * These tests guard the parts of SEO that are easy to break silently: a route
 * that exists in the app but not in the sitemap, a duplicated title, a private
 * dashboard route leaking into the sitemap, or a wrong contact address.
 */

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  CONTACT_EMAIL,
  FAQ_ITEMS,
  GITHUB_URL,
  LINKEDIN_URL,
  PORTFOLIO_URL,
  PUBLIC_PAGES,
  PUBLIC_PATHS,
  SITE_URL,
  buildHeadTags,
  canonicalUrl,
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
  '/sign-in',
  '/sign-up',
  '/sso-callback',
]

describe('public routes', () => {
  it('defines exactly the requested public pages', () => {
    expect(PUBLIC_PATHS).toEqual(EXPECTED_PATHS)
  })

  it('does not create pricing, blog or dynamic slug pages', () => {
    for (const forbidden of ['/pricing', '/blog', '/posts']) {
      expect(PUBLIC_PATHS).not.toContain(forbidden)
    }
    const app = read('frontend/src/App.tsx')
    expect(app).not.toMatch(/path="\/pricing"/)
    expect(app).not.toMatch(/path="\/blog/)
  })

  it('registers a React route and a prerender component for every public page', () => {
    const app = read('frontend/src/App.tsx')
    const entry = read('frontend/src/prerender/entry-server.tsx')
    for (const routePath of PUBLIC_PATHS) {
      expect(app).toContain(`path="${routePath}"`)
      expect(entry).toContain(`'${routePath}'`)
    }
  })

  it('keeps every public route outside the protected wrapper', () => {
    const app = read('frontend/src/App.tsx')
    for (const routePath of PUBLIC_PATHS) {
      const line = app.split('\n').find((entry) => entry.includes(`path="${routePath}"`))
      expect(line, `route line for ${routePath}`).toBeDefined()
      expect(line).not.toContain('<Protected>')
    }
    // Dashboard pages must stay behind authentication.
    expect(app.split('\n').filter((line) => line.includes('<Protected>')).length).toBe(9)
  })
})

describe('page metadata', () => {
  it('has a unique title and description for every page', () => {
    const titles = PUBLIC_PATHS.map((routePath) => PUBLIC_PAGES[routePath].title)
    const descriptions = PUBLIC_PATHS.map((routePath) => PUBLIC_PAGES[routePath].description)
    expect(new Set(titles).size).toBe(titles.length)
    expect(new Set(descriptions).size).toBe(descriptions.length)
  })

  it('keeps titles and descriptions within useful search-result lengths', () => {
    for (const routePath of PUBLIC_PATHS) {
      const page = PUBLIC_PAGES[routePath]
      expect(page.title.length).toBeGreaterThanOrEqual(20)
      expect(page.title.length).toBeLessThanOrEqual(70)
      expect(page.description.length).toBeGreaterThanOrEqual(70)
      expect(page.description.length).toBeLessThanOrEqual(165)
    }
  })

  it('writes canonical, Open Graph and Twitter tags for every page', () => {
    for (const routePath of PUBLIC_PATHS) {
      const page = PUBLIC_PAGES[routePath]
      const head = buildHeadTags(page)
      expect(head).toContain(`<link rel="canonical" href="${canonicalUrl(routePath)}" />`)
      expect(head).toContain(`<meta property="og:title" content="${page.title}" />`)
      expect(head).toContain(`<meta property="og:description" content="${page.description}" />`)
      expect(head).toContain('<meta property="og:image"')
      expect(head).toContain('<meta name="twitter:card" content="summary_large_image" />')
      expect(head).toContain('<meta name="twitter:title"')
      expect(head.match(/<title>/g)).toHaveLength(1)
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
    const head = buildHeadTags(PUBLIC_PAGES[routePath])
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

  it('adds a breadcrumb trail to every inner page', () => {
    for (const routePath of PUBLIC_PATHS.filter((entry) => entry !== '/')) {
      expect(graphFor(routePath).map((node) => node['@type'])).toContain('BreadcrumbList')
    }
  })

  it('publishes the FAQ as FAQPage questions', () => {
    const faq = graphFor('/faq').find((node) => node['@type'] === 'FAQPage')
    expect(faq).toBeDefined()
    const questions = (faq as { mainEntity: unknown[] }).mainEntity
    expect(questions).toHaveLength(FAQ_ITEMS.length)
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
  it('gives each public page exactly one h1', () => {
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
      expect(usesHero || page === 'HomePage', `${page} uses a hero` ).toBe(true)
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
    const knownRoutes = new Set([
      ...PUBLIC_PATHS,
      '/sign-in',
      '/sign-up',
      '/dashboard',
    ])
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
  it('disallows every private route in robots.txt', () => {
    const robots = read('frontend/public/robots.txt')
    for (const privatePath of PRIVATE_PATHS) {
      expect(robots).toContain(`Disallow: ${privatePath}`)
    }
    expect(robots).toContain('Disallow: /status/')
    expect(robots).toContain('Sitemap: https://pingoryx.app/sitemap.xml')
    expect(robots).toContain('Allow: /')
  })

  it('never lists a private route in the sitemap source', () => {
    for (const privatePath of PRIVATE_PATHS) {
      expect(PUBLIC_PATHS).not.toContain(privatePath)
    }
    expect(PUBLIC_PATHS.some((entry) => entry.startsWith('/status/'))).toBe(false)
  })

  it('prerenders one HTML file per public route and a sitemap', () => {
    const script = read('frontend/scripts/prerender.mjs')
    expect(script).toContain('renderRoute(route)')
    expect(script).toContain("path.join(outDir, 'index.html')")
    expect(script).toContain("'sitemap.xml'")
    expect(script).toContain('PUBLIC_PATHS')
    expect(script).not.toContain('/dashboard')
  })

  it('runs the prerender step in the production build', () => {
    const pkg = JSON.parse(read('frontend/package.json')) as {
      scripts: Record<string, string>
    }
    expect(pkg.scripts.build).toContain('vite build')
    expect(pkg.scripts.build).toContain('--ssr')
    expect(pkg.scripts.build).toContain('prerender.mjs')
  })

  it('keeps the SPA fallback so direct navigation and refresh still work', () => {
    const vercel = JSON.parse(read('frontend/vercel.json')) as {
      rewrites: Array<{ source: string; destination: string }>
    }
    expect(vercel.rewrites).toContainEqual({ source: '/(.*)', destination: '/index.html' })
  })

  it('marks authenticated screens as noindex', () => {
    const layout = read('frontend/src/components/layout/DashboardLayout.tsx')
    expect(layout).toContain('useNoIndex()')
    const seo = read('frontend/src/lib/seo.ts')
    expect(seo).toContain("noindex, nofollow")
  })

  it('does not render private data on public pages', () => {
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
    for (const page of pages) {
      const source = read(`frontend/src/pages/public/${page}.tsx`)
      expect(source).not.toContain('useApp(')
      expect(source).not.toContain('supabase')
      expect(source).not.toContain('workspace_id')
    }
  })
})
