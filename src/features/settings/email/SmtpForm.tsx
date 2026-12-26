import { zodResolver } from '@hookform/resolvers/zod'
import { AlertTriangle, Info } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'

import { applyServerFieldErrors } from '@/api/formErrors'
import { ConfirmActionDialog } from '@/components/feedback'
import { fieldAria, FormField } from '@/components/form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { Switch } from '@/components/ui/switch'
import { useUnsavedChangesGuard } from '@/lib/hooks/useUnsavedChangesGuard'
import { cn } from '@/lib/cn'
import {
  SMTP_PRESETS,
  sesHost,
  type SmtpPresetId,
  type SmtpSettings,
  type UpdateSmtpPayload,
} from '@/types/smtp'

import { SettingsCard } from '../SettingsCard'

import {
  buildSmtpPayload,
  formatFrom,
  formValuesFrom,
  isFirstSave,
  makeSmtpFormSchema,
  portSecurityHint,
  SMTP_FORM_FIELDS,
  type SmtpFormValues,
} from './smtpFormModel'
import { useSmtpMutation } from './useSmtpSettings'

/**
 * The mail server form (root plan.md M2).
 *
 * One Save for everything, the enable switch included: on staging every save
 * is the first save while the server reads `.env`, and keeping the switch in
 * the form means the first-save rule (E5) covers it too. Turning email off
 * asks first (E6). Removing the saved password is its own confirmed action
 * (E3).
 */

/** The one PATCH whose body is only `{ pass: null }`. */
function isRemovePassword(payload: UpdateSmtpPayload): boolean {
  const keys = Object.keys(payload)
  return keys.length === 1 && keys[0] === 'pass' && payload.pass === null
}

type Pending =
  { kind: 'disable'; payload: UpdateSmtpPayload } | { kind: 'removePassword' } | null

