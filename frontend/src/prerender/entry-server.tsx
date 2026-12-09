/* eslint-disable react/only-export-components -- this is a build-only SSR entry, not a component module */

/**
 * Build-time prerender entry.
 *
 * Only public marketing pages are imported here, so the SSR bundle never touches
 * Clerk, Supabase or any browser API. scripts/prerender.mjs renders each public
 * route to HTML and writes dist/<route>/index.html with its own head tags.
 */

import type { ComponentType } from 'react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { ThemeProvider } from '../context/ThemeContext'
import HomePage from '../pages/public/HomePage'
import FeaturesPage from '../pages/public/FeaturesPage'
import AboutPage from '../pages/public/AboutPage'
import ContactPage from '../pages/public/ContactPage'
import FaqPage from '../pages/public/FaqPage'
import DocsPage from '../pages/public/DocsPage'
import PrivacyPage from '../pages/public/PrivacyPage'
import TermsPage from '../pages/public/TermsPage'

const ROUTES: Record<string, ComponentType> = {
  '/': HomePage,
  '/features': FeaturesPage,
  '/about': AboutPage,
  '/contact': ContactPage,
  '/faq': FaqPage,
  '/docs': DocsPage,
  '/privacy': PrivacyPage,
  '/terms': TermsPage,
}

export function renderRoute(path: string): string {
  const Page = ROUTES[path]
  if (!Page) throw new Error(`No page component registered for ${path}`)
  return renderToString(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <Page />
      </MemoryRouter>
    </ThemeProvider>,
  )
}

export {
  PUBLIC_PAGES,
  PUBLIC_PATHS,
  AUTH_PAGES,
  AUTH_PATHS,
  INDEXABLE_PAGES,
  INDEXABLE_PATHS,
  PRIVATE_PATHS,
  buildHeadTags,
  metaTags,
  canonicalUrl,
  SITE_URL,
} from '../lib/seo'
