/**
 * Prerender the public pages after `vite build`.
 *
 * Why prerender instead of SSR: Pingoryx is a static Vite deployment on Vercel.
 * A full SSR server would need a paid/long-running host and would put the Clerk
 * and Supabase runtime on the critical path for a marketing page. Instead the
 * build renders the eight public pages with react-dom/server and writes real
 * static HTML for each route. Crawlers get complete HTML with correct metadata
 * on the first request; the client bundle then takes over for navigation.
 *
 * The script also writes /sitemap.xml from the same route list, so a new public
 * page can never be missing from the sitemap.
 */

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const distDir = path.join(root, 'dist')
const ssrDir = path.join(root, 'dist-ssr')
const siteUrl = (process.env.VITE_SITE_URL || 'https://pingoryx.app').replace(/\/+$/, '')

const entry = pathToFileURL(path.join(ssrDir, 'entry-server.js')).href
const { renderRoute, PUBLIC_PAGES, PUBLIC_PATHS, buildHeadTags } = await import(entry)

const template = await readFile(path.join(distDir, 'index.html'), 'utf8')

if (!template.includes('<div id="root"></div>')) {
  throw new Error('dist/index.html is missing <div id="root"></div>; cannot prerender.')
}

function pageHtml(route) {
  const body = renderRoute(route)
  return template
    .replace(/<title>[\s\S]*?<\/title>/, buildHeadTags(PUBLIC_PAGES[route]))
    .replace('<div id="root"></div>', `<div id="root">${body}</div>`)
}

for (const route of PUBLIC_PATHS) {
  if (route === '/') {
    await writeFile(path.join(distDir, 'index.html'), pageHtml(route), 'utf8')
    continue
  }
  const html = pageHtml(route)
  const slug = route.slice(1)
  // Write both forms so any static host resolves /features consistently: a flat
  // features.html (Vercel cleanUrls) and features/index.html (directory index).
  await writeFile(path.join(distDir, `${slug}.html`), html, 'utf8')
  const outDir = path.join(distDir, slug)
  await mkdir(outDir, { recursive: true })
  await writeFile(path.join(outDir, 'index.html'), html, 'utf8')
}

const lastmod = new Date().toISOString().slice(0, 10)
const urlEntries = PUBLIC_PATHS.map((route) => {
  const meta = PUBLIC_PAGES[route]
  const loc = route === '/' ? `${siteUrl}/` : `${siteUrl}${route}`
  return [
    '  <url>',
    `    <loc>${loc}</loc>`,
    `    <lastmod>${lastmod}</lastmod>`,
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

console.log(`Prerendered ${PUBLIC_PATHS.length} public pages and wrote dist/sitemap.xml`)
