import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth, useUser } from '@clerk/react'
import { Building2, Copy, Mail, Save, ShieldCheck, Trash2, User, UserPlus, Users } from 'lucide-react'
import DashboardLayout from '../components/layout/DashboardLayout'
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Field,
  Input,
  PageHeader,
  Select,
  Skeleton,
  Textarea,
  cx,
} from '../components/ui'
import { useApp } from '../context/AppContext'
import {
  createInvitation,
  deleteWorkspace,
  fetchInvitations,
  fetchMembers,
  removeMember,
  updateMemberRole,
  updateProfile,
  updateWorkspace,
} from '../lib/api'
import { fileToDataUrl } from '../lib/files'
import { formatDateTime } from '../lib/format'
import type { Invitation, Member, WorkspaceRole } from '../lib/types'

type Tab = 'profile' | 'workspace' | 'members' | 'danger'

const roleOptions: WorkspaceRole[] = ['owner', 'admin', 'member', 'viewer']

const roleHelp: Record<WorkspaceRole, string> = {
  owner: 'Full control, including deleting the workspace',
  admin: 'Manage members, invitations, status pages and settings',
  member: 'Create and edit monitors, resolve incidents',
  viewer: 'Read-only access',
}

export default function SettingsPage() {
  const { client, workspace, profile, isAdmin, refresh, refreshProfile, switchWorkspace } = useApp()
  const { user } = useUser()
  const { userId } = useAuth()
  const navigate = useNavigate()

  const [tab, setTab] = useState<Tab>('profile')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [profileForm, setProfileForm] = useState({ first_name: '', last_name: '' })
  const [workspaceForm, setWorkspaceForm] = useState({
    name: '',
    description: '',
    logo_url: null as string | null,
  })

  const [members, setMembers] = useState<Member[]>([])
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [membersLoading, setMembersLoading] = useState(false)
  const [inviteForm, setInviteForm] = useState<{ email: string; role: WorkspaceRole }>({
    email: '',
    role: 'member',
  })
  const [inviting, setInviting] = useState(false)

  useEffect(() => {
    setProfileForm({
      first_name: profile?.first_name ?? '',
      last_name: profile?.last_name ?? '',
    })
  }, [profile])

  useEffect(() => {
    if (!workspace) return
    setWorkspaceForm({
      name: workspace.name,
      description: workspace.description ?? '',
      logo_url: workspace.logo_url,
    })
  }, [workspace])

  const loadMembers = useCallback(async () => {
    if (!client || !workspace) return
    setMembersLoading(true)
    try {
      const nextMembers = await fetchMembers(client, workspace.id)
      setMembers(nextMembers)
      if (isAdmin) setInvitations(await fetchInvitations(client, workspace.id))
      else setInvitations([])
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load members.')
    } finally {
      setMembersLoading(false)
    }
  }, [client, workspace, isAdmin])

  useEffect(() => {
    if (tab === 'members') void loadMembers()
  }, [tab, loadMembers])

  const saveProfile = async () => {
    if (!client || !profile) return
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      await user?.update({
        firstName: profileForm.first_name.trim(),
        lastName: profileForm.last_name.trim(),
      })
      await updateProfile(client, profile.id, {
        first_name: profileForm.first_name.trim() || null,
        last_name: profileForm.last_name.trim() || null,
        full_name:
          [profileForm.first_name.trim(), profileForm.last_name.trim()].filter(Boolean).join(' ') || null,
      })
      await refreshProfile()
      setNotice('Profile updated.')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update your profile.')
    } finally {
      setSaving(false)
    }
  }

  const saveWorkspace = async () => {
    if (!client || !workspace) return
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      await updateWorkspace(client, workspace.id, {
        name: workspaceForm.name.trim(),
        description: workspaceForm.description.trim() || null,
        logo_url: workspaceForm.logo_url,
      })
      await refresh()
      setNotice('Workspace updated.')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update the workspace.')
    } finally {
      setSaving(false)
    }
  }

  const pickLogo = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      const dataUrl = await fileToDataUrl(file)
      setWorkspaceForm((previous) => ({ ...previous, logo_url: dataUrl }))
    } catch (logoError) {
      setError(logoError instanceof Error ? logoError.message : 'Could not read that image.')
    }
  }

  const changeRole = async (member: Member, role: WorkspaceRole) => {
    if (!client) return
    setError(null)
    try {
      await updateMemberRole(client, member.id, role)
      await loadMembers()
      await refresh()
    } catch (roleError) {
      setError(roleError instanceof Error ? roleError.message : 'Could not change that role.')
    }
  }

  const dropMember = async (member: Member) => {
    if (!client) return
    const label = member.profile?.full_name || member.profile?.email || 'this member'
    if (!window.confirm(`Remove ${label} from ${workspace?.name}?`)) return
    setError(null)
    try {
      await removeMember(client, member.id)
      await loadMembers()
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : 'Could not remove that member.')
    }
  }

  const invite = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!client || !workspace) return
    setInviting(true)
    setError(null)
    setNotice(null)
    try {
      const invitation = await createInvitation(client, workspace.id, inviteForm.email.trim(), inviteForm.role)
      setInviteForm({ email: '', role: 'member' })
      await loadMembers()
      const url = `${window.location.origin}/invite/${invitation.token}`
      try {
        await navigator.clipboard.writeText(url)
        setNotice('Invitation created and the link copied to your clipboard.')
      } catch {
        setNotice(`Invitation created: ${url}`)
      }
    } catch (inviteError) {
      setError(inviteError instanceof Error ? inviteError.message : 'Could not create the invitation.')
    } finally {
      setInviting(false)
    }
  }

  const copyInvite = async (invitation: Invitation) => {
    const url = `${window.location.origin}/invite/${invitation.token}`
    try {
      await navigator.clipboard.writeText(url)
      setNotice('Invitation link copied.')
    } catch {
      setNotice(url)
    }
  }

  const revokeInvite = async (invitation: Invitation) => {
    if (!client) return
    try {
      await client.from('workspace_invitations').delete().eq('id', invitation.id)
      await loadMembers()
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : 'Could not revoke the invitation.')
    }
  }

  const leave = async () => {
    if (!client || !workspace) return
    if (!window.confirm(`Leave ${workspace.name}? You will lose access to its monitors and history.`)) return
    setError(null)
    try {
      await client.rpc('leave_workspace', { p_workspace: workspace.id })
      await refresh()
      const remaining = (await client.from('organizations').select('id').limit(1)).data ?? []
      if (remaining.length === 0) navigate('/onboarding', { replace: true })
      else navigate('/dashboard', { replace: true })
    } catch (leaveError) {
      setError(leaveError instanceof Error ? leaveError.message : 'Could not leave the workspace.')
    }
  }

  const removeWorkspace = async () => {
    if (!client || !workspace) return
    if (
      !window.confirm(
        `Delete ${workspace.name} permanently? Monitors, check history and incidents are removed. Resolve open incidents and delete active monitors first.`,
      )
    ) {
      return
    }
    setError(null)
    try {
      await deleteWorkspace(client, workspace.id)
      switchWorkspace('')
      await refresh()
      navigate('/onboarding', { replace: true })
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : 'Could not delete the workspace. It may still have active monitors or open incidents.',
      )
    }
  }

  const tabs: Array<{ id: Tab; label: string; icon: typeof User }> = [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'workspace', label: 'Workspace', icon: Building2 },
    { id: 'members', label: 'Members', icon: Users },
    { id: 'danger', label: 'Danger zone', icon: ShieldCheck },
  ]

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader title="Settings" description="Your profile, workspace configuration and team." />

        {error ? <ErrorBanner message={error} /> : null}
        {notice ? (
          <p className="break-words rounded-lg border border-success/30 bg-success/5 p-3 text-sm text-success">
            {notice}
          </p>
        ) : null}

        <div className="flex gap-1 overflow-x-auto rounded-lg border border-edge bg-panel p-1">
          {tabs.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-pressed={tab === item.id}
                className={cx(
                  'flex shrink-0 items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                  tab === item.id ? 'bg-accent text-on-accent' : 'text-muted hover:bg-canvas hover:text-ink',
                )}
              >
                <Icon size={15} /> {item.label}
              </button>
            )
          })}
        </div>

        {tab === 'profile' ? (
          <Card title="Profile" description="Names sync to Clerk, which remains the source of truth for identity.">
            <div className="flex items-center gap-4">
              {user?.imageUrl ? (
                <img src={user.imageUrl} alt="" className="h-14 w-14 rounded-full object-cover" />
              ) : (
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent/10 text-lg font-semibold text-accent">
                  {profile?.first_name?.[0] ?? profile?.email?.[0] ?? 'U'}
                </span>
              )}
              <div className="min-w-0">
                <p className="break-words text-sm font-medium text-ink">
                  {profile?.full_name || 'Your name'}
                </p>
                <p className="break-all text-sm text-muted">
                  {profile?.email || user?.primaryEmailAddress?.emailAddress}
                </p>
                <p className="mt-0.5 text-xs text-faint">
                  Account created {formatDateTime(profile?.created_at ?? user?.createdAt?.toISOString())}
                </p>
              </div>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <Field label="First name" htmlFor="profile-first">
                <Input
                  id="profile-first"
                  value={profileForm.first_name}
                  onChange={(event) => setProfileForm({ ...profileForm, first_name: event.target.value })}
                />
              </Field>
              <Field label="Last name" htmlFor="profile-last">
                <Input
                  id="profile-last"
                  value={profileForm.last_name}
                  onChange={(event) => setProfileForm({ ...profileForm, last_name: event.target.value })}
                />
              </Field>
            </div>

            <div className="mt-4">
              <Field
                label="Email"
                htmlFor="profile-email"
                hint="Managed by Clerk — open Sign-in & security from the account menu."
              >
                <Input
                  id="profile-email"
                  value={user?.primaryEmailAddress?.emailAddress ?? ''}
                  disabled
                />
              </Field>
            </div>

            <Button className="mt-5" onClick={() => void saveProfile()} loading={saving}>
              <Save size={15} /> Save profile
            </Button>
          </Card>
        ) : null}

        {tab === 'workspace' ? (
          <Card
            title="Workspace"
            description={workspace ? `${workspace.kind === 'personal' ? 'Personal workspace' : 'Organization'} · /${workspace.slug}` : undefined}
          >
            {!workspace ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <div className="space-y-4">
                <Field label="Name" htmlFor="workspace-name" required>
                  <Input
                    id="workspace-name"
                    value={workspaceForm.name}
                    onChange={(event) => setWorkspaceForm({ ...workspaceForm, name: event.target.value })}
                    disabled={!isAdmin}
                  />
                </Field>

                <Field label="Description" htmlFor="workspace-description">
                  <Textarea
                    id="workspace-description"
                    value={workspaceForm.description}
                    onChange={(event) =>
                      setWorkspaceForm({ ...workspaceForm, description: event.target.value })
                    }
                    className="min-h-20 font-sans text-sm"
                    maxLength={500}
                    disabled={!isAdmin}
                  />
                </Field>

                <div>
                  <p className="mb-1.5 text-sm font-medium text-ink">Logo</p>
                  <div className="flex items-center gap-3">
                    {workspaceForm.logo_url ? (
                      <img src={workspaceForm.logo_url} alt="" className="h-10 w-10 rounded-lg object-cover" />
                    ) : (
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-canvas text-faint">
                        <Building2 size={17} />
                      </span>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      id="workspace-logo"
                      className="hidden"
                      onChange={(event) => void pickLogo(event.target.files?.[0])}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      type="button"
                      disabled={!isAdmin}
                      onClick={() => document.getElementById('workspace-logo')?.click()}
                    >
                      Upload
                    </Button>
                    {workspaceForm.logo_url ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        disabled={!isAdmin}
                        onClick={() => setWorkspaceForm({ ...workspaceForm, logo_url: null })}
                      >
                        Remove
                      </Button>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-muted">PNG, JPEG, WebP or GIF up to 250 KB.</p>
                </div>

                {isAdmin ? (
                  <Button onClick={() => void saveWorkspace()} loading={saving}>
                    <Save size={15} /> Save workspace
                  </Button>
                ) : (
                  <p className="text-sm text-muted">
                    Only owners and admins can change workspace settings.
                  </p>
                )}
              </div>
            )}
          </Card>
        ) : null}

        {tab === 'members' ? (
          <div className="space-y-6">
            <Card title="Members" description="Roles decide what each person can do in this workspace.">
              {membersLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : (
                <ul className="divide-y divide-edge">
                  {members.map((member) => {
                    const label =
                      member.profile?.full_name ||
                      [member.profile?.first_name, member.profile?.last_name].filter(Boolean).join(' ') ||
                      member.profile?.email ||
                      member.user_id
                    return (
                      <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">
                            {label}
                            {member.user_id === userId ? ' (you)' : ''}
                          </p>
                          <p className="break-all text-xs text-muted">
                            {member.profile?.email || member.user_id} · joined {formatDateTime(member.joined_at)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {isAdmin ? (
                            <Select
                              aria-label={`Role for ${label}`}
                              value={member.role}
                              onChange={(event) => void changeRole(member, event.target.value as WorkspaceRole)}
                              className="w-32"
                            >
                              {roleOptions.map((role) => (
                                <option key={role} value={role}>
                                  {role}
                                </option>
                              ))}
                            </Select>
                          ) : (
                            <Badge tone="muted">{member.role}</Badge>
                          )}
                          {isAdmin && member.user_id !== userId ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void dropMember(member)}
                              aria-label={`Remove ${label} from workspace`}
                            >
                              <Trash2 size={14} />
                            </Button>
                          ) : null}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
              <p className="mt-3 text-xs text-muted">
                {Object.entries(roleHelp)
                  .map(([role, help]) => `${role}: ${help}`)
                  .join(' · ')}
              </p>
            </Card>

            {isAdmin ? (
              <Card title="Invite someone" description="Pingoryx generates a single-use link — no paid email service needed.">
                <form onSubmit={invite} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <Field label="Email address" htmlFor="invite-email" required>
                      <Input
                        id="invite-email"
                        type="email"
                        value={inviteForm.email}
                        onChange={(event) => setInviteForm({ ...inviteForm, email: event.target.value })}
                        placeholder="teammate@example.com"
                        required
                      />
                    </Field>
                  </div>
                  <div className="sm:w-36">
                    <Field label="Role" htmlFor="invite-role">
                      <Select
                        id="invite-role"
                        value={inviteForm.role}
                        onChange={(event) =>
                          setInviteForm({ ...inviteForm, role: event.target.value as WorkspaceRole })
                        }
                      >
                        <option value="member">member</option>
                        <option value="admin">admin</option>
                        <option value="viewer">viewer</option>
                      </Select>
                    </Field>
                  </div>
                  <Button type="submit" loading={inviting}>
                    <UserPlus size={15} /> Invite
                  </Button>
                </form>

                {invitations.length > 0 ? (
                  <ul className="mt-5 divide-y divide-edge">
                    {invitations.map((invitation) => (
                      <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                        <div className="min-w-0">
                          <p className="break-words text-sm text-ink">
                            {invitation.email} <span className="text-muted">· {invitation.role}</span>
                          </p>
                          <p className="text-xs text-muted">
                            Expires {formatDateTime(invitation.expires_at)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button variant="secondary" size="sm" onClick={() => void copyInvite(invitation)}>
                            <Copy size={13} /> Link
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void revokeInvite(invitation)}
                            aria-label={`Revoke invitation for ${invitation.email}`}
                          >
                            <Trash2 size={13} />
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 flex items-center gap-2 text-sm text-muted">
                    <Mail size={14} /> No pending invitations.
                  </p>
                )}
              </Card>
            ) : null}
          </div>
        ) : null}

        {tab === 'danger' ? (
          <Card title="Danger zone" description="These actions affect access and data immediately.">
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-edge p-4">
                <div>
                  <p className="text-sm font-medium text-ink">Leave this workspace</p>
                  <p className="text-sm text-muted">
                    Personal workspaces are deleted with their monitors. A workspace must keep at least one owner.
                  </p>
                </div>
                <Button variant="secondary" onClick={() => void leave()}>
                  Leave workspace
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/30 bg-danger/5 p-4">
                <div>
                  <p className="text-sm font-medium text-ink">Delete this workspace</p>
                  <p className="text-sm text-muted">
                    Permanent. Owners only, and blocked while active monitors or open incidents exist.
                  </p>
                </div>
                <Button variant="danger" onClick={() => void removeWorkspace()} disabled={workspace?.created_by !== userId && !isAdmin}>
                  Delete workspace
                </Button>
              </div>
            </div>
          </Card>
        ) : null}
      </div>
    </DashboardLayout>
  )
}
