import { useCallback, useEffect, useRef, useState } from 'react'

import { FormField } from '@/components/form'
import { Input } from '@/components/ui/input'
import { useUnsavedChangesGuard } from '@/lib/hooks/useUnsavedChangesGuard'
import {
  LIVE_DURATION_MAX_MINUTES,
  LIVE_DURATION_MIN_MINUTES,
  type SystemSettings,
} from '@/types/settings'

import { buildLiveStreamPayload } from '../serialize'
import { SettingsCard } from '../SettingsCard'
import { useLiveStreamMutation } from '../useSettings'

import { saveErrorMessage } from './labels'

/**
 * Minimum live duration (plan.md HA1, D3).
 *
 * Validated as the server does (measured 2026-12-02): a whole number from 1 to
 * 1440. The server's own message still lands on the field if it disagrees.
 */

function text(value: number | undefined): string {
  return typeof value === 'number' ? String(value) : ''
}

export function MinDurationCard({
  settings,
  canEdit,
}: {
  settings: SystemSettings
  canEdit: boolean
}) {
  const [value, setValue] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)
  const seededVersion = useRef<string | null>(null)

  const seed = useCallback((record: SystemSettings) => {
    seededVersion.current = record.updatedAt
    setValue(text(record.minLiveDurationMinutes))
    setFieldError(null)
  }, [])

  useEffect(() => {
    if (seededVersion.current === settings.updatedAt) return
    seed(settings)
  }, [settings, seed])

  const mutation = useLiveStreamMutation((saved) => {
    if (typeof saved.minLiveDurationMinutes === 'number') {
      setValue(String(saved.minLiveDurationMinutes))
    }
    setSavedMessage('Saved. It applies to live sessions from now on.')
  })

  const dirty = value.trim() !== text(settings.minLiveDurationMinutes)
  useUnsavedChangesGuard(dirty && canEdit)

  if (settings.minLiveDurationMinutes === undefined) {
    return (
      <SettingsCard title="Minimum live duration">
        <p className="text-body text-foreground-muted">
          This backend doesn&rsquo;t report the minimum live duration yet, so it
          can&rsquo;t be shown or changed here.
        </p>
      </SettingsCard>
    )
  }

  function submit() {
    const raw = value.trim()
    const parsed = Number(raw)
    if (raw === '' || !Number.isInteger(parsed)) {
      setFieldError('Enter a whole number of minutes.')
      return
    }
    if (parsed < LIVE_DURATION_MIN_MINUTES) {
      setFieldError('Must be at least 1 minute.')
      return
    }
    if (parsed > LIVE_DURATION_MAX_MINUTES) {
      setFieldError('Can’t be more than 1440 minutes (24 hours).')
      return
    }
    setFieldError(null)

    const payload = buildLiveStreamPayload(settings, {
      minLiveDurationMinutes: parsed,
    })
    if (!payload) return
    setSavedMessage(null)
    mutation.mutate(payload, {
      onError: (error) => setFieldError(saveErrorMessage(error)),
    })
  }

  return (
    <SettingsCard
      title="Minimum live duration"
      description="The shortest a live audio or video session can be, in minutes."
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
      onDiscard={() => seed(settings)}
      isDirty={dirty}
      isSaving={mutation.isPending}
      successMessage={dirty ? null : savedMessage}
      updatedAt={settings.updatedAt}
      updatedBy={settings.updatedBy}
    >
      <fieldset disabled={!canEdit} className="contents">
        <FormField
          id="minLiveDurationMinutes"
          label="Minutes"
          hint="A whole number from 1 to 1440 (24 hours)."
          error={fieldError ?? undefined}
        >
          <Input
            id="minLiveDurationMinutes"
            inputMode="numeric"
            className="max-w-40"
            value={value}
            onChange={(event) => {
              setValue(event.target.value)
              setFieldError(null)
              setSavedMessage(null)
            }}
          />
        </FormField>
      </fieldset>
    </SettingsCard>
  )
}
