/**
 * Verify the SEO output in dist/ after a production build.
 *
 * This checks the files a crawler actually receives, not the source code:
 *  - every sitemap URL has HTML with a unique title, description, robots,
 *    canonical and Open Graph / Twitter tags,
 *  - no private route was prerendered,
 *  - sitemap.xml and robots.txt exist, use the same origin and agree,
 *  - the social image exists and the source is 1200x630.
 *
 * Run: npm run seo:verify (after npm run build)
 */

import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const distDir = path.join(root, 'dist')
const fileEnv = loadEnv(process.env.NODE_ENV || 'production', path.resolve(root, '..'), 'VITE_')
const siteUrl = (process.env.VITE_SITE_URL?.trim() || fileEnv.VITE_SITE_URL?.trim() || 'https://pingoryx.vercel.app').replace(
  /\/+$/,
  '',
)
const failures = []
const notes = []

if (!existsSync(distDir)) {
  console.error('dist/ does not exist. Run `npm run build` first.')
  process.exit(1)
}

const fail = (message) => failures.push(message)
const attr = (html, pattern) => {
  const match = html.match(pattern)
  return match ? match[1] : null
}
const routeFile = (routePath) =>
  routePath === '/'
    ? path.join(distDir, 'index.html')
    : path.join(distDir, routePath.slice(1), 'index.html')

const sitemapPath = path.join(distDir, 'sitemap.xml')
const robotsPath = path.join(distDir, 'robots.txt')
if (!existsSync(sitemapPath)) fail('dist/sitemap.xml is missing')
if (!existsSync(robotsPath)) fail('dist/robots.txt is missing')

const sitemap = existsSync(sitemapPath) ? await readFile(sitemapPath, 'utf8') : ''
const robots = existsSync(robotsPath) ? await readFile(robotsPath, 'utf8') : ''
const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1])

if (locations.length === 0) fail('sitemap.xml contains no <loc> entries')
if (new Set(locations).size !== locations.length) fail('sitemap.xml contains duplicate URLs')
if (/[?&]/.test(locations.join('\n'))) fail('sitemap.xml contains query parameters')

const privatePrefixes = [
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

const checked = []
for (const loc of locations) {
  if (!loc.startsWith(`${siteUrl}/`)) fail(`sitemap URL uses the wrong origin: ${loc}`)
  const routePath = new URL(loc).pathname.replace(/\/$/, '') || '/'
  for (const prefix of privatePrefixes) {
    if (routePath === prefix || routePath.startsWith(`${prefix}/`)) {
      fail(`private route in sitemap: ${loc}`)
    }
  }
  if (routePath === '/404' || routePath.startsWith('/status/')) {
    fail(`noindex page in sitemap: ${loc}`)
  }
  if (!existsSync(routeFile(routePath))) {
    fail(`sitemap URL has no generated HTML: ${routePath}`)
    continue
  }
  checked.push([routePath, loc])
}

if (!locations.some((loc) => new URL(loc).pathname === '/sign-in')) {
  fail('sitemap.xml does not list /sign-in')
}
if (!locations.some((loc) => new URL(loc).pathname === '/sign-up')) {
  fail('sitemap.xml does not list /sign-up')
}

if (!robots.includes(`Sitemap: ${siteUrl}/sitemap.xml`)) fail('robots.txt sitemap line is wrong')
if (/^Disallow: \/(sign-in|sign-up)\b/m.test(robots)) {
  fail('robots.txt blocks /sign-in or /sign-up, which are public indexable pages')
}
if (/^Disallow: \/assets/m.test(robots)) fail('robots.txt blocks build assets')
for (const prefix of privatePrefixes) {
  if (!robots.includes(`Disallow: ${prefix}`)) fail(`robots.txt does not disallow ${prefix}`)
}
if (!robots.includes('Allow: /status/')) fail('robots.txt blocks /status/, so its noindex cannot be read')

// Internal links must point at real routes. This catches a broken link long
// before a crawler does.
const knownRoutes = new Set(locations.map((loc) => new URL(loc).pathname.replace(/\/$/, '') || '/'))
const staticHref = /^\/(assets\/|og-image\.png|favicon|logo|icons\.svg|apple-touch-icon|pwa-|status\/)/

const titles = new Map()
const descriptions = new Map()
const requiredTags = [
  /<meta property="og:title" content="[^"]+"/,
  /<meta property="og:description" content="[^"]+"/,
  /<meta property="og:url" content="[^"]+"/,
  /<meta property="og:type" content="website"/,
  /<meta property="og:site_name" content="Pingoryx"/,
  /<meta property="og:locale" content="en_US"/,
  /<meta property="og:image" content="https:\/\/[^/"]+\/og-image\.png"/,
  /<meta property="og:image:type" content="image\/png"/,
  /<meta property="og:image:width" content="1200"/,
  /<meta property="og:image:height" content="630"/,
  /<meta property="og:image:alt" content="[^"]+"/,
  /<meta name="twitter:card" content="summary_large_image"/,
  /<meta name="twitter:title" content="[^"]+"/,
  /<meta name="twitter:description" content="[^"]+"/,
  /<meta name="twitter:image" content="https:\/\/[^/"]+\/og-image\.png"/,
  /<meta name="twitter:image:alt" content="[^"]+"/,
]

