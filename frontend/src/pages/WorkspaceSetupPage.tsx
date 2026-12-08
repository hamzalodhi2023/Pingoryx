import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Building2, ImagePlus, User } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { Button, Card, Field, Input, Textarea, cx } from '../components/ui'
import { fileToDataUrl } from '../lib/files'
import type { WorkspaceKind } from '../lib/types'

type Step = 'choose' | 'personal' | 'organization'

export default function WorkspaceSetupPage() {
  const { profile, workspaces, createWorkspace, switchWorkspace } = useApp()
  const navigate = useNavigate()

  const [step, setStep] = useState<Step>(workspaces.length > 0 ? 'choose' : 'choose')
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [description, setDescription] = useState('')
  const [logo, setLogo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const suggestedPersonal =
    profile?.first_name || profile?.full_name?.split(' ')[0] || 'Personal'

  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      setLogo(await fileToDataUrl(file));
    } catch (logoError) {
      setError(logoError instanceof Error ? logoError.message : 'Could not read that image.');
    }
  }

  const create = async (kind: WorkspaceKind) => {
    setError(null);
    if (kind === 'organization' && name.trim().length < 2) {
      setError('Organization name must be at least 2 characters.')
      return
    }
    setPending(true)
    try {
      const workspace = await createWorkspace(kind, {
        name: kind === 'personal' ? name.trim() || null : name.trim(),
        slug: kind === 'organization' ? slug.trim() || null : null,
        logoUrl: logo,
        description: kind === 'organization' ? description.trim() || null : null,
      })
      switchWorkspace(workspace.id)
      navigate('/dashboard', { replace: true })
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Could not create the workspace.')
    } finally {
      setPending(false)
    }
  }

  if (workspaces.length > 0 && step === 'choose') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
        <Card className="w-full max-w-lg" title="You already have a workspace" description="Switch to it or create another one.">
          <ul className="space-y-2">
            {workspaces.map((workspace) => (
              <li key={workspace.id}>
                <Button
                  variant="secondary"
                  className="w-full justify-start"
                  onClick={() => {
                    switchWorkspace(workspace.id)
                    navigate('/dashboard')
                  }}
                >
                  {workspace.kind === 'personal' ? <User size={15} /> : <Building2 size={15} />}
                  {workspace.name}
                </Button>
              </li>
            ))}
          </ul>
          <Button className="mt-4 w-full" onClick={() => setStep('choose')}>
            Create another workspace
          </Button>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-3xl">
        <div className="mb-6 text-center">
          <p className="text-sm font-medium text-accent">Pingoryx setup</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            {step === 'choose' ? 'How do you want to use Pingoryx?' : 'Name your workspace'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {step === 'choose'
              ? 'Start on your own, or set up a shared workspace for your team. You can create more later.'
              : 'You can change any of this later in settings.'}
          </p>
        </div>

        {step === 'choose' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setStep('personal')}
              className="rounded-xl border border-edge bg-panel p-6 text-left shadow-sm transition-colors hover:border-accent/60"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/10 text-accent">
                <User size={18} />
              </span>
              <h2 className="mt-4 text-base font-semibold text-ink">Personal workspace</h2>
              <p className="mt-1 text-sm text-muted">
                Just you. No organization or invitations required — monitors and incidents stay private to you.
              </p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-accent">
                Continue <ArrowRight size={14} aria-hidden />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStep('organization')}
              className="rounded-xl border border-edge bg-panel p-6 text-left shadow-sm transition-colors hover:border-accent/60"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/10 text-accent">
                <Building2 size={18} />
              </span>
              <h2 className="mt-4 text-base font-semibold text-ink">Organization workspace</h2>
              <p className="mt-1 text-sm text-muted">
                For teams. Owner, admin, member and viewer roles, invitations, and shared monitors and incidents.
              </p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-accent">
                Continue <ArrowRight size={14} aria-hidden />
              </span>
            </button>
          </div>
        ) : null}

        {step === 'personal' ? (
          <Card className="mx-auto max-w-xl" title="Personal workspace" description="Optional — we default to your name.">
            <div className="space-y-4">
              <Field label="Workspace name" htmlFor="personal-name" hint={`Leave blank to use "${suggestedPersonal}".`}>
                <Input
                  id="personal-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder={suggestedPersonal}
                />
              </Field>

              <div>
                <p className="mb-1.5 text-sm font-medium text-ink">Workspace icon (optional)</p>
                <div className="flex items-center gap-3">
                  {logo ? (
                    <img src={logo} alt="" className="h-10 w-10 rounded-lg object-cover" />
                  ) : (
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-canvas text-faint">
                      <ImagePlus size={17} />
                    </span>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    id="personal-logo"
                    className="hidden"
                    onChange={(event) => void pickLogo(event.target.files?.[0])}
                  />
                  <Button variant="secondary" size="sm" type="button" onClick={() => document.getElementById('personal-logo')?.click()}>
                    Upload image
                  </Button>
                  {logo ? (
                    <Button variant="ghost" size="sm" type="button" onClick={() => setLogo(null)}>
                      Remove
                    </Button>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-muted">PNG, JPEG, WebP or GIF up to 250 KB.</p>
              </div>

              {error ? (
                <p className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger" role="alert">
                  {error}
                </p>
              ) : null}

              <div className="flex gap-2">
                <Button onClick={() => void create('personal')} loading={pending}>
                  Create personal workspace
                </Button>
                <Button variant="ghost" onClick={() => setStep('choose')} disabled={pending}>
                  Back
                </Button>
              </div>
            </div>
          </Card>
        ) : null}

        {step === 'organization' ? (
          <Card className="mx-auto max-w-xl" title="Organization workspace" description="You become the owner. Invite people afterwards.">
            <div className="space-y-4">
              <Field label="Organization name" htmlFor="org-name" required>
                <Input
                  id="org-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Acme Inc."
                  required
                />
              </Field>

              <Field label="Workspace URL slug" htmlFor="org-slug" hint="Optional. Generated from the name if left blank.">
                <Input
                  id="org-slug"
                  value={slug}
                  onChange={(event) => setSlug(event.target.value)}
                  placeholder="acme"
                />
              </Field>

              <Field label="Description" htmlFor="org-description" hint="Optional, up to 500 characters.">
                <Textarea
                  id="org-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={500}
                  className="min-h-20 font-sans text-sm"
                  placeholder="What does your team monitor?"
                />
              </Field>

              <div>
                <p className="mb-1.5 text-sm font-medium text-ink">Organization logo (optional)</p>
                <div className="flex items-center gap-3">
                  {logo ? (
                    <img src={logo} alt="" className="h-10 w-10 rounded-lg object-cover" />
                  ) : (
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-canvas text-faint">
                      <ImagePlus size={17} />
                    </span>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    id="org-logo"
                    className="hidden"
                    onChange={(event) => void pickLogo(event.target.files?.[0])}
                  />
                  <Button variant="secondary" size="sm" type="button" onClick={() => document.getElementById('org-logo')?.click()}>
                    Upload logo
                  </Button>
                  {logo ? (
                    <Button variant="ghost" size="sm" type="button" onClick={() => setLogo(null)}>
                      Remove
                    </Button>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-muted">Skip this if you like — you can add it later.</p>
              </div>

              {error ? (
                <p className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger" role="alert">
                  {error}
                </p>
              ) : null}

              <div className="flex gap-2">
                <Button onClick={() => void create('organization')} loading={pending}>
                  Create organization
                </Button>
                <Button variant="ghost" onClick={() => setStep('choose')} disabled={pending}>
                  Back
                </Button>
              </div>
            </div>
          </Card>
        ) : null}

        <p className={cx('mt-6 text-center text-xs text-faint')}>
          Workspaces are stored in your own Supabase database. No paid Clerk organizations feature is required.
        </p>
      </div>
    </div>
  )
}