export function SmtpForm({
  settings,
  onDirtyChange,
}: {
  settings: SmtpSettings
  /** M3's test card needs to know about unsaved edits. */
  onDirtyChange?: (dirty: boolean) => void
}) {
  const firstSave = isFirstSave(settings)
  const schema = useMemo(
    () => makeSmtpFormSchema({ requirePassword: firstSave }),
    [firstSave],
  )
  const form = useForm<SmtpFormValues>({
    resolver: zodResolver(schema),
    defaultValues: formValuesFrom(settings),
  })

  const [savedMessage, setSavedMessage] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending>(null)
  const [preset, setPreset] = useState<SmtpPresetId | null>(null)
  const [sesRegion, setSesRegion] = useState('')

  /* Re-seed only when the server record changes, keeping anything being typed. */
  const seededVersion = useRef<string | null>(settings.updatedAt)
  const seed = useCallback(
    (record: SmtpSettings) => {
      seededVersion.current = record.updatedAt
      form.reset(formValuesFrom(record), { keepDirtyValues: true })
    },
    [form],
  )
  useEffect(() => {
    if (seededVersion.current === settings.updatedAt) return
    seed(settings)
  }, [settings, seed])

  const mutation = useSmtpMutation((saved, payload) => {
    if (isRemovePassword(payload)) {
      /* Keep any edits in progress; only the record underneath moved. */
      seed(saved)
      setSavedMessage('Saved password removed.')
      return
    }
    /* Clear the password box: the server's record is the truth now. */
    form.reset(formValuesFrom(saved))
    seededVersion.current = saved.updatedAt
    setPreset(null)
    setSavedMessage('Saved. The server is using these settings now.')
  })

  const isDirty = form.formState.isDirty
  useUnsavedChangesGuard(isDirty)
  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const [isEnabled, port, secure, fromName, fromEmail] = useWatch({
    control: form.control,
    name: ['isEnabled', 'port', 'secure', 'fromName', 'fromEmail'],
  })
  const portHint = portSecurityHint(port, secure)
  const preview = formatFrom(fromName, fromEmail)
  const errors = form.formState.errors

  async function send(payload: UpdateSmtpPayload) {
    try {
      await mutation.mutateAsync(payload)
      setPending(null)
    } catch (error) {
      setPending(null)
      applyServerFieldErrors(error, form.setError, SMTP_FORM_FIELDS)
    }
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setSavedMessage(null)
    mutation.reset()
    const payload = buildSmtpPayload(values, settings)
    if (!payload) {
      form.reset(formValuesFrom(settings))
      return
    }
    if (settings.isEnabled && payload.isEnabled === false) {
      setPending({ kind: 'disable', payload })
      return
    }
    await send(payload)
  })

  function applyPreset(id: SmtpPresetId) {
    const choice = SMTP_PRESETS.find((p) => p.id === id)
    if (!choice) return
    setPreset(id)
    const opts = { shouldDirty: true, shouldValidate: false } as const
    if (choice.host) form.setValue('host', choice.host, opts)
    if (id === 'SES') {
      form.setValue('host', sesRegion.trim() ? sesHost(sesRegion) : '', opts)
    }
    if (choice.port !== null) form.setValue('port', String(choice.port), opts)
    if (choice.secure !== null) form.setValue('secure', choice.secure, opts)
    if (choice.user) form.setValue('user', choice.user, opts)
  }

  const chosen = SMTP_PRESETS.find((p) => p.id === preset)
  const canRemovePassword = settings.hasPassword && !firstSave

  return (
    <>
      <SettingsCard
        title="Mail server"
        description={
          firstSave
            ? "Filled in from the server's .env file. Enter the password to make the first save."
            : 'Changes take effect as soon as you save.'
        }
        onSubmit={(event) => void onSubmit(event)}
        onDiscard={() => {
          form.reset(formValuesFrom(settings))
          setPreset(null)
        }}
        isDirty={isDirty}
        isSaving={mutation.isPending && pending?.kind !== 'removePassword'}
        error={pending ? null : mutation.error}
        successMessage={isDirty ? null : savedMessage}
        hideUpdated
        footerExtra={
          canRemovePassword ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                mutation.reset()
                setPending({ kind: 'removePassword' })
              }}
            >
              Remove saved password
            </Button>
          ) : null
        }
      >
        <div className="space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <label htmlFor="isEnabled" className="block text-body-strong">
                Send emails
              </label>
              <p id="isEnabled-hint" className="text-caption text-foreground-muted">
                {isEnabled
                  ? 'On — recovery codes and admin verification emails go out.'
                  : 'Off — recovery email codes and admin verification emails are blocked.'}
              </p>
            </div>
            <Controller
              control={form.control}
              name="isEnabled"
              render={({ field }) => (
                <Switch
                  id="isEnabled"
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  aria-describedby="isEnabled-hint"
                />
              )}
            />
          </div>

          <fieldset className="space-y-3">
            <legend className="text-body-strong">Fill in for a provider</legend>
            <div className="flex flex-wrap gap-2" data-testid="smtp-presets">
              {SMTP_PRESETS.map((p) => (
                <Button
                  key={p.id}
                  type="button"
                  size="sm"
                  variant={preset === p.id ? 'default' : 'outline'}
                  aria-pressed={preset === p.id}
                  onClick={() => applyPreset(p.id)}
                >
                  {p.label}
                </Button>
              ))}
            </div>
            {preset === 'SES' ? (
              <FormField
                id="sesRegion"
                label="AWS region"
                hint={
                  sesRegion.trim()
                    ? `Server: ${sesHost(sesRegion)}`
                    : 'e.g. eu-west-1 — fills in the server name.'
                }
              >
                <Input
                  {...fieldAria('sesRegion', true, false)}
                  value={sesRegion}
                  autoComplete="off"
                  onChange={(event) => {
                    setSesRegion(event.target.value)
                    const region = event.target.value.trim()
                    form.setValue('host', region ? sesHost(region) : '', {
                      shouldDirty: true,
                    })
                  }}
                />
              </FormField>
            ) : null}
            {chosen?.note ? (
              <p
                className="flex gap-2 text-caption text-foreground-muted"
                data-testid="smtp-preset-note"
              >
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {chosen.note}
              </p>
            ) : (
              <p className="text-caption text-foreground-muted">
                Fills the server, port and SSL/TLS below. Nothing is saved until you
                press Save.
              </p>
            )}
          </fieldset>

          <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
            <FormField
              id="host"
              label="Server (host)"
              required={isEnabled}
              hint="e.g. smtp.gmail.com"
              error={errors.host?.message}
            >
              <Input
                {...fieldAria('host', true, Boolean(errors.host))}
                {...form.register('host')}
                autoComplete="off"
                spellCheck={false}
              />
            </FormField>

            <FormField
              id="port"
              label="Port"
              required
              hint="1–65535. Usually 587, or 465 with SSL/TLS."
              error={errors.port?.message}
            >
              <Input
                {...fieldAria('port', true, Boolean(errors.port))}
                {...form.register('port')}
                inputMode="numeric"
                autoComplete="off"
              />
            </FormField>

            <div className="space-y-2 md:col-span-2">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <label htmlFor="secure" className="block text-body-strong">
                    Use SSL/TLS (port 465)
                  </label>
                  <p id="secure-hint" className="text-caption text-foreground-muted">
                    Off for port 587, which upgrades the connection with STARTTLS.
                  </p>
                </div>
                <Controller
                  control={form.control}
                  name="secure"
                  render={({ field }) => (
                    <Switch
                      id="secure"
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      aria-describedby="secure-hint"
                    />
                  )}
                />
              </div>
              {portHint ? (
                <p
                  className="flex gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-caption text-warning-foreground"
                  data-testid="smtp-port-hint"
                >
                  <AlertTriangle
                    className="mt-0.5 size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  {portHint}
                </p>
              ) : null}
            </div>

            <FormField
              id="user"
              label="Username"
              required={isEnabled}
              hint="Usually the full email address of the sending account."
              error={errors.user?.message}
            >
              <Input
                {...fieldAria('user', true, Boolean(errors.user))}
                {...form.register('user')}
                autoComplete="off"
                spellCheck={false}
              />
            </FormField>

            <FormField
              id="pass"
              label="Password"
              required={firstSave}
              hint={
                settings.hasPassword && !firstSave
                  ? 'Leave empty to keep the saved password.'
                  : firstSave
                    ? 'Needed once: the server never shows the .env password.'
                    : 'No password is saved yet.'
              }
              error={errors.pass?.message}
            >
              <PasswordInput
                {...fieldAria('pass', true, Boolean(errors.pass))}
                {...form.register('pass')}
                autoComplete="new-password"
                spellCheck={false}
                placeholder={
                  settings.hasPassword && settings.passMasked && !firstSave
                    ? settings.passMasked
                    : 'Enter SMTP password'
                }
              />
            </FormField>

            <FormField
              id="fromName"
              label="Sender name"
              hint="What people see as the sender, e.g. CallsChat."
              error={errors.fromName?.message}
            >
              <Input
                {...fieldAria('fromName', true, Boolean(errors.fromName))}
                {...form.register('fromName')}
                autoComplete="off"
              />
            </FormField>

            <FormField
              id="fromEmail"
              label="Sender email"
              hint="Some providers only allow the account's own address."
              error={errors.fromEmail?.message}
            >
              <Input
                type="email"
                {...fieldAria('fromEmail', true, Boolean(errors.fromEmail))}
                {...form.register('fromEmail')}
                autoComplete="off"
                spellCheck={false}
              />
            </FormField>

            <div className="md:col-span-2">
              <p className="text-caption text-foreground-muted">
                Emails will come from
              </p>
              <p
                className={cn(
                  'text-body break-all',
                  preview ? 'text-foreground' : 'text-foreground-muted',
                )}
                data-testid="smtp-from-preview"
                aria-live="polite"
              >
                {preview || 'Not set'}
              </p>
            </div>
          </div>
        </div>
      </SettingsCard>

      <ConfirmActionDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setPending(null)
        }}
        reason="none"
        severity="critical"
        loading={mutation.isPending}
        title={
          pending?.kind === 'removePassword'
            ? 'Remove the saved password?'
            : 'Turn email off?'
        }
        target={
          pending?.kind === 'removePassword'
            ? `The password for ${settings.user ?? 'this mail server'}`
            : 'Every email the server sends'
        }
        effect={
          pending?.kind === 'removePassword'
            ? 'The server can no longer sign in to the mail server, so no email goes out until a new password is saved.'
            : 'Disabling SMTP will block Recovery Email OTP and Admin verification emails until it is turned back on.'
        }
        confirmLabel={
          pending?.kind === 'removePassword' ? 'Remove password' : 'Turn email off'
        }
        onConfirm={() => {
          if (pending?.kind === 'disable') void send(pending.payload)
          else if (pending?.kind === 'removePassword') {
            void send({ pass: null })
          }
        }}
      />
    </>
  )
}
