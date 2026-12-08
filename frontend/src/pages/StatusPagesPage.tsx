import { useCallback, useEffect, useState } from 'react'
import { Copy, ExternalLink, Globe, Plus, Trash2 } from 'lucide-react'
import DashboardLayout from '../components/layout/DashboardLayout'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Modal,
  PageHeader,
  Skeleton,
  Textarea,
  Toggle,
} from '../components/ui'
import { useApp } from '../context/AppContext'
import { useLiveData } from '../context/LiveDataContext'
import { useLiveSync } from '../hooks/useLiveSync'
import {
  createStatusPage,
  deleteStatusPage,
  fetchStatusPages,
  setStatusPageMonitors,
  updateStatusPage,
} from '../lib/api'
import type { StatusPage } from '../lib/types'

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
}

export default function StatusPagesPage() {
  const { client, workspace, isAdmin } = useApp()
  const { monitors } = useLiveData()
  const [pages, setPages] = useState<StatusPage[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editing, setEditing] = useState<StatusPage | null>(null)
  const [creating, setCreating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ name: '', slug: '', description: '', is_public: true })
  const [selected, setSelected] = useState<string[]>([])

  const load = useCallback(async (silent = false) => {
    if (!client || !workspace) return
    if (!silent) {
      setLoading(true)
      setError(null)
    }
    try {
      setPages(await fetchStatusPages(client, workspace.id))
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load status pages.')
    } finally {
      setLoading(false)
    }
  }, [client, workspace])

  useEffect(() => {
    void load()
  }, [load])

  useLiveSync(() => void load(true))

  const openCreate = () => {
    setForm({ name: '', slug: '', description: '', is_public: true })
    setSelected([])
    setCreating(true)
  }

  const openEdit = (page: StatusPage) => {
    setForm({
      name: page.name,
      slug: page.slug,
      description: page.description ?? '',
      is_public: page.is_public,
    })
    setSelected(page.monitor_ids ?? [])
    setEditing(page)
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!client || !workspace) return
    setSaving(true)
    setError(null)

    try {
      const slug = slugify(form.slug || form.name)
      if (!form.name.trim()) throw new Error('Give the status page a name.')
      if (!slug) throw new Error('Enter a valid slug (letters, numbers and dashes).')

      if (editing) {
        await updateStatusPage(client, editing.id, {
          name: form.name.trim(),
          slug,
          description: form.description.trim() || null,
          is_public: form.is_public,
        })
        await setStatusPageMonitors(client, editing.id, selected)
        setNotice('Status page updated.')
        setEditing(null)
      } else {
        const created = await createStatusPage(client, workspace.id, {
          name: form.name.trim(),
          slug,
          description: form.description.trim() || null,
          is_public: form.is_public,
        })
        await setStatusPageMonitors(client, created.id, selected)
        setNotice('Status page created.')
        setCreating(false)
      }
      await load()
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not save the status page.')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (page: StatusPage) => {
    if (!client) return
    if (!window.confirm(`Delete the status page "${page.name}"?`)) return
    try {
      await deleteStatusPage(client, page.id)
      await load()
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete the status page.')
    }
  }

  const copyLink = async (page: StatusPage) => {
    const url = `${window.location.origin}/status/${page.slug}`
    try {
      await navigator.clipboard.writeText(url)
      setNotice('Public link copied to the clipboard.')
    } catch {
      setNotice(url)
    }
  }

  const isOpen = creating || editing !== null

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Status pages"
          description="Share a public page that exposes service status and incident history — nothing else."
          actions={
            isAdmin ? (
              <Button onClick={openCreate}>
                <Plus size={16} /> New status page
              </Button>
            ) : null
          }
        />

        {!isAdmin ? (
          <p className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm text-warning">
            Only workspace owners and admins can manage status pages.
          </p>
        ) : null}

        {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}
        {notice ? (
          <p className="rounded-lg border border-success/30 bg-success/5 p-3 text-sm text-success">{notice}</p>
        ) : null}

        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : pages.length === 0 ? (
          <EmptyState
            icon={<Globe size={20} />}
            title="No status pages"
            description="Create one to give your users a public, read-only view of uptime and incidents."
            action={isAdmin ? <Button onClick={openCreate}>Create status page</Button> : undefined}
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {pages.map((page) => (
              <Card
                key={page.id}
                title={page.name}
                description={page.description ?? undefined}
                actions={
                  <Badge tone={page.is_public ? 'success' : 'muted'}>
                    {page.is_public ? 'public' : 'private'}
                  </Badge>
                }
              >
                <dl className="space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">URL</dt>
                    <dd className="truncate font-mono text-xs text-ink">/status/{page.slug}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Services</dt>
                    <dd className="text-ink">{page.monitor_ids?.length ?? 0}</dd>
                  </div>
                </dl>

                <div className="mt-4 flex flex-wrap gap-2">
                  {page.is_public ? (
                    <a href={`/status/${page.slug}`} target="_blank" rel="noreferrer">
                      <Button variant="secondary" size="sm">
                        <ExternalLink size={14} /> Open
                      </Button>
                    </a>
                  ) : null}
                  <Button variant="secondary" size="sm" onClick={() => void copyLink(page)}>
                    <Copy size={14} /> Copy link
                  </Button>
                  {isAdmin ? (
                    <>
                      <Button variant="secondary" size="sm" onClick={() => openEdit(page)}>
                        Configure
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void remove(page)}
                        aria-label={`Delete status page ${page.name}`}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </>
                  ) : null}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={isOpen}
        onClose={() => {
          setCreating(false)
          setEditing(null)
        }}
        title={editing ? 'Configure status page' : 'New status page'}
        description="Monitors listed here appear publicly as services."
        wide
      >
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" htmlFor="status-name" required>
              <Input
                id="status-name"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Acme status"
                required
              />
            </Field>
            <Field label="Slug" htmlFor="status-slug" hint="Used in the public URL.">
              <Input
                id="status-slug"
                value={form.slug}
                onChange={(event) => setForm({ ...form, slug: event.target.value })}
                placeholder={slugify(form.name) || 'acme-status'}
              />
            </Field>
          </div>

          <Field label="Description" htmlFor="status-description">
            <Textarea
              id="status-description"
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              className="min-h-16 font-sans text-sm"
              placeholder="Live status of Acme services"
            />
          </Field>

          <Toggle
            checked={form.is_public}
            onChange={(checked) => setForm({ ...form, is_public: checked })}
            label="Publicly visible"
            description="Anyone with the link can read this page. Private pages are not readable without a session."
          />

          <div>
            <p className="mb-1.5 text-sm font-medium text-ink">Services</p>
            {monitors.length === 0 ? (
              <p className="text-sm text-muted">No monitors yet. Create a monitor first.</p>
            ) : (
              <ul className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-edge p-2">
                {monitors.map((monitor) => (
                  <li key={monitor.id}>
                    <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-canvas">
                      <input
                        type="checkbox"
                        checked={selected.includes(monitor.id)}
                        onChange={(event) =>
                          setSelected((previous) =>
                            event.target.checked
                              ? [...previous, monitor.id]
                              : previous.filter((id) => id !== monitor.id),
                          )
                        }
                        className="h-4 w-4 accent-[var(--brand)]"
                      />
                      <span className="min-w-0 flex-1 truncate text-ink">{monitor.name}</span>
                      <span className="truncate text-xs text-faint">{monitor.url}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1 text-xs text-muted">
              Public pages show service names, status, uptime and incident summaries — never URLs with
              paths, headers or request bodies.
            </p>
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setCreating(false)
                setEditing(null)
              }}
            >
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? 'Save changes' : 'Create status page'}
            </Button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  )
}
