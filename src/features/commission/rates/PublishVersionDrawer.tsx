import { useState } from 'react'
import { toast } from 'sonner'

import { isAppError } from '@/api/errors'
import { ConfirmActionDialog } from '@/components/feedback'
import { fieldAria, FormField } from '@/components/form'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  AGENCY_SOURCES,
  type AgencySource,
  type EconomyConfig,
} from '@/types/commission'

import { AGENCY_SOURCE_HINTS, AGENCY_SOURCE_LABELS } from '../labels'
import {
  formatBps,
  formatPayoutRate,
  platformBpsFor,
  percentToBps,
  bdtToMinor,
} from '../units'
import { usePublishConfigVersion } from '../useCommission'
import {
  changesFrom,
  initialValues,
  parse,
  type PublishDraft,
  type PublishField,
  type PublishValues,
} from './publishForm'

/**
 * "Publish new version" (plan.md §4.1, PF1). SUPER_ADMIN only.
 *
 * The drawer collects the values; the confirm dialog shows old → new and asks
 * for the reason, which becomes the version's `changeReason` (D4). Only the
 * host share is typed — the platform share follows (D3).
 */
export function PublishVersionDrawer({
  config,
  open,
  onClose,
}: {
  config: EconomyConfig
  open: boolean
  onClose: () => void
}) {
  const [values, setValues] = useState<PublishValues>(() => initialValues(config))
  const [showErrors, setShowErrors] = useState(false)
  const [confirming, setConfirming] = useState<PublishDraft | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)
  const publish = usePublishConfigVersion()

  const { draft, errors } = parse(values)
  const changes = draft ? changesFrom(config, draft) : []
  const dirty = JSON.stringify(values) !== JSON.stringify(initialValues(config))
  const nextVersion = config.version + 1

  function set<K extends PublishField>(key: K, value: PublishValues[K]) {
    setValues((current) => ({ ...current, [key]: value }))
    setServerError(null)
  }

  function close(next: boolean) {
    if (next || publish.isPending) return
    if (
      dirty &&
      !window.confirm('Your changes are not published. Close without publishing?')
    ) {
      return
    }
    onClose()
  }

  function review() {
    setShowErrors(true)
    if (!draft || changes.length === 0) return
    setConfirming(draft)
  }

  async function confirm(reason: string) {
    if (!confirming) return
    try {
      await publish.mutateAsync({ ...confirming, changeReason: reason })
      toast.success(`Version ${nextVersion} is published and applies from now on.`)
      setConfirming(null)
      onClose()
    } catch (caught) {
      setConfirming(null)
      setServerError(
        isAppError(caught)
          ? caught.message
          : 'The new version could not be published. Try again.',
      )
    }
  }

  const error = (field: PublishField) => (showErrors ? errors[field] : undefined)

  /* Live helpers, from whatever parses right now. */
  const hostBps = percentToBps(values.hostPercent)
  const platformText =
    hostBps !== null && hostBps <= 10_000 ? formatBps(platformBpsFor(hostBps)) : '—'
  const payoutMinor = bdtToMinor(values.payoutRateBdt)
  const payoutHint =
    payoutMinor !== null && payoutMinor > 0
      ? formatPayoutRate(payoutMinor)
      : 'What a host is paid for every 100 diamonds.'

  function numberInput(
    field: PublishField,
    label: string,
    hint: string,
    options: { suffix: string; decimal: boolean },
  ) {
    const id = `publish-${field}`
    const message = error(field)
    return (
      <FormField id={id} label={label} hint={hint} error={message} required>
        <div className="relative">
          <Input
            {...fieldAria(id, true, Boolean(message))}
            inputMode={options.decimal ? 'decimal' : 'numeric'}
            autoComplete="off"
            value={values[field] as string}
            disabled={publish.isPending}
            className="pr-14"
            onChange={(event) => set(field, event.target.value)}
          />
          <span
            className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-caption text-foreground-muted"
            aria-hidden="true"
          >
            {options.suffix}
          </span>
        </div>
      </FormField>
    )
  }

  return (
    <>
      <Sheet open={open} onOpenChange={close}>
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 sm:max-w-lg"
          aria-label="Publish new version"
        >
          <SheetHeader>
            <SheetTitle>New rates (version {nextVersion})</SheetTitle>
            <SheetDescription>
              Starts from version {config.version}. Change what you need; the new
              version applies to every gift and payout from the moment it is published.
            </SheetDescription>
          </SheetHeader>

          <form
            id="publish-version-form"
            noValidate
            className="-my-1.5 min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-1.5"
            onSubmit={(event) => {
              event.preventDefault()
              review()
            }}
          >
            <fieldset className="space-y-4">
              <legend className="mb-3 text-body-strong">Gift split</legend>
              {numberInput(
                'hostPercent',
                'Host share',
                `Platform share: ${platformText}`,
                {
                  suffix: '%',
                  decimal: true,
                },
              )}
              <FormField
                id="publish-agencySource"
                label="Agency cut taken from"
                hint={AGENCY_SOURCE_HINTS[values.agencySource]}
              >
                <Select
                  value={values.agencySource}
                  disabled={publish.isPending}
                  onValueChange={(value) => set('agencySource', value as AgencySource)}
                >
                  <SelectTrigger
                    id="publish-agencySource"
                    className="w-full"
                    aria-describedby="publish-agencySource-hint"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AGENCY_SOURCES.map((source) => (
                      <SelectItem key={source} value={source}>
                        {AGENCY_SOURCE_LABELS[source]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            </fieldset>

            <fieldset className="space-y-4">
              <legend className="mb-3 text-body-strong">Payout</legend>
              {numberInput('payoutRateBdt', 'Payout rate per 100 💎', payoutHint, {
                suffix: 'BDT',
                decimal: true,
              })}
              {numberInput(
                'minWithdraw',
                'Minimum withdrawal',
                'Smallest request a host can make.',
                {
                  suffix: '💎',
                  decimal: false,
                },
              )}
              {numberInput(
                'maxWithdraw',
                'Maximum withdrawal',
                'Largest single request.',
                {
                  suffix: '💎',
                  decimal: false,
                },
              )}
              {numberInput(
                'dailyLimit',
                'Daily withdrawal limit',
                'Total a host can request per day.',
                {
                  suffix: '💎',
                  decimal: false,
                },
              )}
            </fieldset>

            <fieldset className="space-y-4">
              <legend className="mb-3 text-body-strong">Default withdrawal fee</legend>
              <p className="-mt-2 text-caption text-foreground-muted">
                Used for any payout method without its own active fee rule.
              </p>
              {numberInput('feeFlatBdt', 'Flat fee', 'Charged on every payout.', {
                suffix: 'BDT',
                decimal: true,
              })}
              {numberInput(
                'feePercent',
                'Percentage fee',
                'Of the payout amount; at most 50%.',
                {
                  suffix: '%',
                  decimal: true,
                },
              )}
            </fieldset>

            {showErrors && draft && changes.length === 0 ? (
              <Alert role="status">
                <AlertDescription>
                  Nothing has changed from version {config.version}, so there is nothing
                  to publish.
                </AlertDescription>
              </Alert>
            ) : null}

            {serverError ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{serverError}</AlertDescription>
              </Alert>
            ) : null}
          </form>

          <div className="flex flex-wrap gap-2 border-t border-border px-4 py-4">
            <Button type="submit" form="publish-version-form" disabled={!dirty}>
              Review and publish
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={publish.isPending}
              onClick={() => close(false)}
            >
              Cancel
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {confirming ? (
        <ConfirmActionDialog
          open
          onOpenChange={(next) => {
            if (!next && !publish.isPending) setConfirming(null)
          }}
          title={`Publish version ${nextVersion}`}
          target="Every gift and payout from now on"
          effect={`Version ${nextVersion} replaces version ${config.version} straight away. Versions can't be edited or deleted; to undo, publish another one.`}
          severity="critical"
          details={
            <ul className="space-y-1.5 text-caption" data-testid="publish-changes">
              {changesFrom(config, confirming).map((row) => (
                <li key={row.label} className="flex flex-wrap gap-x-2">
                  <span className="text-foreground-muted">{row.label}:</span>
                  <span className="line-through decoration-foreground-subtle">
                    {row.from}
                  </span>
                  <span aria-hidden="true">→</span>
                  <span className="sr-only">to</span>
                  <span className="font-medium text-foreground">{row.to}</span>
                </li>
              ))}
            </ul>
          }
          reason="required"
          reasonHint="Saved with the version and shown in its history."
          confirmLabel={`Publish version ${nextVersion}`}
          loading={publish.isPending}
          onConfirm={(reason) => void confirm(reason)}
        />
      ) : null}
    </>
  )
}
