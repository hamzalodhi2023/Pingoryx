import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ClerkProvider } from '@clerk/react'
import { Settings } from 'lucide-react'
import App from './App.tsx'
import './index.css'
import { ThemeProvider } from './context/ThemeContext'
import { AppProvider } from './context/AppContext'
import { LiveDataProvider } from './context/LiveDataContext'

const clerkPublishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY

function SetupScreen({ title, body, hint }: { title: string; body: string; hint: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div className="w-full max-w-md rounded-xl border border-edge bg-panel p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-accent/10 text-accent">
          <Settings size={22} aria-hidden />
        </div>
        <h1 className="text-lg font-semibold text-ink">{title}</h1>
        <p className="mt-2 text-sm text-muted">{body}</p>
        <pre className="mt-4 overflow-x-auto rounded-lg bg-canvas p-3 text-left text-xs text-ink">{hint}</pre>
        <p className="mt-4 text-xs text-faint">
          Copy <code>frontend/.env.example</code> to <code>frontend/.env.local</code>, add your keys and restart the dev server.
        </p>
      </div>
    </div>
  )
}

const root = createRoot(document.getElementById('root')!)

root.render(
  <StrictMode>
    <ThemeProvider>
      {clerkPublishableKey ? (
        <ClerkProvider publishableKey={clerkPublishableKey} afterSignOutUrl="/">
          <AppProvider>
            <LiveDataProvider>
              <App />
            </LiveDataProvider>
          </AppProvider>
        </ClerkProvider>
      ) : (
        <SetupScreen
          title="Clerk is not configured"
          body="Authentication is required before Pingoryx can load workspaces and monitors."
          hint={'VITE_CLERK_PUBLISHABLE_KEY=pk_test_...'}
        />
      )}
    </ThemeProvider>
  </StrictMode>,
)