for (const [routePath, loc] of checked) {
  const html = await readFile(routeFile(routePath), 'utf8')
  const body = html.split('<div id="root">')[1] ?? ''
  const title = attr(html, /<title>([^<]+)<\/title>/)
  const description = attr(html, /<meta name="description" content="([^"]+)"/)
  const robotsTag = attr(html, /<meta name="robots" content="([^"]+)"/)
  const canonical = attr(html, /<link rel="canonical" href="([^"]+)"/)

  if (!title) fail(`${routePath}: missing title`)
  if (!description) fail(`${routePath}: missing description`)
  if (!canonical) fail(`${routePath}: missing canonical`)
  if (canonical && canonical !== loc) fail(`${routePath}: canonical ${canonical} does not match ${loc}`)
  if ((html.match(/<link rel="canonical"/g) ?? []).length !== 1) {
    fail(`${routePath}: expected exactly one canonical`)
  }
  if (!robotsTag || !robotsTag.startsWith('index')) fail(`${routePath}: not indexable (${robotsTag})`)
  for (const pattern of requiredTags) {
    if (!pattern.test(html)) fail(`${routePath}: missing tag ${pattern}`)
  }

  for (const match of html.matchAll(/href="(\/[^"?#]*)"/g)) {
    const href = match[1].replace(/\/$/, '') || '/'
    if (staticHref.test(match[1])) continue
    if (!knownRoutes.has(href)) fail(`${routePath}: broken internal link ${match[1]}`)
  }

  const h1Count = (body.match(/<h1[\s>]/g) ?? []).length
  if (h1Count > 1) fail(`${routePath}: ${h1Count} h1 tags`)
  if (h1Count === 0) notes.push(`${routePath}: no h1 in the prerendered body`)

  const jsonLd = attr(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/)
  if (!jsonLd) fail(`${routePath}: missing JSON-LD`)
  else {
    try {
      const parsed = JSON.parse(jsonLd)
      if (parsed['@context'] !== 'https://schema.org' || !Array.isArray(parsed['@graph'])) {
        fail(`${routePath}: JSON-LD shape is wrong`)
      }
    } catch {
      fail(`${routePath}: JSON-LD is not valid JSON`)
    }
  }

  if (title) {
    if (titles.has(title)) fail(`duplicate title on ${routePath} and ${titles.get(title)}`)
    titles.set(title, routePath)
  }
  if (description) {
    if (descriptions.has(description)) {
      fail(`duplicate description on ${routePath} and ${descriptions.get(description)}`)
    }
    descriptions.set(description, routePath)
  }
}

for (const prefix of privatePrefixes) {
  if (existsSync(path.join(distDir, prefix.slice(1), 'index.html'))) {
    fail(`private route was prerendered: ${prefix}`)
  }
}

const ogPath = path.join(distDir, 'og-image.png')
if (!existsSync(ogPath)) fail('dist/og-image.png is missing')
else {
  const size = await stat(ogPath)
  if (size.size < 20_000) fail('dist/og-image.png is suspiciously small')
  const svg = await readFile(path.join(root, 'scripts/og-image.svg'), 'utf8')
  if (!svg.includes('width="1200" height="630"')) fail('og-image.svg is not 1200x630')
}

console.log(`Checked ${checked.length} sitemap URLs in ${distDir}`)
for (const note of notes) console.log(`note: ${note}`)
if (failures.length > 0) {
  console.error(`\n${failures.length} SEO problem(s):`)
  for (const failure of failures) console.error(` - ${failure}`)
  process.exit(1)
}
console.log('SEO output is valid.')
