import { http, HttpResponse } from 'msw'

import type { SmtpSettings, SmtpSource } from '@/types/smtp'

import { currentMockAdmin } from './auth'
import { API_PREFIX, applyScenario, errorResponse } from './shared'

/**
 * Email (SMTP) settings mock (root plan.md M0).
 *
 * Seeded like staging on 26 Dec 2026: enabled, Gmail on 587, a password in
 * the server's `.env`, nothing saved from the panel yet (`ENV_FALLBACK`).
 *
 * Measured: the GET shape and the 401. Everything else — validation wording,
 * the test-email errors, and what a first save stores — is from the doc or a
 * guess in the server's zod style, marked ⚠️ (plan.md O1, O3).
 *
 * Switches for e2e, read from `sessionStorage`:
 * - `mock.smtp.failGet` — every GET answers 500 while set.
 * - `mock.smtp.serverFieldError` — the next PATCHes answer 400
 *   `body/host The server rejected this host.` while set (field mapping test).
 * - `mock.smtp.seed` — `DATABASE` or `UNCONFIGURED` to start from that state
 *   instead of `ENV_FALLBACK` (read when no saved mock state exists).
 */

const STATE_KEY = 'callschat.mock.smtp'
const MASK = '••••••••••••'

/** The server's built-in `.env` values the fallback reads. */
const ENV = {
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,
  user: 'no-reply@callschat.com',
  pass: 'envpassword-abcd',
  fromName: 'CallsChat',
  fromEmail: 'no-reply@callschat.com',
}

interface Stored {
  /** Whether anything has been saved from the panel (the DB row exists). */
  saved: boolean
  isEnabled: boolean
  host: string | null
  port: number
  secure: boolean
  user: string | null
  /** Plain text in the mock only, to prove it never comes back out. */
  pass: string | null
  fromName: string | null
  fromEmail: string | null
  diagnostics: SmtpSettings['diagnostics']
  updatedAt: string | null
  updatedBy: string | null
}

const NO_DIAGNOSTICS = {
  lastTestStatus: null,
  lastTestMessage: null,
  lastTestedAt: null,
}

function flag(key: string): string | null {
  try {
    return globalThis.sessionStorage?.getItem(key) ?? null
  } catch {
    return null
  }
}

function seed(): Stored {
  const base: Stored = {
    saved: false,
    isEnabled: true,
    host: null,
    port: 587,
    secure: false,
    user: null,
    pass: null,
    fromName: null,
    fromEmail: null,
    diagnostics: { ...NO_DIAGNOSTICS },
    updatedAt: '2026-12-26T13:18:51.439Z',
    updatedBy: null,
  }
  const choice = flag('mock.smtp.seed')
  if (choice === 'UNCONFIGURED') return { ...base, isEnabled: false }
  if (choice === 'DATABASE') {
    return {
      ...base,
      saved: true,
      host: 'smtp.gmail.com',
      user: 'mailer@callschat.com',
      pass: 'savedpassword-wxyz',
      fromName: 'CallsChat',
      fromEmail: 'no-reply@callschat.com',
      diagnostics: {
        lastTestStatus: 'SUCCESS',
        lastTestMessage:
          'Test email delivered to admin@callschat.com via smtp.gmail.com:587 (Message ID: <mock-1@gmail.com>).',
        lastTestedAt: '2026-12-26T09:20:00.000Z',
      },
      updatedAt: '2026-12-26T09:19:45.000Z',
      updatedBy: 'cmt8orkov00004upco3oifg2v',
    }
  }
  return base
}

function load(): Stored {
  try {
    const raw = globalThis.localStorage?.getItem(STATE_KEY)
    if (raw) return JSON.parse(raw) as Stored
  } catch {
    /* fall through */
  }
  return seed()
}

let state = load()

function persist(): void {
  try {
    globalThis.localStorage?.setItem(STATE_KEY, JSON.stringify(state))
  } catch {
    /* in-memory only */
  }
}

/** Restores the seed. For tests. */
export function resetSmtpMock(): void {
  state = seed()
  try {
    globalThis.localStorage?.removeItem(STATE_KEY)
  } catch {
    /* ignore */
  }
}

