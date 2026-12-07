import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useApp, isSchemaMissing } from '../../context/AppContext'
import { isAuthVerificationError } from '../../lib/supabase'
import { ErrorBanner, Spinner } from '../ui'
import { Database, KeyRound } from 'lucide-react'

/**
 * Blocks workspace-scoped screens until the workspace list has loaded, and shows a
 * real configuration error instead of an empty fake dashboard when the database has
 * not been initialised or Supabase is not configured.
 */
export default function WorkspaceGate({ children }: { children: ReactNode }) {
  const { ready, error, configurationIssue, needsWorkspace } = useApp()

  if (configurationIssue) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <ErrorBanner title="Supabase is not configured" message={configurationIssue} />
      </div>
    )
  }

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <Spinner label="Loading your workspace" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="mx-auto max-w-2xl space-y-3 p-6">
        <ErrorBanner title="Could not load your workspaces" message={error} />
        {isAuthVerificationError(error) ? (
          <div className="rounded-xl border border-edge bg-panel p-5 text-sm text-muted">
            <p className="flex items-center gap-2 font-medium text-ink">
              <KeyRound size={16} /> Supabase rejected the Clerk session token
            </p>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>
                Clerk dashboard → <strong>Sessions → Customize session token</strong>: add the claim{' '}
                <code className="rounded bg-canvas px-1">{'{"role":"authenticated"}'}</code>.
              </li>
              <li>
                Supabase dashboard → <strong>Authentication → Sign In / Providers → Third-Party Auth</strong>{' '}
                → add <strong>Clerk</strong> with your Clerk domain (for example{' '}
                <code className="rounded bg-canvas px-1">&lt;instance&gt;.clerk.accounts.dev</code>, no{' '}
                <code className="rounded bg-canvas px-1">https://</code>).
              </li>
              <li>Reload this page after saving both settings.</li>
            </ol>
          </div>
        ) : null}
        {isSchemaMissing(error) ? (
          <div className="rounded-xl border border-edge bg-panel p-5 text-sm text-muted">
            <p className="flex items-center gap-2 font-medium text-ink">
              <Database size={16} /> Database schema not found
            </p>
            <p className="mt-2">
              Apply the migrations in <code className="rounded bg-canvas px-1">migrations/</code> to your
              Supabase project (SQL editor or <code className="rounded bg-canvas px-1">supabase db push</code>),
              then reload this page.
            </p>
          </div>
        ) : null}
      </div>
    )
  }

  if (needsWorkspace) {
    return <Navigate to="/onboarding" replace />
  }

  return <>{children}</>
}
