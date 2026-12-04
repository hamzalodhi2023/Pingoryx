import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ClerkProvider } from '@clerk/clerk-react'
import App from './App.tsx'
import './index.css'
import { isSupabaseConfigured } from './lib/supabase'

// Check if Clerk publishable key is available
const clerkPublishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY

// Check if Supabase is configured
const supabaseConfigured = isSupabaseConfigured()

// If Clerk publishable key is missing, render setup screen
if (!clerkPublishableKey) {
  // Simple setup component shown when Clerk key is missing
  const ClerkSetup = () => {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-xl border border-border p-8 shadow-lg text-center">
          <div className="w-16 h-16 bg-accent text-white rounded-full flex items-center justify-center text-xl font-bold mx-auto mb-4">
            🔑
          </div>
          <h2 className="text-2xl font-bold text-primary mb-4">Clerk Not Configured</h2>
          <p className="text-gray-600 mb-6">
            Connect your Clerk project to enable authentication.
          </p>
          <p className="text-gray-500 text-sm mb-8">
            Set VITE_CLERK_PUBLISHABLE_KEY environment variable to get started.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="w-full bg-accent text-white px-6 py-2 rounded-lg font-medium hover:bg-blue-600 transition-colors"
          >
            I'll add this later
          </button>
        </div>
      </div>
    )
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ClerkSetup />
    </StrictMode>,
  )
} else if (!supabaseConfigured) {
  // If Clerk key is available but Supabase is not configured,
  // render the Supabase setup screen (no ClerkProvider yet)
  const ClerkSetupNoAuth = () => {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-xl border border-border p-8 shadow-lg text-center">
          <div className="w-16 h-16 bg-accent text-white rounded-full flex items-center justify-center text-xl font-bold mx-auto mb-4">
            ⚙️
          </div>
          <h2 className="text-2xl font-bold text-primary mb-4">Supabase Not Configured</h2>
          <p className="text-gray-600 mb-6">
            Connect your Supabase project to enable full functionality.
          </p>
          <p className="text-gray-500 text-sm mb-8">
            Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY environment variables
            to get started.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="w-full bg-accent text-white px-6 py-2 rounded-lg font-medium hover:bg-blue-600 transition-colors"
          >
            I'll add these later
          </button>
        </div>
      </div>
    )
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ClerkSetupNoAuth />
    </StrictMode>,
  )
} else {
  // Both Clerk and Supabase are configured - render the app normally
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ClerkProvider publishableKey={clerkPublishableKey}>
        <App />
      </ClerkProvider>
    </StrictMode>,
  )
}