/** What the server would actually send with: the DB row, or the `.env`. */
function effective() {
  const usingEnv = !state.saved && state.isEnabled
  const host = usingEnv ? ENV.host : state.host
  const port = usingEnv ? ENV.port : state.port
  const secure = usingEnv ? ENV.secure : state.secure
  const user = usingEnv ? ENV.user : state.user
  const pass = usingEnv ? ENV.pass : state.pass
  const fromName = usingEnv ? ENV.fromName : state.fromName
  const fromEmail = usingEnv ? ENV.fromEmail : state.fromEmail
  const isConfigured = Boolean(host && user && pass)
  const source: SmtpSource = usingEnv
    ? 'ENV_FALLBACK'
    : state.saved && isConfigured
      ? 'DATABASE'
      : 'UNCONFIGURED'
  return { host, port, secure, user, pass, fromName, fromEmail, isConfigured, source }
}

function formatFrom(name: string | null, email: string | null): string {
  if (!email) return name ?? ''
  return name ? `${name} <${email}>` : email
}

function view(): SmtpSettings {
  const e = effective()
  return {
    id: 'primary',
    isEnabled: state.isEnabled,
    host: e.host,
    port: e.port,
    secure: e.secure,
    user: e.user,
    passMasked: e.pass ? `${MASK}${e.pass.slice(-4)}` : null,
    hasPassword: Boolean(e.pass),
    fromName: e.fromName,
    fromEmail: e.fromEmail,
    fromFormatted: formatFrom(e.fromName, e.fromEmail),
    source: e.source,
    isConfigured: e.isConfigured,
    diagnostics: state.diagnostics,
    updatedAt: state.updatedAt,
    updatedBy: state.updatedBy,
  }
}

function superAdminGuard(): Response | null {
  const admin = currentMockAdmin()
  if (!admin) {
    return errorResponse(
      401,
      'UNAUTHORIZED',
      'Missing or malformed Authorization token',
    )
  }
  if (admin.role !== 'SUPER_ADMIN') {
    return errorResponse(
      403,
      'FORBIDDEN',
      'Access Denied: Requires SUPER_ADMIN privileges',
    )
  }
  return null
}

const VALIDATION = 'FST_ERR_VALIDATION' as const
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function typeName(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const raw = await request.text()
  if (raw.trim() === '') return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
      return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}

/** ⚠️ zod-style wording, as the other measured routes use; unmeasured here (O3). */
function validatePatch(body: Record<string, unknown>): string[] {
  const issues: string[] = []
  const boolField = (key: string) => {
    if (key in body && typeof body[key] !== 'boolean') {
      issues.push(`body/${key} Expected boolean, received ${typeName(body[key])}`)
    }
  }
  const textField = (key: string) => {
    if (key in body && body[key] !== null && typeof body[key] !== 'string') {
      issues.push(`body/${key} Expected string, received ${typeName(body[key])}`)
    }
  }
  boolField('isEnabled')
  boolField('secure')
  for (const key of ['host', 'user', 'pass', 'fromName', 'fromEmail']) textField(key)
  if ('port' in body) {
    const port = body['port']
    if (typeof port !== 'number') {
      issues.push(`body/port Expected number, received ${typeName(port)}`)
    } else if (!Number.isInteger(port)) {
      issues.push('body/port Expected integer, received float')
    } else if (port < 1) {
      issues.push('body/port Number must be greater than or equal to 1')
    } else if (port > 65535) {
      issues.push('body/port Number must be less than or equal to 65535')
    }
  }
  const from = body['fromEmail']
  if (typeof from === 'string' && from.trim() !== '' && !EMAIL.test(from.trim())) {
    issues.push('body/fromEmail Invalid email')
  }
  return issues
}

function blankToNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

