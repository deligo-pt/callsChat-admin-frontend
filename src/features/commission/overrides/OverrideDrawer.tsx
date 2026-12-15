import { Search } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { toast } from 'sonner'

import { isAppError } from '@/api/errors'
import { fieldAria, FormField } from '@/components/form'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { hostName } from '@/features/hosts/names'
import { useLiveHostListQuery } from '@/features/hosts/useHosts'
import { cn } from '@/lib/cn'
import type { EconomyConfig, EconomyOverride } from '@/types/commission'

import {
  bdtToMinor,
  formatBps,
  formatDiamonds,
  formatMinor,
  percentToBps,
  platformBpsFor,
} from '../units'
import { useSaveOverride } from '../useCommission'
import {
  OVERRIDE_REASON_MAX,
  overrideHost,
  overrideInitial,
  parseOverride,
  type OverrideField,
  type OverrideValues,
} from './overrideForm'

interface PickedHost {
  readonly id: string
  readonly name: string
  readonly username: string | null
}

/**
 * Add or edit a VIP override (plan.md §4.3, PF3). SUPER_ADMIN only.
 *
 * ⚠️ Overrides are keyed on the host **profile** id (the Live hosts row's
 * `id`), not `userId`. Empty fields mean "use the global value" and are left
 * out of the request; whether the server then clears a value set before is
 * unmeasured (plan.md O1), so the table is refetched after every save (D5).
 */
export function OverrideDrawer({
  editing,
  open,
  global,
  onClose,
}: {
  /** `null` adds a new override. */
  editing: EconomyOverride | null
  open: boolean
  global: EconomyConfig
  onClose: () => void
}) {
  const startHost = editing ? overrideHost(editing) : null
  const [host, setHost] = useState<PickedHost | null>(
    startHost?.id
      ? { id: startHost.id, name: startHost.name, username: startHost.username }
      : null,
  )
  const [values, setValues] = useState<OverrideValues>(() => overrideInitial(editing))
  const [showErrors, setShowErrors] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const save = useSaveOverride()

  const { request, errors } = parseOverride(values, global)
  const dirty =
    JSON.stringify(values) !== JSON.stringify(overrideInitial(editing)) ||
    host?.id !== startHost?.id

  function set<K extends OverrideField>(key: K, value: OverrideValues[K]) {
    setValues((current) => ({ ...current, [key]: value }))
    setServerError(null)
  }

  function close(next: boolean) {
    if (next || save.isPending) return
    if (dirty && !window.confirm('Your changes are not saved. Close without saving?'))
      return
    onClose()
  }

  async function submit() {
    setShowErrors(true)
    if (!host || !request) return
    try {
      await save.mutateAsync({ hostProfileId: host.id, payload: request })
      toast.success(`${host.name} now has custom rates.`)
      onClose()
    } catch (caught) {
      setServerError(
        isAppError(caught)
          ? caught.message
          : 'The override could not be saved. Try again.',
      )
    }
  }

  const error = (field: OverrideField) => (showErrors ? errors[field] : undefined)

  const hostBps = percentToBps(values.hostPercent)
  const payoutMinor = bdtToMinor(values.payoutRateBdt)
  const hostHint =
    values.hostPercent.trim() === ''
      ? `Empty: uses the global ${formatBps(global.giftHostBps)}.`
      : hostBps !== null && hostBps <= 10_000
        ? `Platform gets ${formatBps(platformBpsFor(hostBps))}.`
        : 'From 0 to 100%.'
  const payoutHint =
    values.payoutRateBdt.trim() === ''
      ? `Empty: uses the global ${formatMinor(global.payoutRateMinorPer100)}.`
      : payoutMinor !== null && payoutMinor > 0
        ? `${formatMinor(payoutMinor / 100)} per diamond.`
        : 'BDT paid per 100 diamonds.'

  function field(
    name: Exclude<OverrideField, 'reason'>,
    label: string,
    hint: string,
    suffix: string,
    decimal: boolean,
  ) {
    const id = `override-${name}`
    const message = error(name)
    return (
      <FormField id={id} label={label} hint={hint} error={message}>
        <div className="relative">
          <Input
            {...fieldAria(id, true, Boolean(message))}
            inputMode={decimal ? 'decimal' : 'numeric'}
            autoComplete="off"
            placeholder="Global"
            className="pr-14"
            value={values[name]}
            disabled={save.isPending}
            onChange={(event) => set(name, event.target.value)}
          />
          <span
            className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-caption text-foreground-muted"
            aria-hidden="true"
          >
            {suffix}
          </span>
        </div>
      </FormField>
    )
  }

  const title = editing
    ? `Edit rates for ${startHost?.name ?? 'host'}`
    : 'Add VIP override'

  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="wrap-anywhere">{title}</SheetTitle>
          <SheetDescription>
            Custom rates for one host. They win over the global rates and over the
            host’s revenue share. Leave a field empty to keep the global value.
          </SheetDescription>
        </SheetHeader>

        <form
          id="override-form"
          noValidate
          className="-my-1.5 min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-1.5"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          {editing ? null : (
            <HostPicker
              picked={host}
              onPick={(next) => {
                setHost(next)
                setServerError(null)
              }}
              error={showErrors && !host ? 'Choose a host.' : undefined}
            />
          )}

          <fieldset className="space-y-4">
            <legend className="mb-3 text-body-strong">Gift split</legend>
            {field('hostPercent', 'Host share', hostHint, '%', true)}
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="mb-3 text-body-strong">Payout</legend>
            {field('payoutRateBdt', 'Payout rate per 100 💎', payoutHint, 'BDT', true)}
            {field(
              'minWithdraw',
              'Minimum withdrawal',
              `Empty: ${formatDiamonds(global.minWithdrawDiamond)}.`,
              '💎',
              false,
            )}
            {field(
              'maxWithdraw',
              'Maximum withdrawal',
              `Empty: ${formatDiamonds(global.maxWithdrawDiamond)}.`,
              '💎',
              false,
            )}
            {field(
              'dailyLimit',
              'Daily withdrawal limit',
              `Empty: ${formatDiamonds(global.dailyWithdrawLimitDiamond)}.`,
              '💎',
              false,
            )}
          </fieldset>

          <FormField
            id="override-reason"
            label="Reason"
            hint="For example the contract or tier. Shown in the table."
            error={error('reason')}
            required
          >
            <Textarea
              {...fieldAria('override-reason', true, Boolean(error('reason')))}
              rows={3}
              maxLength={OVERRIDE_REASON_MAX + 50}
              value={values.reason}
              disabled={save.isPending}
              onChange={(event) => set('reason', event.target.value)}
            />
          </FormField>

          {showErrors && errors.form ? (
            <Alert role="alert">
              <AlertDescription>{errors.form}</AlertDescription>
            </Alert>
          ) : null}
          {serverError ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          ) : null}
        </form>

        <div className="flex flex-wrap gap-2 border-t border-border px-4 py-4">
          <Button
            type="submit"
            form="override-form"
            disabled={!dirty}
            loading={save.isPending}
          >
            {editing ? 'Save changes' : 'Add override'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={save.isPending}
            onClick={() => close(false)}
          >
            Cancel
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}

