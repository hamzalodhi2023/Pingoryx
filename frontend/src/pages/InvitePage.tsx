import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Building2, User } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { acceptInvitation, getInvitation } from '../lib/api'
import { Badge, Button, ErrorBanner, Spinner } from '../components/ui'
import type { WorkspaceRole } from '../lib/types'

interface InvitationPreview {
  email: string
  role: WorkspaceRole
  status: string
  expires_at: string
  workspace_name: string
  workspace_kind: 'personal' | 'organization'
  workspace_logo: string | null
}

export default function InvitePage() {
  const { token } = useParams<{ token: string }>()
  const { client, switchWorkspace, refresh } = useApp()
  const navigate = useNavigate()

  const [invitation, setInvitation] = useState<InvitationPreview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [accepting, setAccepting] = useState(false)

  useEffect(() => {
    if (!client || !token) return
    let cancelled = false

    ;(async () => {
      try {
        const result = await getInvitation(client, token)
        if (cancelled) return
        if (!result) {
          setError('This invitation link is invalid or has been removed.')
        } else {
          setInvitation(result)
        }
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : 'Could not load the invitation.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [client, token])

  const accept = async () => {
    if (!client || !token) return
    setAccepting(true)
    setError(null)
    try {
      const workspace = await acceptInvitation(client, token)
      await refresh()
      switchWorkspace(workspace.id)
      navigate('/dashboard', { replace: true })
    } catch (acceptError) {
      setError(acceptError instanceof Error ? acceptError.message : 'Could not accept the invitation.')
    } finally {
      setAccepting(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md rounded-xl border border-edge bg-panel p-6 shadow-sm">
        <p className="text-sm font-medium text-accent">Workspace invitation</p>

        {loading ? <Spinner label="Loading invitation" /> : null}
        {error ? <div className="mt-4"><ErrorBanner message={error} /></div> : null}

        {invitation ? (
          <>
            <div className="mt-4 flex items-center gap-3">
              {invitation.workspace_logo ? (
                <img src={invitation.workspace_logo} alt="" className="h-10 w-10 rounded-lg object-cover" />
              ) : (
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/10 text-accent">
                  {invitation.workspace_kind === 'personal' ? <User size={17} /> : <Building2 size={17} />}
                </span>
              )}
              <div>
                <h1 className="text-lg font-semibold text-ink">{invitation.workspace_name}</h1>
                <p className="text-sm text-muted">
                  Invited as <Badge tone="brand">{invitation.role}</Badge>
                </p>
              </div>
            </div>

            <p className="mt-4 text-sm text-muted">
              This invitation was sent to <strong className="text-ink">{invitation.email}</strong> and
              expires {new Date(invitation.expires_at).toLocaleDateString()}.
            </p>

            <div className="mt-6 flex gap-2">
              <Button onClick={() => void accept()} loading={accepting}>
                Join workspace
              </Button>
              <Button variant="ghost" onClick={() => navigate('/dashboard')}>
                Not now
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}
