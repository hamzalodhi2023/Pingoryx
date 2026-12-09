import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth, useSignUp } from '@clerk/react'
import { Loader2 } from 'lucide-react'
import { Button, Field, Input } from '../components/ui'
import { GithubIcon, GoogleIcon } from '../components/BrandIcons'
import Logo from '../components/Logo'
import { clerkErrorMessage } from '../lib/files'
import { usePageMeta } from '../lib/seo'

type Step = 'form' | 'verify'

export default function SignUpPage() {
  const { isSignedIn, isLoaded: authLoaded } = useAuth()
  const { signUp } = useSignUp()
  const navigate = useNavigate()
  usePageMeta('/sign-up')

  const [step, setStep] = useState<Step>('form')
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    confirmPassword: '',
  })
  const [code, setCode] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  if (authLoaded && isSignedIn) return <Navigate to="/dashboard" replace />

  const validate = () => {
    const next: Record<string, string> = {}
    if (form.firstName.trim().length < 1) next.firstName = 'First name is required.'
    if (form.lastName.trim().length < 1) next.lastName = 'Last name is required.'
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) next.email = 'Enter a valid email address.'
    if (form.password.length < 8) next.password = 'Use at least 8 characters.'
    if (form.password !== form.confirmPassword) next.confirmPassword = 'Passwords do not match.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  /** Finish the attempt once Clerk reports a completed sign-up. */
  const finalize = async (): Promise<boolean> => {
    if (signUp.status !== 'complete') return false
    const result = await signUp.finalize()
    if (result.error) {
      setFormError(clerkErrorMessage(result.error))
      return true
    }
    navigate('/onboarding', { replace: true })
    return true
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setFormError(null)
    if (!validate()) return

    setPending(true)
    try {
      const result = await signUp.password({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        emailAddress: form.email.trim(),
        password: form.password,
      })
      if (result.error) {
        setFormError(clerkErrorMessage(result.error))
        return
      }

      if (await finalize()) return

      if (signUp.unverifiedFields.includes('email_address')) {
        const sent = await signUp.verifications.sendEmailCode()
        if (sent.error) {
          setFormError(clerkErrorMessage(sent.error))
          return
        }
        setStep('verify')
        return
      }

      setFormError('Your account needs additional details. Please contact support if this keeps happening.')
    } catch (error) {
      setFormError(clerkErrorMessage(error))
    } finally {
      setPending(false)
    }
  }

  const handleVerify = async (event: React.FormEvent) => {
    event.preventDefault()
    setFormError(null)
    if (code.trim().length < 4) {
      setFormError('Enter the verification code from your email.')
      return
    }
    setPending(true)
    try {
      const result = await signUp.verifications.verifyEmailCode({ code: code.trim() })
      if (result.error) {
        setFormError(clerkErrorMessage(result.error))
        return
      }
      if (await finalize()) return
      setFormError('That code did not work. Check the email and try again.')
    } catch (error) {
      setFormError(clerkErrorMessage(error))
    } finally {
      setPending(false)
    }
  }

  const oauth = async (strategy: 'oauth_google' | 'oauth_github') => {
    setFormError(null)
    setPending(true)
    try {
      const result = await signUp.sso({
        strategy,
        redirectUrl: `${window.location.origin}/onboarding`,
        redirectCallbackUrl: `${window.location.origin}/sso-callback`,
      })
      if (result.error) setFormError(clerkErrorMessage(result.error))
    } catch (error) {
      setFormError(clerkErrorMessage(error))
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
          <h1 className="text-xl font-semibold text-ink">Create your account</h1>
          <p className="mt-1 text-sm text-muted">
            Monitor uptime, latency and incidents for all of your APIs.
          </p>

          {step === 'form' ? (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="First name" htmlFor="firstName" required error={errors.firstName}>
                  <Input
                    id="firstName"
                    autoComplete="given-name"
                    value={form.firstName}
                    onChange={(event) => setForm({ ...form, firstName: event.target.value })}
                    aria-invalid={Boolean(errors.firstName)}
                  />
                </Field>
                <Field label="Last name" htmlFor="lastName" required error={errors.lastName}>
                  <Input
                    id="lastName"
                    autoComplete="family-name"
                    value={form.lastName}
                    onChange={(event) => setForm({ ...form, lastName: event.target.value })}
                    aria-invalid={Boolean(errors.lastName)}
                  />
                </Field>
              </div>

              <Field label="Email address" htmlFor="email" required error={errors.email}>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  aria-invalid={Boolean(errors.email)}
                />
              </Field>

              <Field
                label="Password"
                htmlFor="password"
                required
                error={errors.password}
                hint="At least 8 characters."
              >
                <Input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(event) => setForm({ ...form, password: event.target.value })}
                  aria-invalid={Boolean(errors.password)}
                />
              </Field>

              <Field
                label="Confirm password"
                htmlFor="confirmPassword"
                required
                error={errors.confirmPassword}
              >
                <Input
                  id="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  value={form.confirmPassword}
                  onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })}
                  aria-invalid={Boolean(errors.confirmPassword)}
                />
              </Field>

              {/* Clerk mounts bot protection here when enabled for the instance. */}
              <div id="clerk-captcha" />

              {formError ? (
                <p className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger" role="alert">
                  {formError}
                </p>
              ) : null}

              <Button type="submit" className="w-full" loading={pending} disabled={!authLoaded}>
                Create account
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerify} className="mt-6 space-y-4" noValidate>
              <p className="text-sm text-muted">
                We sent a verification code to <strong className="text-ink">{form.email}</strong>.
              </p>
              <Field label="Verification code" htmlFor="code" required>
                <Input
                  id="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="123456"
                />
              </Field>

              {formError ? (
                <p className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger" role="alert">
                  {formError}
                </p>
              ) : null}

              <Button type="submit" className="w-full" loading={pending}>
                Verify email
              </Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => setStep('form')}>
                Back
              </Button>
            </form>
          )}

          <div className="my-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-edge" />
            <span className="text-xs uppercase tracking-wide text-faint">or continue with</span>
            <span className="h-px flex-1 bg-edge" />
          </div>

          <div className="grid grid-cols-1 gap-3">
            <Button
              variant="secondary"
              onClick={() => void oauth('oauth_google')}
              type="button"
              disabled={pending}
            >
              <GoogleIcon size={18} /> Continue with Google
            </Button>
            <Button
              variant="secondary"
              onClick={() => void oauth('oauth_github')}
              type="button"
              disabled={pending}
            >
              <GithubIcon size={18} /> Continue with GitHub
            </Button>
          </div>

          <p className="mt-6 text-center text-sm text-muted">
            Already have an account?{' '}
            <Link to="/sign-in" className="font-medium text-accent hover:underline">
              Sign in
            </Link>
          </p>
        </div>

        {!authLoaded ? (
          <p className="mt-4 flex items-center justify-center gap-2 text-xs text-muted">
            <Loader2 size={12} className="animate-spin" /> Loading sign-up…
          </p>
        ) : null}
      </div>
    </div>
  )
}
