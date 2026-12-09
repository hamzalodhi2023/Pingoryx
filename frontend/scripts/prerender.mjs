/**
 * Prerender the public pages after `vite build`.
 *
 * Why prerender instead of SSR: Pingoryx is a static Vite deployment on Vercel.
 * A full SSR server would need a paid/long-running host and would put the Clerk
 * and Supabase runtime on the critical path for a marketing page. Instead the
 * build renders the eight marketing pages with react-dom/server and writes real
 * static HTML for each route. Crawlers get complete HTML with correct metadata
 * on the first request; the client bundle then takes over for navigation.
 *
 * Sign-in and sign-up need a browser (Clerk), so only their head tags are
 * written into a static shell. The page body is rendered by the client.
 *
 * The script also writes /sitemap.xml and rewrites the robots.txt sitemap line
 * from the same route list, so a new public page can never be missing.
 */

import { execFileSync } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { loadEnv } from 'vite'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const distDir = path.join(root, 'dist')
const ssrDir = path.join(root, 'dist-ssr')

// Same resolution order as the app: an explicit build variable, then the
// repository-root .env.local that Vite also reads, then the verified domain.
const fileEnv = loadEnv(process.env.NODE_ENV || 'production', path.resolve(root, '..'), 'VITE_')
const siteUrl = (process.env.VITE_SITE_URL?.trim() || fileEnv.VITE_SITE_URL?.trim() || 'https://pingoryx.vercel.app').replace(
  /\/+$/,
  '',
)

const entry = pathToFileURL(path.join(ssrDir, 'entry-server.js')).href
const { renderRoute, PUBLIC_PATHS, INDEXABLE_PAGES, INDEXABLE_PATHS, buildHeadTags } =
  await import(entry)

const template = await readFile(path.join(distDir, 'index.html'), 'utf8')

if (!template.includes('<div id="root"></div>')) {
  throw new Error('dist/index.html is missing <div id="root"></div>; cannot prerender.')
}

function headOnlyHtml(routePath) {
  return template.replace(/<title>[\s\S]*?<\/title>/, buildHeadTags(INDEXABLE_PAGES[routePath]))
}

function pageHtml(routePath) {
  const body = renderRoute(routePath)
  return headOnlyHtml(routePath).replace('<div id="root"></div>', `<div id="root">${body}</div>`)
}

/** Write both URL shapes so any static host resolves the clean URL. */
async function writeRoute(routePath, html) {
  if (routePath === '/') {
    await writeFile(path.join(distDir, 'index.html'), html, 'utf8')
    return
  }
  const slug = routePath.slice(1)
  await writeFile(path.join(distDir, `${slug}.html`), html, 'utf8')
  const outDir = path.join(distDir, slug)
  await mkdir(outDir, { recursive: true })
  await writeFile(path.join(outDir, 'index.html'), html, 'utf8')
}

// 1. Marketing pages: full HTML.
const CONTENT_PATHS = PUBLIC_PATHS
for (const routePath of CONTENT_PATHS) {
  await writeRoute(routePath, pageHtml(routePath))
}

// 2. Sign-in and sign-up: metadata shell only. The form needs Clerk in a browser.
for (const routePath of INDEXABLE_PATHS.filter((entry) => !CONTENT_PATHS.includes(entry))) {
  await writeRoute(routePath, headOnlyHtml(routePath))
}

// 3. Sitemap. lastmod comes from the last git commit that touched the page
// source, so a date is only written when it is real. Without git history the
// tag is omitted instead of claiming the build date.
const PAGE_SOURCES = {
  '/': 'frontend/src/pages/public/HomePage.tsx',
  '/features': 'frontend/src/pages/public/FeaturesPage.tsx',
  '/about': 'frontend/src/pages/public/AboutPage.tsx',
  '/contact': 'frontend/src/pages/public/ContactPage.tsx',
  '/faq': 'frontend/src/pages/public/FaqPage.tsx',
  '/docs': 'frontend/src/pages/public/DocsPage.tsx',
  '/privacy': 'frontend/src/pages/public/PrivacyPage.tsx',
  '/terms': 'frontend/src/pages/public/TermsPage.tsx',
  '/sign-in': 'frontend/src/pages/SignInPage.tsx',
  '/sign-up': 'frontend/src/pages/SignUpPage.tsx',
}

function lastModified(routePath) {
  const file = PAGE_SOURCES[routePath]
  if (!file) return null
  try {
    const date = execFileSync('git', ['log', '-1', '--format=%cs', '--', file], {
      cwd: path.resolve(root, '..'),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null
  } catch {
    return null
  }
}

const urlEntries = INDEXABLE_PATHS.map((routePath) => {
  const meta = INDEXABLE_PAGES[routePath]
  const loc = routePath === '/' ? `${siteUrl}/` : `${siteUrl}${routePath}`
  const lastmod = lastModified(routePath)
  return [
    '  <url>',
    `    <loc>${loc}</loc>`,
    ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
    `    <changefreq>${meta.changeFrequency}</changefreq>`,
    `    <priority>${meta.priority}</priority>`,
    '  </url>',
  ].join('\n')
}).join('\n')

const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  urlEntries,
  '</urlset>',
  '',
].join('\n')

await writeFile(path.join(distDir, 'sitemap.xml'), sitemap, 'utf8')

// Keep the copied robots.txt pointing at the real origin when VITE_SITE_URL is set.
const robotsPath = path.join(distDir, 'robots.txt')
const robots = await readFile(robotsPath, 'utf8')
await writeFile(
  robotsPath,
  robots.replace(/^Sitemap: .*$/m, `Sitemap: ${siteUrl}/sitemap.xml`),
  'utf8',
)

// The SSR bundle is a build artefact only.
await rm(ssrDir, { recursive: true, force: true })

console.log(
  `Prerendered ${CONTENT_PATHS.length} content pages, ${INDEXABLE_PATHS.length - CONTENT_PATHS.length} metadata shells and wrote dist/sitemap.xml`,
)
