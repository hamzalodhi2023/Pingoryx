import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth, useSignIn } from '@clerk/react'
import { Button, Field, Input } from '../components/ui'
import { GithubIcon, GoogleIcon } from '../components/BrandIcons'
import Logo from '../components/Logo'
import { clerkErrorMessage } from '../lib/files'
import { usePageMeta } from '../lib/seo'

type Mode = 'password' | 'reset-request' | 'reset-code' | 'reset-password'

export default function SignInPage() {
  const { isSignedIn, isLoaded: authLoaded } = useAuth()
  const { signIn } = useSignIn()
  const navigate = useNavigate()
  usePageMeta('/sign-in')

  const [mode, setMode] = useState<Mode>('password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  if (authLoaded && isSignedIn) return <Navigate to="/dashboard" replace />

  /** Complete the attempt once Clerk reports a finished sign-in. */
  const finalize = async (): Promise<boolean> => {
    if (signIn.status !== 'complete') return false
    const result = await signIn.finalize()
    if (result.error) {
      setError(clerkErrorMessage(result.error))
      return true
    }
    navigate('/dashboard', { replace: true })
    return true
  }

  const submitPassword = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!email.trim() || !password) {
      setError('Enter your email address and password.')
      return
    }
    setPending(true)
    try {
      const result = await signIn.password({ identifier: email.trim(), password })
      if (result.error) {
        setError(clerkErrorMessage(result.error))
        return
      }
      if (await finalize()) return
      if (signIn.status === 'needs_second_factor') {
        setError(
          'This account requires a second factor. Enable the email-code or authenticator factor in the Clerk dashboard to finish signing in.',
        )
      } else {
        setError('This account could not be signed in. Check your details and try again.')
      }
    } catch (signInError) {
      setError(clerkErrorMessage(signInError))
    } finally {
      setPending(false)
    }
  }

  const requestReset = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!email.trim()) {
      setError('Enter the email address for your account.')
      return
    }
    setPending(true)
    try {
      const created = await signIn.create({ identifier: email.trim() })
      if (created.error) {
        setError(clerkErrorMessage(created.error))
        return
      }
      const sent = await signIn.resetPasswordEmailCode.sendCode()
      if (sent.error) {
        setError(clerkErrorMessage(sent.error))
        return
      }
      setMode('reset-code')
    } catch (resetError) {
      setError(clerkErrorMessage(resetError))
    } finally {
      setPending(false)
    }
  }

  const verifyResetCode = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    if (code.trim().length < 4) {
      setError('Enter the code from your email.')
      return
    }
    setPending(true)
    try {
      const result = await signIn.resetPasswordEmailCode.verifyCode({ code: code.trim() })
      if (result.error) {
        setError(clerkErrorMessage(result.error))
        return
      }
      setMode('reset-password')
    } catch (verifyError) {
      setError(clerkErrorMessage(verifyError))
    } finally {
      setPending(false)
    }
  }

  const submitNewPassword = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    if (newPassword.length < 8) {
      setError('Use at least 8 characters.')
      return
    }
    setPending(true)
    try {
      const result = await signIn.resetPasswordEmailCode.submitPassword({ password: newPassword })
      if (result.error) {
        setError(clerkErrorMessage(result.error))
        return
      }
      if (await finalize()) return
      setMode('password')
      setPassword('')
      setNotice('Password updated. Sign in with your new password.')
    } catch (resetError) {
      setError(clerkErrorMessage(resetError))
    } finally {
      setPending(false)
    }
  }

  const oauth = async (strategy: 'oauth_google' | 'oauth_github') => {
    setError(null)
    setPending(true)
    try {
      const result = await signIn.sso({
        strategy,
        redirectUrl: `${window.location.origin}/dashboard`,
        redirectCallbackUrl: `${window.location.origin}/sso-callback`,
      })
      if (result.error) setError(clerkErrorMessage(result.error))
    } catch (oauthError) {
      setError(clerkErrorMessage(oauthError))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md">
        <Link
          to="/"
          className="mb-6 flex items-center justify-center gap-2 text-lg font-semibold text-ink"
          aria-label="Pingoryx home"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 text-accent">
            <Logo variant="icon" size={18} dark={false} />
          </span>
          Pingoryx
        </Link>

        <div className="rounded-xl border border-edge bg-panel p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-ink">
            {mode === 'password' ? 'Sign in to Pingoryx' : 'Reset your password'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {mode === 'password'
              ? 'Welcome back. Enter your credentials to continue.'
              : mode === 'reset-request'
                ? 'We will email you a verification code.'
                : mode === 'reset-code'
                  ? `Enter the code sent to ${email}.`
                  : 'Choose a new password for your account.'}
          </p>

          {mode === 'password' ? (
            <form onSubmit={submitPassword} className="mt-6 space-y-4" noValidate>
              <Field label="Email address" htmlFor="signin-email" required>
                <Input
                  id="signin-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </Field>
              <Field label="Password" htmlFor="signin-password" required>
                <Input
                  id="signin-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setError(null)
                    setNotice(null)
                    setMode('reset-request')
                  }}
                  className="text-sm font-medium text-accent hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              {notice ? (
                <p className="rounded-lg border border-success/30 bg-success/5 p-3 text-sm text-success" role="status">
                  {notice}
                </p>
              ) : null}

              {error ? (
                <p className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger" role="alert">
                  {error}
                </p>
              ) : null}

              <Button type="submit" className="w-full" loading={pending} disabled={!authLoaded}>
                Sign in
              </Button>

              <div className="my-2 flex items-center gap-3">
                <span className="h-px flex-1 bg-edge" />
                <span className="text-xs uppercase tracking-wide text-faint">or</span>
                <span className="h-px flex-1 bg-edge" />
              </div>

              <div className="grid grid-cols-1 gap-3">
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => void oauth('oauth_google')}
                  disabled={pending}
                >
                  <GoogleIcon size={18} /> Continue with Google
                </Button>
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => void oauth('oauth_github')}
                  disabled={pending}
                >
                  <GithubIcon size={18} /> Continue with GitHub
                </Button>
              </div>
            </form>
          ) : null}

          {mode === 'reset-request' ? (
            <form onSubmit={requestReset} className="mt-6 space-y-4" noValidate>
              <Field label="Email address" htmlFor="reset-email" required>
                <Input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </Field>
              {error ? (
                <p className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger" role="alert">
                  {error}
                </p>
              ) : null}
              <Button type="submit" className="w-full" loading={pending}>
                Send reset code
              </Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => setMode('password')}>
                Back to sign in
              </Button>
            </form>
          ) : null}

          {mode === 'reset-code' ? (
            <form onSubmit={verifyResetCode} className="mt-6 space-y-4" noValidate>
              <Field label="Verification code" htmlFor="reset-code" required>
                <Input
                  id="reset-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                />
              </Field>
              {error ? (
                <p className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger" role="alert">
                  {error}
                </p>
              ) : null}
              <Button type="submit" className="w-full" loading={pending}>
                Verify code
              </Button>
            </form>
          ) : null}

          {mode === 'reset-password' ? (
            <form onSubmit={submitNewPassword} className="mt-6 space-y-4" noValidate>
              <Field label="New password" htmlFor="new-password" required hint="At least 8 characters.">
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
              </Field>
              {error ? (
                <p className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger" role="alert">
                  {error}
                </p>
              ) : null}
              <Button type="submit" className="w-full" loading={pending}>
                Update password
              </Button>
            </form>
          ) : null}

          <p className="mt-6 text-center text-sm text-muted">
            Need an account?{' '}
            <Link to="/sign-up" className="font-medium text-accent hover:underline">
              Create one
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
