import { useState } from 'react'

import { DataList, Pagination, type AdminColumn } from '@/components/data'
import { DateTime, KeyValueGrid } from '@/components/display'
import { Badge } from '@/components/ui/badge'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import type { EconomyConfig } from '@/types/commission'

import { agencySourceLabel } from '../labels'
import {
  formatBps,
  formatDiamonds,
  formatFee,
  formatMinor,
  formatPayoutRate,
} from '../units'
import { useConfigHistory, useEconomyConfig } from '../useCommission'

const PAGE_SIZE = 20

function authorOf(row: EconomyConfig): string {
  const admin = row.createdByAdmin
  return (
    admin?.profile?.displayName ??
    admin?.email ??
    (row.createdByAdminId ? 'An admin' : 'System')
  )
}

function CurrentBadge() {
  return <Badge className="bg-success-soft text-success-foreground">Current</Badge>
}

function columns(currentVersion: number | undefined): AdminColumn<EconomyConfig>[] {
  return [
    {
      id: 'version',
      header: 'Version',
      card: 'title',
      cell: (row) => (
        <span className="flex items-center gap-2 whitespace-nowrap">
          <span className="text-body-strong">v{row.version}</span>
          {row.version === currentVersion ? <CurrentBadge /> : null}
        </span>
      ),
    },
    {
      id: 'split',
      header: 'Host / platform',
      cell: (row) =>
        `${formatBps(row.giftHostBps)} / ${formatBps(row.giftPlatformBps)}`,
    },
    {
      id: 'payout',
      header: 'Payout per 100 💎',
      cell: (row) => formatMinor(row.payoutRateMinorPer100),
    },
    {
      id: 'fee',
      header: 'Default fee',
      cell: (row) => formatFee(row.withdrawFeeFlatMinor, row.withdrawFeeBps),
    },
    {
      id: 'reason',
      header: 'Reason',
      cell: (row) => (
        <span className="line-clamp-2 wrap-anywhere text-foreground-muted">
          {row.changeReason ?? '—'}
        </span>
      ),
    },
    { id: 'by', header: 'By', cell: authorOf },
    {
      id: 'effectiveFrom',
      header: 'From',
      card: 'meta',
      cell: (row) => <DateTime value={row.effectiveFrom} />,
    },
  ]
}

/**
 * Every published version, newest first (plan.md §4.4, PF4). "Current" is the
 * version `GET /rates` returns, never `isActive` (D6). A row opens its details.
 */
export function VersionHistory() {
  const [page, setPage] = useState(1)
  const history = useConfigHistory({ page, limit: PAGE_SIZE })
  const current = useEconomyConfig()
  const [open, setOpen] = useState<EconomyConfig | null>(null)
  const total = history.data?.total ?? 0
  const currentVersion = current.data?.version

  return (
    <section
      className="space-y-4"
      aria-labelledby="history-heading"
      data-testid="version-history"
    >
      <div>
        <h2 id="history-heading" className="text-h3">
          Version history
        </h2>
        <p className="text-caption text-foreground-muted">
          Every published set of rates. Versions can’t be edited or deleted.
        </p>
      </div>

      <DataList
        rows={history.data?.items ?? []}
        columns={columns(currentVersion)}
        rowKey={(row) => row.id}
        rowLabel={(row) => `Version ${row.version}`}
        loading={history.isPending}
        error={history.isError ? { message: history.error.message } : null}
        onRetry={() => void history.refetch()}
        onRowClick={setOpen}
        emptyTitle="No versions yet"
        emptyDescription="The first version appears here once rates are published."
      />

      {total > PAGE_SIZE ? (
        <Pagination
          state={{
            page,
            pageSize: PAGE_SIZE,
            total,
            totalPages: history.data?.totalPages ?? 1,
          }}
          onPageChange={setPage}
        />
      ) : null}

      <Sheet
        open={open !== null}
        onOpenChange={(next) => (next ? null : setOpen(null))}
      >
        <SheetContent side="right" className="flex w-full flex-col gap-0 sm:max-w-lg">
          {open ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  Version {open.version}
                  {open.version === currentVersion ? <CurrentBadge /> : null}
                </SheetTitle>
                <SheetDescription className="wrap-anywhere">
                  {open.changeReason ?? 'No reason was recorded.'}
                </SheetDescription>
              </SheetHeader>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
                <KeyValueGrid
                  columns={2}
                  items={[
                    { label: 'Host share', value: formatBps(open.giftHostBps) },
                    { label: 'Platform share', value: formatBps(open.giftPlatformBps) },
                    {
                      label: 'Agency cut taken from',
                      value: agencySourceLabel(open.agencyCommissionSource),
                      full: true,
                    },
                    {
                      label: 'Payout rate',
                      value: formatPayoutRate(open.payoutRateMinorPer100),
                      full: true,
                    },
                    {
                      label: 'Minimum withdrawal',
                      value: formatDiamonds(open.minWithdrawDiamond),
                    },
                    {
                      label: 'Maximum withdrawal',
                      value: formatDiamonds(open.maxWithdrawDiamond),
                    },
                    {
                      label: 'Daily limit',
                      value: formatDiamonds(open.dailyWithdrawLimitDiamond),
                    },
                    {
                      label: 'Default fee',
                      value: formatFee(open.withdrawFeeFlatMinor, open.withdrawFeeBps),
                    },
                    { label: 'Published by', value: authorOf(open) },
                    {
                      label: 'Effective from',
                      value: <DateTime value={open.effectiveFrom} />,
                    },
                  ]}
                />
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </section>
  )
}
