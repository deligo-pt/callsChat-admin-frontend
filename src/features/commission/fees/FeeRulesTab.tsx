import { Lock } from 'lucide-react'

import { PERMISSIONS } from '@/auth/permissions'
import { useCan } from '@/auth/useAuth'
import { ErrorState, LoadingState } from '@/components/feedback'
import { PAYOUT_METHODS } from '@/types/commission'

import { formatFee } from '../units'
import { useEconomyConfig, useFeeRules } from '../useCommission'
import { FeeRuleCard } from './FeeRuleCard'

/**
 * Payout method fees (plan.md §4.2, PF2): one card per method. A method
 * without an active rule uses the default fee from the current version.
 */
export function FeeRulesTab() {
  const rules = useFeeRules()
  const config = useEconomyConfig()
  const canManage = useCan(PERMISSIONS.economyManage)

  if (rules.isPending || config.isPending)
    return <LoadingState variant="cards" rows={4} />
  if (rules.isError || config.isError) {
    return (
      <ErrorState
        title="Fees could not be loaded"
        description="The payout method fees did not load. Nothing has been changed."
        onRetry={() => {
          void rules.refetch()
          void config.refetch()
        }}
      />
    )
  }

  const defaultFlat = config.data.withdrawFeeFlatMinor
  const defaultBps = config.data.withdrawFeeBps

  return (
    <div className="space-y-4" data-testid="fee-rules">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-body text-foreground-muted">
          A method with its own fee switched on charges that fee. Otherwise it uses the
          default fee from Global rates:{' '}
          <strong>{formatFee(defaultFlat, defaultBps)}</strong>.
        </p>
        {!canManage ? (
          <p className="flex shrink-0 items-center gap-1.5 text-caption text-foreground-muted">
            <Lock className="size-3.5" aria-hidden="true" />
            Only a Super Admin can change fees.
          </p>
        ) : null}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {PAYOUT_METHODS.map((method) => {
          const rule = rules.data.find((candidate) => candidate.method === method)
          return (
            <FeeRuleCard
              /* Remount on a fresh save so the card starts from what the server holds. */
              key={`${method}:${rule?.updatedAt ?? 'none'}:${String(rule?.isActive)}`}
              method={method}
              rule={rule}
              defaultFlatMinor={defaultFlat}
              defaultBps={defaultBps}
              canManage={canManage}
            />
          )
        })}
      </div>
    </div>
  )
}
