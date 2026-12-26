import { z } from 'zod'

import {
  SMTP_PORT_MAX,
  SMTP_PORT_MIN,
  type SmtpSettings,
  type UpdateSmtpPayload,
} from '@/types/smtp'

/**
 * The Email (SMTP) form: values, validation and the PATCH body
 * (root plan.md M2, E3–E5, E8).
 *
 * Form field names match the API's on purpose, so a server `body/<field>`
 * error lands on the right control with no mapping table.
 */

export interface SmtpFormValues {
  isEnabled: boolean
  host: string
  /** A string while typing; validated and sent as a number. */
  port: string
  secure: boolean
  user: string
  /** Always starts empty. Sent only when typed (E3). */
  pass: string
  fromName: string
  fromEmail: string
}

export const SMTP_FORM_FIELDS = [
  'isEnabled',
  'host',
  'port',
  'secure',
  'user',
  'pass',
  'fromName',
  'fromEmail',
] as const

export const FROM_NAME_MAX = 100

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const SMTP_MESSAGES = {
  hostRequired: 'Enter the mail server, e.g. smtp.gmail.com.',
  hostSpaces: "A server name can't contain spaces.",
  port: `Use a whole number from ${SMTP_PORT_MIN} to ${SMTP_PORT_MAX}.`,
  userRequired: 'Enter the username for the mail server.',
  passFirstSave:
    'Enter the password. The first save from the panel needs it, because the server never shows the one in .env.',
  gmailSpaces:
    'Remove the spaces. Google shows App Passwords in groups of four, but the password itself has none.',
  fromEmail: 'Enter a valid email address, e.g. no-reply@callschat.com.',
  fromName: `Keep it to ${FROM_NAME_MAX} characters.`,
} as const

/** Values to show for a settings record. The password box is always empty. */
export function formValuesFrom(settings: SmtpSettings): SmtpFormValues {
  return {
    isEnabled: settings.isEnabled,
    host: settings.host ?? '',
    port: String(settings.port),
    secure: settings.secure,
    user: settings.user ?? '',
    pass: '',
    fromName: settings.fromName ?? '',
    fromEmail: settings.fromEmail ?? '',
  }
}

/** The first save from the panel: nothing is stored yet, the server reads `.env`. */
export function isFirstSave(settings: SmtpSettings): boolean {
  return settings.source === 'ENV_FALLBACK'
}

function isGmail(host: string): boolean {
  return /(^|\.)gmail\.com$|^smtp\.gmail\.com$/i.test(host.trim())
}

/**
 * Built per record: the password is required only on the first save (E5).
 * Host and username are required only while email is on — an operator may
 * switch email off without finishing the setup.
 */
export function makeSmtpFormSchema(options: { requirePassword: boolean }) {
  return z
    .object({
      isEnabled: z.boolean(),
      host: z.string(),
      port: z.string(),
      secure: z.boolean(),
      user: z.string(),
      pass: z.string(),
      fromName: z.string(),
      fromEmail: z.string(),
    })
    .superRefine((values, ctx) => {
      const host = values.host.trim()
      if (values.isEnabled && host === '') {
        ctx.addIssue({
          code: 'custom',
          path: ['host'],
          message: SMTP_MESSAGES.hostRequired,
        })
      } else if (/\s/.test(host)) {
        ctx.addIssue({
          code: 'custom',
          path: ['host'],
          message: SMTP_MESSAGES.hostSpaces,
        })
      }

      const port = values.port.trim()
      const portNumber = Number(port)
      if (
        !/^\d+$/.test(port) ||
        portNumber < SMTP_PORT_MIN ||
        portNumber > SMTP_PORT_MAX
      ) {
        ctx.addIssue({ code: 'custom', path: ['port'], message: SMTP_MESSAGES.port })
      }

      if (values.isEnabled && values.user.trim() === '') {
        ctx.addIssue({
          code: 'custom',
          path: ['user'],
          message: SMTP_MESSAGES.userRequired,
        })
      }

      const pass = values.pass.trim()
      if (options.requirePassword && pass === '') {
        ctx.addIssue({
          code: 'custom',
          path: ['pass'],
          message: SMTP_MESSAGES.passFirstSave,
        })
      } else if (pass !== '' && isGmail(host) && /\s/.test(pass)) {
        ctx.addIssue({
          code: 'custom',
          path: ['pass'],
          message: SMTP_MESSAGES.gmailSpaces,
        })
      }

      const fromEmail = values.fromEmail.trim()
      if (fromEmail !== '' && !EMAIL.test(fromEmail)) {
        ctx.addIssue({
          code: 'custom',
          path: ['fromEmail'],
          message: SMTP_MESSAGES.fromEmail,
        })
      }
      if (values.fromName.trim().length > FROM_NAME_MAX) {
        ctx.addIssue({
          code: 'custom',
          path: ['fromName'],
          message: SMTP_MESSAGES.fromName,
        })
      }
    })
}

function textOrNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/**
 * The PATCH body (E3, E4, E5).
 *
 * - First save from `.env`: **every** field plus the password, so the saved
 *   copy is complete whatever the server would otherwise keep (O1).
 * - Afterwards: only fields that differ from the record; `pass` only when a
 *   new one was typed. The masked value is never sent back.
 *
 * Returns `null` when there is nothing to send.
 */
export function buildSmtpPayload(
  values: SmtpFormValues,
  settings: SmtpSettings,
): UpdateSmtpPayload | null {
  const next = {
    isEnabled: values.isEnabled,
    host: textOrNull(values.host),
    port: Number(values.port.trim()),
    secure: values.secure,
    user: textOrNull(values.user),
    fromName: textOrNull(values.fromName),
    fromEmail: textOrNull(values.fromEmail),
  }
  const pass = values.pass.trim()

  if (isFirstSave(settings)) {
    return { ...next, ...(pass ? { pass } : {}) }
  }

  const payload: UpdateSmtpPayload = {}
  if (next.isEnabled !== settings.isEnabled) payload.isEnabled = next.isEnabled
  if (next.host !== settings.host) payload.host = next.host
  if (next.port !== settings.port) payload.port = next.port
  if (next.secure !== settings.secure) payload.secure = next.secure
  if (next.user !== settings.user) payload.user = next.user
  if (next.fromName !== settings.fromName) payload.fromName = next.fromName
  if (next.fromEmail !== settings.fromEmail) payload.fromEmail = next.fromEmail
  if (pass) payload.pass = pass

  return Object.keys(payload).length > 0 ? payload : null
}

/** `Name <email>`, as the server formats `fromFormatted`. */
export function formatFrom(name: string, email: string): string {
  const n = name.trim()
  const e = email.trim()
  if (!e) return n
  return n ? `${n} <${e}>` : e
}

/** E8: a hint, never a block. */
export function portSecurityHint(port: string, secure: boolean): string | null {
  const p = port.trim()
  if (p === '465' && !secure) {
    return 'Port 465 normally uses SSL/TLS on. Turn it on unless your provider says otherwise.'
  }
  if (p === '587' && secure) {
    return 'Port 587 normally uses SSL/TLS off (STARTTLS). Turn it off unless your provider says otherwise.'
  }
  return null
}