export const smtpHandlers = [
  http.get(`${API_PREFIX}/admin/settings/smtp`, async () => {
    const scenario = await applyScenario()
    if (scenario) return scenario
    const denied = superAdminGuard()
    if (denied) return denied
    if (flag('mock.smtp.failGet')) {
      return errorResponse(
        500,
        'INTERNAL_ERROR',
        'The mock backend returned a failure.',
      )
    }
    return HttpResponse.json({ success: true, data: view() })
  }),

  http.patch(`${API_PREFIX}/admin/settings/smtp`, async ({ request }) => {
    const scenario = await applyScenario()
    if (scenario) return scenario
    const denied = superAdminGuard()
    if (denied) return denied

    const body = await readBody(request)
    if (!body)
      return errorResponse(400, VALIDATION, 'body/ Expected object, received null')
    if (flag('mock.smtp.serverFieldError')) {
      return errorResponse(400, VALIDATION, 'body/host The server rejected this host.')
    }
    const issues = validatePatch(body)
    if (issues.length > 0) return errorResponse(400, VALIDATION, issues.join(', '))

    /*
     * ⚠️ O1: what the server stores on the first save from the fallback is
     * unmeasured. The mock takes the cautious reading — the row starts from
     * the `.env` values EXCEPT the password, so a first save without `pass`
     * leaves the panel copy with none. The page refuses that save (E5).
     */
    if (!state.saved) {
      state = {
        ...state,
        saved: true,
        host: ENV.host,
        port: ENV.port,
        secure: ENV.secure,
        user: ENV.user,
        pass: null,
        fromName: ENV.fromName,
        fromEmail: ENV.fromEmail,
      }
    }

    if (typeof body['isEnabled'] === 'boolean') state.isEnabled = body['isEnabled']
    if (typeof body['secure'] === 'boolean') state.secure = body['secure']
    if (typeof body['port'] === 'number') state.port = body['port']
    for (const key of ['host', 'user', 'fromName', 'fromEmail'] as const) {
      if (key in body) state[key] = blankToNull(body[key])
    }
    if ('pass' in body) {
      const pass = body['pass']
      if (pass === null || pass === '') state.pass = null
      else if (typeof pass === 'string' && !pass.startsWith('••••'))
        state.pass = pass.trim()
      /* A `••••` value keeps the stored password, as the doc says. */
    }

    state.diagnostics = { ...NO_DIAGNOSTICS }
    state.updatedAt = new Date().toISOString()
    state.updatedBy = currentMockAdmin()?.id ?? null
    persist()

    return HttpResponse.json({
      success: true,
      message: 'SMTP configuration updated successfully.',
      data: view(),
    })
  }),

  http.post(`${API_PREFIX}/admin/settings/smtp/test`, async ({ request }) => {
    const scenario = await applyScenario()
    if (scenario) return scenario
    const denied = superAdminGuard()
    if (denied) return denied

    const body = await readBody(request)
    if (!body)
      return errorResponse(400, VALIDATION, 'body/ Expected object, received null')
    const to = body['toEmail']
    if (to === undefined) return errorResponse(400, VALIDATION, 'body/toEmail Required')
    if (typeof to !== 'string') {
      return errorResponse(
        400,
        VALIDATION,
        `body/toEmail Expected string, received ${typeName(to)}`,
      )
    }
    if (!EMAIL.test(to.trim()))
      return errorResponse(400, VALIDATION, 'body/toEmail Invalid email')
    const note = body['message']
    if (note !== undefined && (typeof note !== 'string' || note.length > 500)) {
      return errorResponse(
        400,
        VALIDATION,
        'body/message String must contain at most 500 character(s)',
      )
    }

    const e = effective()
    const now = new Date().toISOString()
    const fail = (message: string) => {
      state.diagnostics = {
        lastTestStatus: 'FAILED',
        lastTestMessage: message,
        lastTestedAt: now,
      }
      persist()
      return errorResponse(400, 'BAD_REQUEST', message)
    }

    /* ⚠️ Wording guessed (O3). */
    if (!state.isEnabled) {
      return fail('SMTP delivery is disabled. Enable it before sending a test email.')
    }
    if (!e.isConfigured) {
      return fail('SMTP is not configured: host, user and password are all required.')
    }
    const recipient = to.trim()
    if (recipient.toLowerCase().endsWith('@fail.example.com')) {
      return fail(
        `SMTP delivery test failed: Invalid login: 535-5.7.8 Username and Password not accepted (${e.host}:${e.port}).`,
      )
    }

    const messageId = `<mock-${Date.now()}@${e.host ?? 'smtp'}>`
    const from = formatFrom(e.fromName, e.fromEmail)
    state.diagnostics = {
      lastTestStatus: 'SUCCESS',
      lastTestMessage: `Test email delivered to ${recipient} via ${e.host}:${e.port} (Message ID: ${messageId}).`,
      lastTestedAt: now,
    }
    persist()

    return HttpResponse.json({
      success: true,
      message: `Test email delivered successfully to ${recipient}.`,
      data: {
        recipient,
        host: e.host,
        port: e.port,
        from,
        messageId,
        status: 'SUCCESS',
        deliveredAt: now,
      },
    })
  }),
]
