import { ArrowRight } from 'lucide-react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router'

import { ROUTES } from '@/app/routes'
import { DateTime } from '@/components/display'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Skeleton } from '@/components/ui/skeleton'
import { formatBdt, methodLabel, STATUS_LABELS } from '@/features/withdrawals/labels'
import { useWithdrawalsQuery } from '@/features/withdrawals/useWithdrawals'
import { getInitials } from '@/layouts/userInitials'
import { cn } from '@/lib/cn'
import type { Withdrawal, WithdrawalStatus } from '@/types/withdrawals'

import { DashboardSection } from './DashboardSection'
import { describeProblem } from './errorText'

const STATUS_BADGE: Record<WithdrawalStatus, string> = {
  PENDING: 'bg-warning-soft text-warning-foreground',
  APPROVED: 'bg-info-soft text-info-foreground',
  PAID: 'bg-success-soft text-success-foreground',
  REJECTED: 'bg-danger-soft text-danger-foreground',
  CANCELLED: 'bg-neutral-soft text-neutral-foreground',
}

function hostName(row: Withdrawal): string {
  const name = row.user?.profile?.displayName?.trim()
  if (name) return name
  return row.user?.email || row.userId
}

export function RecentWithdrawalsCard({
  className,
  style,
}: {
  className?: string | undefined
  style?: CSSProperties | undefined
}) {
  const query = useWithdrawalsQuery({
    page: 1,
    limit: 5,
    sortBy: 'createdAt',
    sortOrder: 'desc',
  })

  const problem =
    query.isError && !query.data
      ? describeProblem(query.error, 'recent withdrawals')
      : null
  const rows = query.data?.data ?? []

  return (
    <DashboardSection
      title="Recent withdrawals"
      description="Latest host payout requests."
      action={
        <Link
          to={ROUTES.withdrawals}
          className="inline-flex items-center gap-1 rounded-sm text-caption font-medium text-primary hover:underline"
        >
          View all <ArrowRight className="size-3" aria-hidden="true" />
        </Link>
      }
      loading={query.isPending}
      error={problem?.message ?? null}
      errorTone={problem?.tone}
      onRetry={problem?.retry ? () => void query.refetch() : undefined}
      skeleton={
        <div className="space-y-3" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      }
      className={className}
      style={style}
    >
      {rows.length === 0 ? (
        <p className="py-4 text-center text-body text-foreground-muted">
          No withdrawal requests yet.
        </p>
      ) : (
        <ul className="divide-y divide-border/60">
          {rows.map((row) => {
            const name = hostName(row)
            const bdt = Number(row.amountBdt)
            return (
              <li key={row.id}>
                <Link
                  to={ROUTES.withdrawal(row.id)}
                  className="flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-surface-muted/50"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar className="size-9 shrink-0">
                      <AvatarFallback className="bg-primary-soft text-caption font-semibold text-primary-700">
                        {getInitials(name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate text-body font-medium text-foreground">
                        {name}
                      </p>
                      <p className="flex flex-wrap items-center gap-1.5 text-caption text-foreground-muted">
                        <span>{methodLabel(row.paymentSnapshot?.type)}</span>
                        <span aria-hidden="true">·</span>
                        <DateTime value={row.requestedAt} relative />
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2.5">
                    <span className="tabular text-body font-semibold text-foreground">
                      {Number.isFinite(bdt) ? formatBdt(bdt) : '—'}
                    </span>
                    <span
                      className={cn(
                        'inline-flex rounded-full px-2.5 py-0.5 text-caption font-medium',
                        STATUS_BADGE[row.status],
                      )}
                    >
                      {STATUS_LABELS[row.status]}
                    </span>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </DashboardSection>
  )
}
