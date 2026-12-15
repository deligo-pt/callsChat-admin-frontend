import { useState } from 'react'
import { toast } from 'sonner'

import { isAppError } from '@/api/errors'
import { DateTime } from '@/components/display'
import { fieldAria, FormField } from '@/components/form'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/cn'
import {
  PAYOUT_METHOD_LABELS,
  type FeeRule,
  type PayoutMethod,
} from '@/types/commission'

import {
  bdtToMinor,
  exampleFeeMinor,
  formatFee,
  formatMinor,
  percentToBps,
} from '../units'
import { useSaveFeeRule } from '../useCommission'
import {
  FEE_DESCRIPTION_MAX,
  feeInitial,
  parseFee,
  sameFee,
  type FeeValues,
} from './feeForm'

/** The example payout every card prices: 1,000 BDT. */
const EXAMPLE_MINOR = 100_000

/**
 * One payout method (plan.md §4.2, PF2). An inactive method, or one with no
 * rule, uses the global default fee — the card says so, with the numbers.
 */
export function FeeRuleCard({
  method,
  rule,
  defaultFlatMinor,
  defaultBps,
  canManage,
}: {
  method: PayoutMethod
  rule: FeeRule | undefined
  defaultFlatMinor: number
  defaultBps: number
  canManage: boolean
}) {
  const saved = feeInitial(rule)
  const [values, setValues] = useState<FeeValues>(saved)
  const [showErrors, setShowErrors] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const save = useSaveFeeRule()

  const { request, errors } = parseFee(values)
  const dirty = !sameFee(values, saved)
  const label = PAYOUT_METHOD_LABELS[method]
  const idBase = `fee-${method.toLowerCase()}`

  function set<K extends keyof FeeValues>(key: K, value: FeeValues[K]) {
    setValues((current) => ({ ...current, [key]: value }))
    setServerError(null)
  }

  async function submit() {
    setShowErrors(true)
    if (!request || !dirty) return
    try {
      await save.mutateAsync({ method, payload: request })
      toast.success(`${label} fee is saved.`)
      setShowErrors(false)
    } catch (caught) {
      setServerError(
        isAppError(caught)
          ? caught.message
          : `The ${label} fee could not be saved. Try again.`,
      )
    }
  }

  /* The example uses what is typed, while it parses; else what is saved. */
  const flat = bdtToMinor(values.flatBdt)
  const bps = percentToBps(values.percent)
  const usesDefault = !values.isActive
  const effFlat = usesDefault ? defaultFlatMinor : (flat ?? 0)
  const effBps = usesDefault ? defaultBps : (bps ?? 0)
  const exampleValid = usesDefault || (flat !== null && bps !== null)

  const error = (field: keyof typeof errors) => (showErrors ? errors[field] : undefined)
  const disabled = !canManage || save.isPending

  return (
    <Card data-testid={`fee-card-${method}`}>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle className="flex flex-wrap items-center gap-2">
              {label}
              {!rule ? (
                <Badge variant="outline">No rule</Badge>
              ) : rule.isActive ? (
                <Badge className="bg-success-soft text-success-foreground">
                  Active
                </Badge>
              ) : (
                <Badge className="bg-neutral-soft text-neutral-foreground">Off</Badge>
              )}
            </CardTitle>
            <CardDescription>
              {rule?.isActive
                ? `Saved: ${formatFee(rule.flatMinor, rule.bps)}`
                : `Uses the default fee (${formatFee(defaultFlatMinor, defaultBps)})`}
            </CardDescription>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <label
              htmlFor={`${idBase}-active`}
              className="text-caption text-foreground-muted"
            >
              Own fee
            </label>
            <Switch
              id={`${idBase}-active`}
              aria-label={`${label}: use its own fee`}
              checked={values.isActive}
              disabled={disabled}
              onCheckedChange={(checked) => set('isActive', checked)}
            />
          </div>
        </div>
      </CardHeader>

      <CardContent>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id={`${idBase}-flat`} label="Flat fee" error={error('flatBdt')}>
              <div className="relative">
                <Input
                  {...fieldAria(`${idBase}-flat`, false, Boolean(error('flatBdt')))}
                  aria-label={`${label} flat fee`}
                  inputMode="decimal"
                  autoComplete="off"
                  className="pr-12"
                  value={values.flatBdt}
                  disabled={disabled}
                  onChange={(event) => set('flatBdt', event.target.value)}
                />
                <span
                  className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-caption text-foreground-muted"
                  aria-hidden="true"
                >
                  BDT
                </span>
              </div>
            </FormField>
            <FormField
              id={`${idBase}-percent`}
              label="Percentage fee"
              error={error('percent')}
            >
              <div className="relative">
                <Input
                  {...fieldAria(`${idBase}-percent`, false, Boolean(error('percent')))}
                  aria-label={`${label} percentage fee`}
                  inputMode="decimal"
                  autoComplete="off"
                  className="pr-10"
                  value={values.percent}
                  disabled={disabled}
                  onChange={(event) => set('percent', event.target.value)}
                />
                <span
                  className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-caption text-foreground-muted"
                  aria-hidden="true"
                >
                  %
                </span>
              </div>
            </FormField>
          </div>

          <FormField
            id={`${idBase}-description`}
            label="Note"
            hint="Optional. For example, the provider's own cash-out charge."
            error={error('description')}
          >
            <Input
              {...fieldAria(
                `${idBase}-description`,
                true,
                Boolean(error('description')),
              )}
              aria-label={`${label} note`}
              autoComplete="off"
              maxLength={FEE_DESCRIPTION_MAX + 50}
              value={values.description}
              disabled={disabled}
              onChange={(event) => set('description', event.target.value)}
            />
          </FormField>

          <p
            className={cn(
              'rounded-md bg-surface-muted px-3 py-2 text-caption',
              exampleValid ? 'text-foreground-muted' : 'text-foreground-subtle',
            )}
            data-testid={`fee-example-${method}`}
          >
            {exampleValid
              ? `A ${formatMinor(EXAMPLE_MINOR)} payout costs ${formatMinor(exampleFeeMinor(EXAMPLE_MINOR, effFlat, effBps))}${usesDefault ? ' (default fee)' : ''}.`
              : 'Enter valid amounts to see an example.'}
          </p>

          {serverError ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-caption text-foreground-muted">
              {rule?.updatedAt ? (
                <>
                  Updated <DateTime value={rule.updatedAt} />
                </>
              ) : null}
            </p>
            {canManage ? (
              <div className="flex gap-2">
                {dirty ? (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={save.isPending}
                    onClick={() => {
                      setValues(saved)
                      setShowErrors(false)
                      setServerError(null)
                    }}
                  >
                    Discard
                  </Button>
                ) : null}
                <Button
                  type="submit"
                  disabled={!dirty}
                  loading={save.isPending}
                  aria-label={`Save ${label} fee`}
                >
                  Save
                </Button>
              </div>
            ) : null}
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
