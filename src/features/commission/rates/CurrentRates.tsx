import { Lock, Upload } from 'lucide-react'
import { useState } from 'react'

import { PERMISSIONS } from '@/auth/permissions'
import { useCan } from '@/auth/useAuth'
import { DateTime, KeyValueGrid } from '@/components/display'
import { ErrorState, LoadingState } from '@/components/feedback'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

import { agencySourceLabel } from '../labels'
import { formatBps, formatDiamonds, formatFee, formatMinor } from '../units'
import { useConfigVersion, useEconomyConfig } from '../useCommission'
import { PublishVersionDrawer } from './PublishVersionDrawer'

/**
 * Global rates tab (plan.md §4.1, PF1). "Current" is whatever `GET /rates`
 * returns, never `isActive` (D6). The author comes from `/rates/:version`,
 * the only read that names them.
 */
export function CurrentRates() {
  const config = useEconomyConfig()
  const detail = useConfigVersion(config.data?.version ?? null)
  const canManage = useCan(PERMISSIONS.economyManage)
  const [publishing, setPublishing] = useState(false)
  /* A new key per open remounts the drawer, so it always starts from the current version. */
  const [run, setRun] = useState(0)

  if (config.isPending) return <LoadingState variant="detail" />
  if (config.isError) {
    return (
      <ErrorState
        title="Rates could not be loaded"
        description="The current commission and fee rates did not load. Nothing has been changed."
        onRetry={() => void config.refetch()}
      />
    )
  }

  const current = config.data
  const author = detail.data?.createdByAdmin
  const authorName =
    author?.profile?.displayName ?? author?.email ?? (detail.data ? 'System' : null)

  return (
    <div className="space-y-6" data-testid="current-rates">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-h3">Version {current.version}</h2>
            <Badge className="bg-success-soft text-success-foreground">Current</Badge>
          </div>
          <p className="text-caption text-foreground-muted">
            Since <DateTime value={current.effectiveFrom} />
            {authorName ? <> · by {authorName}</> : null}
          </p>
          {current.changeReason ? (
            <p className="text-body wrap-anywhere text-foreground-muted italic">
              “{current.changeReason}”
            </p>
          ) : null}
        </div>
        {canManage ? (
          <Button
            className="shrink-0"
            onClick={() => {
              setRun((value) => value + 1)
              setPublishing(true)
            }}
          >
            <Upload aria-hidden="true" />
            Publish new version
          </Button>
        ) : (
          <p className="flex shrink-0 items-center gap-1.5 text-caption text-foreground-muted">
            <Lock className="size-3.5" aria-hidden="true" />
            Only a Super Admin can change rates.
          </p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Gift split</CardTitle>
            <CardDescription>
              How each gift is shared, unless a host has their own rate.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="mb-2 flex justify-between text-body-strong">
                <span>Host {formatBps(current.giftHostBps)}</span>
                <span>Platform {formatBps(current.giftPlatformBps)}</span>
              </div>
              <div
                className="flex h-3 overflow-hidden rounded-full bg-surface-muted"
                role="img"
                aria-label={`Host ${formatBps(current.giftHostBps)}, platform ${formatBps(current.giftPlatformBps)}`}
              >
                <div
                  className="bg-primary"
                  style={{ width: `${(current.giftHostBps / 10_000) * 100}%` }}
                />
                <div className="flex-1 bg-primary/25" />
              </div>
            </div>
            <KeyValueGrid
              columns={1}
              items={[
                {
                  label: 'Agency cut taken from',
                  value: agencySourceLabel(current.agencyCommissionSource),
                },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Payout and withdrawals</CardTitle>
            <CardDescription>
              What hosts are paid, and the limits on cashing out.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <KeyValueGrid
              columns={2}
              items={[
                {
                  label: 'Payout rate',
                  value: `${formatMinor(current.payoutRateMinorPer100)} per 100 💎`,
                  full: true,
                },
                {
                  label: 'Minimum withdrawal',
                  value: formatDiamonds(current.minWithdrawDiamond),
                },
                {
                  label: 'Maximum withdrawal',
                  value: formatDiamonds(current.maxWithdrawDiamond),
                },
                {
                  label: 'Daily limit',
                  value: formatDiamonds(current.dailyWithdrawLimitDiamond),
                },
                {
                  label: 'Default fee',
                  value: formatFee(
                    current.withdrawFeeFlatMinor,
                    current.withdrawFeeBps,
                  ),
                },
              ]}
            />
          </CardContent>
        </Card>
      </div>

      {canManage ? (
        <PublishVersionDrawer
          key={run}
          config={current}
          open={publishing}
          onClose={() => setPublishing(false)}
        />
      ) : null}
    </div>
  )
}