/** Search the Live hosts roster and pick one. Keyed on the profile `id`. */
function HostPicker({
  picked,
  onPick,
  error,
}: {
  picked: PickedHost | null
  onPick: (host: PickedHost | null) => void
  error: string | undefined
}) {
  const [search, setSearch] = useState('')
  const deferred = useDeferredValue(search.trim())
  const hosts = useLiveHostListQuery({
    search: deferred || undefined,
    page: 1,
    limit: 8,
  })
  const rows = hosts.data?.data ?? []

  if (picked) {
    return (
      <div className="space-y-2">
        <p className="text-body-strong">Host</p>
        <div
          className="flex items-center justify-between gap-3 rounded-md border border-border p-3"
          data-testid="override-picked-host"
        >
          <div className="min-w-0">
            <p className="truncate text-body-strong">{picked.name}</p>
            {picked.username ? (
              <p className="truncate text-caption text-foreground-muted">
                @{picked.username}
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onPick(null)}
          >
            Change
          </Button>
        </div>
        <p className="text-caption text-foreground-muted">
          If this host already has custom rates, saving replaces them.
        </p>
      </div>
    )
  }

  return (
    <FormField
      id="override-host-search"
      label="Host"
      hint="Search the Live hosts roster by name or username."
      error={error}
      required
    >
      <div className="space-y-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-foreground-muted"
            aria-hidden="true"
          />
          <Input
            {...fieldAria('override-host-search', true, Boolean(error))}
            type="search"
            autoComplete="off"
            className="pl-9"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <ul
          className="max-h-60 divide-y divide-border overflow-y-auto rounded-md border border-border"
          aria-label="Matching hosts"
          aria-busy={hosts.isFetching || undefined}
        >
          {hosts.isError ? (
            <li className="p-3 text-caption text-danger">
              The hosts could not be loaded.
            </li>
          ) : rows.length === 0 ? (
            <li className="p-3 text-caption text-foreground-muted">
              {hosts.isPending ? 'Loading hosts…' : 'No hosts match.'}
            </li>
          ) : (
            rows.map((row) => {
              const name = hostName(row)
              const username = row.user?.profile?.username ?? null
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    className={cn(
                      'flex w-full items-center gap-3 px-3 py-2 text-left',
                      'hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none',
                    )}
                    onClick={() => onPick({ id: row.id, name, username })}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-body">{name}</span>
                      {username ? (
                        <span className="block truncate text-caption text-foreground-muted">
                          @{username}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              )
            })
          )}
        </ul>
      </div>
    </FormField>
  )
}
