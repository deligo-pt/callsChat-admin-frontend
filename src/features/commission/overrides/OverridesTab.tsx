import { Lock, Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { isAppError } from '@/api/errors'
import { PERMISSIONS } from '@/auth/permissions'
import { useCan } from '@/auth/useAuth'
import { DataList, Pagination, type AdminColumn } from '@/components/data'
import { DateTime } from '@/components/display'
import { ConfirmActionDialog, ErrorState, LoadingState } from '@/components/feedback'
import { Button } from '@/components/ui/button'
import type { EconomyConfig, EconomyOverride } from '@/types/commission'

import { formatBps, formatDiamonds, formatMinor, platformBpsFor } from '../units'
import { useDeleteOverride, useEconomyConfig, useOverrides } from '../useCommission'
import { OverrideDrawer } from './OverrideDrawer'
import { overrideHost } from './overrideForm'

const PAGE_SIZE = 20

/** A set value, or the global one in muted text. */
function orGlobal(value: number | null | undefined, format: (v: number) => string) {
  return typeof value === 'number' ? (
    <span className="font-medium">{format(value)}</span>
  ) : (
    <span className="text-foreground-subtle">Global</span>
  )
}

function columns(global: EconomyConfig): AdminColumn<EconomyOverride>[] {
  return [
    {
      id: 'host',
      header: 'Host',
      card: 'title',
      cell: (row) => {
        const host = overrideHost(row)
        return (
          <span className="block min-w-0">
            <span className="block truncate text-body-strong">{host.name}</span>
            {host.username ? (
              <span className="block truncate text-caption text-foreground-muted">
                @{host.username}
              </span>
            ) : null}
          </span>
        )
      },
    },
    {
      id: 'split',
      header: 'Host / platform',
      cell: (row) =>
        typeof row.giftHostBps === 'number' ? (
          <span className="font-medium">
            {formatBps(row.giftHostBps)} / {formatBps(platformBpsFor(row.giftHostBps))}
          </span>
        ) : (
          <span className="text-foreground-subtle">
            Global ({formatBps(global.giftHostBps)})
          </span>
        ),
    },
    {
      id: 'payout',
      header: 'Payout per 100 💎',
      cell: (row) => orGlobal(row.payoutRateMinorPer100, formatMinor),
    },
    {
      id: 'limits',
      header: 'Min / max / daily',
      cell: (row) => (
        <span className="whitespace-nowrap">
          {orGlobal(row.minWithdrawDiamond, formatDiamonds)} ·{' '}
          {orGlobal(row.maxWithdrawDiamond, formatDiamonds)} ·{' '}
          {orGlobal(row.dailyWithdrawLimitDiamond, formatDiamonds)}
        </span>
      ),
    },
    {
      id: 'reason',
      header: 'Reason',
      cell: (row) => (
        <span className="line-clamp-2 wrap-anywhere text-foreground-muted">
          {row.reason ?? '—'}
        </span>
      ),
    },
    {
      id: 'updatedAt',
      header: 'Updated',
      card: 'meta',
      cell: (row) => <DateTime value={row.updatedAt ?? row.createdAt} />,
    },
  ]
}

/**
 * VIP host overrides (plan.md §4.3, PF3). Each row is one host on custom
 * rates; "Revert to global" deletes the override.
 */
export function OverridesTab() {
  const [page, setPage] = useState(1)
  const list = useOverrides({ page, limit: PAGE_SIZE })
  const config = useEconomyConfig()
  const canManage = useCan(PERMISSIONS.economyManage)
  const remove = useDeleteOverride()

  const [drawer, setDrawer] = useState<{
    run: number
    editing: EconomyOverride | null
  } | null>(null)
  const [reverting, setReverting] = useState<EconomyOverride | null>(null)

  if (config.isPending) return <LoadingState variant="table" rows={3} />
  if (config.isError) {
    return (
      <ErrorState
        title="Overrides could not be loaded"
        description="The global rates did not load, so overrides can't be compared. Nothing has been changed."
        onRetry={() => void config.refetch()}
      />
    )
  }
  const global = config.data
  const rows = list.data?.items ?? []
  const total = list.data?.total ?? 0

  function openDrawer(editing: EconomyOverride | null) {
    setDrawer((current) => ({ run: (current?.run ?? 0) + 1, editing }))
  }

  async function confirmRevert() {
    if (!reverting) return
    const host = overrideHost(reverting)
    if (!host.id) return
    try {
      await remove.mutateAsync(host.id)
      toast.success(`${host.name} is back on the global rates.`)
      setReverting(null)
      /* The last row of a page: step back so the page isn't empty. */
      if (rows.length === 1 && page > 1) setPage(page - 1)
    } catch (caught) {
      toast.error(
        isAppError(caught)
          ? caught.message
          : 'The override could not be removed. Try again.',
      )
    }
  }

  const revertHost = reverting ? overrideHost(reverting) : null

  return (
    <div className="space-y-4" data-testid="overrides">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-body text-foreground-muted">
          Hosts on custom rates. Anything not set here uses the global rates.
        </p>
        {canManage ? (
          <Button className="shrink-0" onClick={() => openDrawer(null)}>
            <Plus aria-hidden="true" />
            Add override
          </Button>
        ) : (
          <p className="flex shrink-0 items-center gap-1.5 text-caption text-foreground-muted">
            <Lock className="size-3.5" aria-hidden="true" />
            Only a Super Admin can change overrides.
          </p>
        )}
      </div>

      <DataList
        rows={rows}
        columns={columns(global)}
        rowKey={(row) => overrideHost(row).id ?? row.id ?? JSON.stringify(row)}
        rowLabel={(row) => overrideHost(row).name}
        loading={list.isPending}
        error={list.isError ? { message: list.error.message } : null}
        onRetry={() => void list.refetch()}
        {...(canManage
          ? {
              rowActions: (row: EconomyOverride) => (
                <div className="flex justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Edit rates for ${overrideHost(row).name}`}
                    onClick={() => openDrawer(row)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger-foreground"
                    aria-label={`Revert ${overrideHost(row).name} to global rates`}
                    onClick={() => setReverting(row)}
                  >
                    Revert
                  </Button>
                </div>
              ),
            }
          : {})}
        emptyTitle="No hosts have custom rates"
        emptyDescription="Every host uses the global rates."
      />

      {total > PAGE_SIZE ? (
        <Pagination
          state={{
            page,
            pageSize: PAGE_SIZE,
            total,
            totalPages: list.data?.totalPages ?? 1,
          }}
          onPageChange={setPage}
        />
      ) : null}

      {canManage && drawer ? (
        <OverrideDrawer
          key={drawer.run}
          open
          editing={drawer.editing}
          global={global}
          onClose={() => setDrawer(null)}
        />
      ) : null}

      {reverting && revertHost ? (
        <ConfirmActionDialog
          open
          onOpenChange={(next) => {
            if (!next && !remove.isPending) setReverting(null)
          }}
          title={`Revert ${revertHost.name} to global rates`}
          target={revertHost.username ? `@${revertHost.username}` : revertHost.name}
          effect={`Their custom rates are removed. From now on they get the global ${formatBps(global.giftHostBps)} host share and limits (or their revenue share, if one is set).`}
          severity="warning"
          reason="none"
          confirmLabel="Revert to global"
          loading={remove.isPending}
          onConfirm={() => void confirmRevert()}
        />
      ) : null}
    </div>
  )
}
