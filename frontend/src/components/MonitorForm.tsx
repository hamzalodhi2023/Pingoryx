import { useEffect, useRef, useState } from 'react'
import { Button, Field, Input, Select, Textarea, Toggle } from './ui'
import type { MonitorInput, MonitorSecretsInput } from '../lib/api'
import type { AuthType, HttpMethod, Monitor, MonitorSecretStatus } from '../lib/types'

const methods: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']

const defaultValues: MonitorInput = {
  name: '',
  description: null,
  url: '',
  method: 'GET',
  expected_status_code: 200,
  timeout_seconds: 10,
  check_interval: 300,
  response_assertions: [],
  is_active: true,
}

function parseHeaders(raw: string): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const line of raw.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const index = trimmed.indexOf(':')
    if (index <= 0) {
      throw new Error(`Header "${trimmed}" must use the format "Name: value".`)
    }
    headers[trimmed.slice(0, index).trim()] = trimmed.slice(index + 1).trim()
  }
  return headers
}

function parseAssertions(raw: string) {
  const assertions: Array<{ path: string; equals: string }> = []
  for (const line of raw.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const index = trimmed.indexOf('=')
    if (index <= 0) {
      throw new Error(`Assertion "${trimmed}" must use the format "path = expected value".`)
    }
    assertions.push({
      path: trimmed.slice(0, index).trim(),
      equals: trimmed.slice(index + 1).trim(),
    })
  }
  return assertions
}

interface MonitorFormProps {
  initial?: Monitor | null
  secretStatus?: MonitorSecretStatus | null
  submitting: boolean
  error?: string | null
  submitLabel: string
  onSubmit: (input: MonitorInput, secrets: MonitorSecretsInput | null) => Promise<void>
  onCancel?: () => void
  /** Used by a modal footer to submit this form from outside the scroll area. */
  formId?: string
  /** Render the action row inside the form. Turn off when the parent owns the footer. */
  showActions?: boolean
}

