import { zodResolver } from '@hookform/resolvers/zod'
import { AlertTriangle, CheckCircle2, Send, XCircle } from 'lucide-react'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'

import { applyServerFieldErrors, formLevelMessage } from '@/api/formErrors'
import { useAuth } from '@/auth/useAuth'
import { DateTime, KeyValueGrid } from '@/components/display'
import { fieldAria, FormField } from '@/components/form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  SMTP_TEST_NOTE_MAX,
  type SmtpSettings,
  type SmtpTestResult,
} from '@/types/smtp'

import { SettingsCard } from '../SettingsCard'

import { useSendTestEmail } from './useSmtpSettings'

/**
 * Send a test email (root plan.md M3, E9).
 *
 * The server tests the **saved** settings. The Send button is never disabled
 * (house rule): pressing it while there are unsaved edits, email is off, or
 * the setup is incomplete explains why and sends nothing.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const TEST_MESSAGES = {
  toEmail: 'Enter the email address to send the test to.',
  toEmailInvalid: 'Enter a valid email address.',
  note: `Keep the note to ${SMTP_TEST_NOTE_MAX} characters.`,
  unsaved:
    'Save or discard your changes first — the test uses the saved settings, not what is in the form.',
  off: 'Email is switched off. Turn it on and save before sending a test.',
  notConfigured:
    "The mail server isn't fully set up yet: it needs a host, a username and a saved password.",
} as const

const schema = z.object({
  toEmail: z
    .string()
    .trim()
    .min(1, TEST_MESSAGES.toEmail)
    .refine((value) => EMAIL.test(value), TEST_MESSAGES.toEmailInvalid),
  message: z.string().max(SMTP_TEST_NOTE_MAX, TEST_MESSAGES.note),
})
type Values = z.infer<typeof schema>

const FIELDS = ['toEmail', 'message'] as const

export function TestEmailCard({
  settings,
  formIsDirty,
}: {
  settings: SmtpSettings
  /** Unsaved edits in the mail server form. */
  formIsDirty: boolean
}) {
  const { admin } = useAuth()
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { toEmail: admin?.email ?? '', message: '' },
  })
  const mutation = useSendTestEmail()
  const [blocked, setBlocked] = useState<string | null>(null)
  const [result, setResult] = useState<SmtpTestResult | null>(null)

  const note = useWatch({ control: form.control, name: 'message' })
  const errors = form.formState.errors

  function whyNot(): string | null {
    if (formIsDirty) return TEST_MESSAGES.unsaved
    if (!settings.isEnabled) return TEST_MESSAGES.off
    if (!settings.isConfigured) return TEST_MESSAGES.notConfigured
    return null
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setResult(null)
    mutation.reset()
    const reason = whyNot()
    setBlocked(reason)
    if (reason) return
    try {
      const { result: delivered } = await mutation.mutateAsync({
        toEmail: values.toEmail,
        ...(values.message.trim() ? { message: values.message } : {}),
      })
      setResult(delivered)
    } catch (error) {
      applyServerFieldErrors(error, form.setError, FIELDS)
    }
  })

  const failure = formLevelMessage(
    mutation.error,
    'The test email could not be sent. Please try again.',
  )

  return (
    <SettingsCard
      title="Send a test email"
      description="Sends a real email with the saved settings, so you can see delivery works. The result is recorded below."
      hideUpdated
    >
      <form
        noValidate
        className="space-y-5"
        onSubmit={(event) => void onSubmit(event)}
        aria-label="Send a test email"
      >
        <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
          <FormField
            id="toEmail"
            label="Send to"
            required
            hint="Defaults to your own address."
            error={errors.toEmail?.message}
          >
            <Input
              type="email"
              {...fieldAria('toEmail', true, Boolean(errors.toEmail))}
              {...form.register('toEmail')}
              autoComplete="email"
              spellCheck={false}
            />
          </FormField>

          <FormField
            id="message"
            label="Note (optional)"
            hint={`${note.length} / ${SMTP_TEST_NOTE_MAX} — added to the test email.`}
            error={errors.message?.message}
            className="md:col-span-2"
          >
            <Textarea
              rows={2}
              {...fieldAria('message', true, Boolean(errors.message))}
              {...form.register('message')}
            />
          </FormField>
        </div>

        {blocked ? (
          <p
            role="alert"
            className="flex gap-2 rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-caption text-warning-foreground"
            data-testid="smtp-test-blocked"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {blocked}
          </p>
        ) : null}

        {failure ? (
          <div
            role="alert"
            className="flex gap-2 rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-caption text-danger-foreground"
            data-testid="smtp-test-failed"
          >
            <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0 space-y-1">
              <p className="text-body-strong">The test email was not delivered</p>
              <p className="break-words">{failure}</p>
            </div>
          </div>
        ) : null}

        {result ? (
          <div
            role="status"
            className="space-y-3 rounded-lg border border-success/30 bg-success-soft px-4 py-3 text-success-foreground"
            data-testid="smtp-test-delivered"
          >
            <p className="flex items-center gap-2 text-body-strong">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              Test email delivered to {result.recipient}
            </p>
            <KeyValueGrid
              columns={2}
              className="text-foreground"
              items={[
                {
                  label: 'Server',
                  value: result.host ? `${result.host}:${result.port}` : '—',
                },
                {
                  label: 'From',
                  value: <span className="break-all">{result.from}</span>,
                },
                {
                  label: 'Message ID',
                  value: (
                    <span className="font-mono text-caption break-all">
                      {result.messageId ?? '—'}
                    </span>
                  ),
                },
                {
                  label: 'Delivered at',
                  value: <DateTime value={result.deliveredAt} timeZone="Asia/Dhaka" />,
                },
              ]}
            />
          </div>
        ) : null}

        <div className="flex justify-end">
          <Button type="submit" loading={mutation.isPending}>
            <Send className="size-4" aria-hidden="true" />
            Send test email
          </Button>
        </div>
      </form>
    </SettingsCard>
  )
}
