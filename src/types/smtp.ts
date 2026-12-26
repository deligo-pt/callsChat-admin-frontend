import { z } from 'zod'

import { isoDateTime } from './common'

/**
 * Email (SMTP) settings — Super Admin only (root plan.md, M0).
 *
 * `GET/PATCH /admin/settings/smtp` and `POST /admin/settings/smtp/test`.
 *
 * The GET shape was measured on staging 26 Dec 2026 and matches the doc field
 * for field (staging was on `ENV_FALLBACK`). The PATCH and test responses are
 * taken from the doc alone: no save or test email has been sent to staging
 * (plan.md O1, O3, O5).
 *
 * Loose objects: a new server key must not take the page down.
 */

export const SMTP_SOURCES = ['DATABASE', 'ENV_FALLBACK', 'UNCONFIGURED'] as const
export const smtpSourceSchema = z.enum(SMTP_SOURCES)
export type SmtpSource = z.infer<typeof smtpSourceSchema>

export const SMTP_PORT_MIN = 1
export const SMTP_PORT_MAX = 65535
export const SMTP_TEST_NOTE_MAX = 500

export const smtpDiagnosticsSchema = z.looseObject({
  lastTestStatus: z.enum(['SUCCESS', 'FAILED']).nullable(),
  lastTestMessage: z.string().nullable(),
  lastTestedAt: isoDateTime.nullable(),
})

export const smtpSettingsSchema = z.looseObject({
  id: z.string(),
  isEnabled: z.boolean(),
  host: z.string().nullable(),
  port: z.number().int(),
  secure: z.boolean(),
  user: z.string().nullable(),
  /** e.g. `"••••••••••••abcd"`. Shown as a placeholder, never sent back. */
  passMasked: z.string().nullable(),
  hasPassword: z.boolean(),
  fromName: z.string().nullable(),
  fromEmail: z.string().nullable(),
  fromFormatted: z.string(),
  source: smtpSourceSchema,
  isConfigured: z.boolean(),
  diagnostics: smtpDiagnosticsSchema,
  updatedAt: isoDateTime.nullable(),
  updatedBy: z.string().nullable(),
})
export type SmtpSettings = z.infer<typeof smtpSettingsSchema>

export const smtpSettingsResponseSchema = z.looseObject({
  success: z.literal(true),
  data: smtpSettingsSchema,
})

/** ⚠️ From the doc — no PATCH has been sent to staging yet. */
export const smtpMutationResponseSchema = z.looseObject({
  success: z.literal(true),
  message: z.string().optional(),
  data: smtpSettingsSchema,
})

export const smtpTestResultSchema = z.looseObject({
  recipient: z.string(),
  host: z.string().nullable(),
  port: z.number().int(),
  from: z.string(),
  messageId: z.string().nullable(),
  status: z.enum(['SUCCESS', 'FAILED']),
  deliveredAt: isoDateTime,
})
export type SmtpTestResult = z.infer<typeof smtpTestResultSchema>

/** ⚠️ From the doc — no test email has been sent from staging yet. */
export const smtpTestResponseSchema = z.looseObject({
  success: z.literal(true),
  message: z.string().optional(),
  data: smtpTestResultSchema,
})

/**
 * Every field optional — the panel sends only what changed (plan.md E4).
 * `pass` is sent only when the admin typed a new one; `null` clears it (E3).
 */
export interface UpdateSmtpPayload {
  isEnabled?: boolean
  host?: string | null
  port?: number
  secure?: boolean
  user?: string | null
  pass?: string | null
  fromName?: string | null
  fromEmail?: string | null
}

export interface TestSmtpPayload {
  toEmail: string
  message?: string
}

export type SmtpPresetId = 'GMAIL' | 'SES' | 'SENDGRID' | 'MAILGUN' | 'CUSTOM'

export interface SmtpPreset {
  readonly id: SmtpPresetId
  readonly label: string
  /** `null` for SES (built from the region) and Custom (typed by hand). */
  readonly host: string | null
  readonly port: number | null
  readonly secure: boolean | null
  /** Only SendGrid fixes the username. */
  readonly user?: string
  readonly note?: string
}

/** Quick provider presets from doc §4.2. They fill the form; Save sends them. */
export const SMTP_PRESETS: readonly SmtpPreset[] = [
  {
    id: 'GMAIL',
    label: 'Gmail / Google Workspace',
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    note: 'Needs a 16-character Google App Password, without spaces.',
  },
  {
    id: 'SES',
    label: 'Amazon SES',
    host: null,
    port: 587,
    secure: false,
    note: 'Pick the AWS region your SES account sends from.',
  },
  {
    id: 'SENDGRID',
    label: 'SendGrid',
    host: 'smtp.sendgrid.net',
    port: 587,
    secure: false,
    user: 'apikey',
    note: 'The username is always "apikey"; the password is your SendGrid API key.',
  },
  {
    id: 'MAILGUN',
    label: 'Mailgun',
    host: 'smtp.mailgun.org',
    port: 587,
    secure: false,
  },
  {
    id: 'CUSTOM',
    label: 'Custom SMTP',
    host: null,
    port: null,
    secure: null,
    note: 'Use port 465 with SSL/TLS on, or 587 with it off (STARTTLS).',
  },
]

/** `email-smtp.<region>.amazonaws.com` — the SES host for a region. */
export function sesHost(region: string): string {
  return `email-smtp.${region.trim()}.amazonaws.com`
}