export default function MonitorForm({
  initial,
  secretStatus,
  submitting,
  error,
  submitLabel,
  onSubmit,
  onCancel,
  formId,
  showActions = true,
}: MonitorFormProps) {
  const [values, setValues] = useState<MonitorInput>(
    initial
      ? {
          name: initial.name,
          description: initial.description,
          url: initial.url,
          method: initial.method,
          expected_status_code: initial.expected_status_code,
          timeout_seconds: initial.timeout_seconds,
          check_interval: initial.check_interval,
          response_assertions: initial.response_assertions ?? [],
          is_active: initial.is_active,
        }
      : defaultValues,
  )

  const [headersText, setHeadersText] = useState('')
  const [body, setBody] = useState('')
  const [authType, setAuthType] = useState<AuthType>('none')
  const [authToken, setAuthToken] = useState('')
  const [authHeaderName, setAuthHeaderName] = useState('x-api-key')
  const [authHeaderValue, setAuthHeaderValue] = useState('')
  const [authUser, setAuthUser] = useState('')
  const [authPass, setAuthPass] = useState('')
  const [assertionsText, setAssertionsText] = useState(
    (initial?.response_assertions ?? []).map((assertion) => `${assertion.path} = ${assertion.equals}`).join('\n'),
  )
  const [localError, setLocalError] = useState<string | null>(null)
  const errorRef = useRef<HTMLParagraphElement | null>(null)

  // A modal keeps the action buttons outside the scrolling body, so a validation error
  // near the bottom can otherwise be invisible. Bring it into view when it appears.
  useEffect(() => {
    if (!localError && !error) return
    errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [localError, error])

  const update = <K extends keyof MonitorInput>(key: K, value: MonitorInput[K]) =>
    setValues((previous) => ({ ...previous, [key]: value }))

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setLocalError(null)

    if (values.name.trim().length < 1) {
      setLocalError('Give the monitor a name.')
      return
    }
    try {
      const parsedUrl = new URL(values.url.trim())
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new Error('Only HTTP and HTTPS URLs can be monitored.')
      }
    } catch (urlError) {
      setLocalError(urlError instanceof Error && urlError.message.includes('HTTP')
        ? urlError.message
        : 'Enter a valid http(s) URL.')
      return
    }
    if (values.check_interval < 30) {
      setLocalError('Check interval must be at least 30 seconds.')
      return
    }
    if (values.timeout_seconds < 1 || values.timeout_seconds > 30) {
      setLocalError('Timeout must be between 1 and 30 seconds.')
      return
    }

    try {
      const headers = parseHeaders(headersText)
      const assertions = parseAssertions(assertionsText)

      const authConfig: Record<string, string> =
        authType === 'bearer'
          ? { token: authToken }
          : authType === 'api_key'
            ? { header: authHeaderName, value: authHeaderValue }
            : authType === 'basic'
              ? { username: authUser, password: authPass }
              : {}

      const hasSecrets =
        Object.keys(headers).length > 0 || body.trim().length > 0 || authType !== 'none'

      const secrets: MonitorSecretsInput | null = hasSecrets
        ? {
            headers,
            request_body: body.trim() ? body : null,
            auth_type: authType,
            auth_config: authConfig,
          }
        : null

      await onSubmit(
        {
          ...values,
          name: values.name.trim(),
          url: values.url.trim(),
          description: values.description?.trim() || null,
          response_assertions: assertions,
        },
        secrets,
      )
    } catch (parseError) {
      setLocalError(parseError instanceof Error ? parseError.message : 'Check your request configuration.')
    }
  }

  return (
    <form id={formId} onSubmit={handleSubmit} className="space-y-5 sm:space-y-6" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Monitor name" htmlFor="monitor-name" required>
          <Input
            id="monitor-name"
            value={values.name}
            onChange={(event) => update('name', event.target.value)}
            placeholder="Checkout API"
            required
          />
        </Field>
        <Field label="Endpoint URL" htmlFor="monitor-url" required hint="Public http(s) URLs only.">
          <Input
            id="monitor-url"
            type="url"
            value={values.url}
            onChange={(event) => update('url', event.target.value)}
            placeholder="https://api.example.com/health"
            required
          />
        </Field>
      </div>

      <Field label="Description" htmlFor="monitor-description">
        <Input
          id="monitor-description"
          value={values.description ?? ''}
          onChange={(event) => update('description', event.target.value || null)}
          placeholder="Optional notes for your team"
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Method" htmlFor="monitor-method">
          <Select
            id="monitor-method"
            value={values.method}
            onChange={(event) => update('method', event.target.value as HttpMethod)}
          >
            {methods.map((method) => (
              <option key={method} value={method}>
                {method}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Expected status" htmlFor="monitor-status">
          <Input
            id="monitor-status"
            type="number"
            min={100}
            max={599}
            value={values.expected_status_code}
            onChange={(event) => update('expected_status_code', Number(event.target.value))}
          />
        </Field>

        <Field label="Check every (seconds)" htmlFor="monitor-interval" hint="Minimum 30s.">
          <Input
            id="monitor-interval"
            type="number"
            min={30}
            max={86400}
            value={values.check_interval}
            onChange={(event) => update('check_interval', Number(event.target.value))}
          />
        </Field>

        <Field label="Timeout (seconds)" htmlFor="monitor-timeout">
          <Input
            id="monitor-timeout"
            type="number"
            min={1}
            max={30}
            value={values.timeout_seconds}
            onChange={(event) => update('timeout_seconds', Number(event.target.value))}
          />
        </Field>
      </div>

      <div className="rounded-lg border border-edge bg-canvas p-3 sm:p-4">
        <p className="text-sm font-medium text-ink">Response validation (optional)</p>
        <p className="mt-0.5 text-xs text-muted">
          One assertion per line, e.g. <code className="rounded bg-panel px-1">status = ok</code>. Paths use dot
          notation and must match the JSON response.
        </p>
        <Textarea
          className="mt-2 min-h-16"
          value={assertionsText}
          onChange={(event) => setAssertionsText(event.target.value)}
          placeholder="data.healthy = true"
        />
      </div>

      <div className="rounded-lg border border-edge bg-canvas p-3 sm:p-4">
        <p className="text-sm font-medium text-ink">Request configuration (optional)</p>
        <p className="mt-0.5 text-xs text-muted">
          Headers, bodies and credentials are stored server-side and are never returned to the browser.
          {secretStatus?.configured
            ? ' A configuration is already saved — leave these blank to keep it unchanged.'
            : ''}
        </p>

        <div className="mt-3 space-y-3">
          <Field label="Request headers" htmlFor="monitor-headers" hint="One per line: Name: value">
            <Textarea
              id="monitor-headers"
              value={headersText}
              onChange={(event) => setHeadersText(event.target.value)}
              placeholder={'Accept: application/json'}
            />
          </Field>

          <Field label="Authentication" htmlFor="monitor-auth">
            <Select
              id="monitor-auth"
              value={authType}
              onChange={(event) => setAuthType(event.target.value as AuthType)}
            >
              <option value="none">None</option>
              <option value="bearer">Bearer token</option>
              <option value="api_key">API key header</option>
              <option value="basic">Basic auth</option>
            </Select>
          </Field>

          {authType === 'bearer' ? (
            <Field label="Token" htmlFor="monitor-token">
              <Input
                id="monitor-token"
                type="password"
                value={authToken}
                onChange={(event) => setAuthToken(event.target.value)}
                placeholder="••••••••"
                autoComplete="off"
              />
            </Field>
          ) : null}

          {authType === 'api_key' ? (
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <Field label="Header name" htmlFor="monitor-header-name">
                <Input
                  id="monitor-header-name"
                  value={authHeaderName}
                  onChange={(event) => setAuthHeaderName(event.target.value)}
                />
              </Field>
              <Field label="Header value" htmlFor="monitor-header-value">
                <Input
                  id="monitor-header-value"
                  type="password"
                  value={authHeaderValue}
                  onChange={(event) => setAuthHeaderValue(event.target.value)}
                  autoComplete="off"
                />
              </Field>
            </div>
          ) : null}

          {authType === 'basic' ? (
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <Field label="Username" htmlFor="monitor-user">
                <Input
                  id="monitor-user"
                  value={authUser}
                  onChange={(event) => setAuthUser(event.target.value)}
                  autoComplete="off"
                />
              </Field>
              <Field label="Password" htmlFor="monitor-pass">
                <Input
                  id="monitor-pass"
                  type="password"
                  value={authPass}
                  onChange={(event) => setAuthPass(event.target.value)}
                  autoComplete="off"
                />
              </Field>
            </div>
          ) : null}

          <Field label="Request body" htmlFor="monitor-body" hint="Sent for POST, PUT, PATCH and DELETE.">
            <Textarea
              id="monitor-body"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder={'{"ping": true}'}
            />
          </Field>
        </div>
      </div>

      <Toggle
        checked={values.is_active}
        onChange={(checked) => update('is_active', checked)}
        label="Monitor is active"
        description="Paused monitors keep their history but are not checked."
      />

      {localError || error ? (
        <p
          ref={errorRef}
          className="break-words rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger"
          role="alert"
        >
          {localError ?? error}
        </p>
      ) : null}

      {showActions ? (
        <div className="flex flex-col-reverse gap-2 border-t border-edge pt-4 sm:flex-row">
          <Button type="submit" loading={submitting}>
            {submitLabel}
          </Button>
          {onCancel ? (
            <Button type="button" variant="ghost" onClick={onCancel} disabled={submitting}>
              Cancel
            </Button>
          ) : null}
        </div>
      ) : null}
    </form>
  )
}
