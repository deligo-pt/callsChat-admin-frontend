import { useQuery, useQueryClient } from '@tanstack/react-query'
import { OctagonAlert, TriangleAlert } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'

import { isAppError, NotFoundError } from '@/api/errors'
import { queryKeys } from '@/api/queryKeys'
import { ROUTES } from '@/app/routes'
import { ErrorState, LoadingState } from '@/components/feedback'
import { cn } from '@/lib/cn'
import { formatCount, formatDiamonds } from '@/lib/format'
import {
  guardTitle,
  IMPACT_GROUPS,
  type CleanDeleteGuardItem,
  type CleanDeletePreview,
} from '@/types/cleanDelete'
import type { UserDetail } from '@/types/identity'

import { fetchCleanDeletePreview } from './cleanDeleteApi'
import { CleanDeleteDialog, type CleanDeleteOutcome } from './CleanDeleteDialog'
import { Panel } from './panels'

function GuardItem({
  item,
  tone,
}: {
  item: CleanDeleteGuardItem
  tone: 'blocker' | 'warning'
}) {
  const Icon = tone === 'blocker' ? OctagonAlert : TriangleAlert
  return (
    <li
      className={cn(
        'flex items-start gap-3 rounded-md border px-3 py-2.5',
        tone === 'blocker'
          ? 'border-danger/40 bg-danger-soft text-danger-foreground'
          : 'border-warning/40 bg-warning-soft text-warning-foreground',
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 space-y-0.5">
        <span className="block font-medium">{guardTitle(item.code)}</span>
        {/* The server's own words; plain English on staging. */}
        <span className="block text-caption break-words">{item.message}</span>
      </span>
    </li>
  )
}

function ImpactGroup({
  title,
  rows,
}: {
  title: string
  rows: ReadonlyArray<{ label: string; value: string; alarm?: boolean }>
}) {
  if (rows.length === 0) return null
  return (
    <section className="min-w-0 rounded-md border border-border p-3">
      <h4 className="text-overline text-foreground-muted uppercase">{title}</h4>
      <dl className="mt-2 space-y-1.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-3">
            <dt className="min-w-0 text-caption text-foreground-muted">{row.label}</dt>
            <dd
              className={cn(
                'font-medium tabular-nums',
                row.alarm && 'text-danger-foreground',
              )}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Impact({ preview }: { preview: CleanDeletePreview }) {
  const { counts, financialSummary: money } = preview
  const groups = IMPACT_GROUPS.map((group) => ({
    title: group.title,
    rows: group.rows
      .filter(([key]) => counts[key] !== undefined)
      .map(([key, label]) => ({
        label,
        value: formatCount(counts[key] ?? 0),
        alarm: key === 'activeLiveRoomsHosted' && (counts[key] ?? 0) > 0,
      })),
  }))
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {groups.map((group) => (
        <ImpactGroup key={group.title} title={group.title} rows={group.rows} />
      ))}
      <ImpactGroup
        title="Files"
        rows={[
          {
            label: 'Photos and media',
            value: formatCount(preview.estimatedMediaFiles),
          },
          {
            label: 'Encrypted KYC documents',
            value: formatCount(preview.estimatedVaultFiles),
          },
        ]}
      />
      <ImpactGroup
        title="Money"
        rows={[
          {
            label: 'Wallet',
            value: `${formatDiamonds(money.walletDiamondBalance)} diamonds`,
          },
          {
            label: 'Withdrawable earnings',
            value: `${formatDiamonds(money.hostWithdrawableDiamonds)} diamonds`,
          },
          {
            label: 'Pending withdrawals',
            value: formatCount(money.pendingOrApprovedWithdrawalsCount),
          },
        ]}
      />
    </div>
  )
}

/**
 * The Danger zone tab (root plan.md D1).
 *
 * The preview is a dry run and loads as soon as the tab opens (E3), so the
 * full impact is on screen before any button. It is never served from cache:
 * a stale "can delete" is the one thing this tab must not show.
 */
export function DangerZonePanel({ user }: { user: UserDetail }) {
  const userId = user.identity.id
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  /*
   * Either way the record is gone: drop it, refresh every users list and the
   * tab counts, and go back to the directory (its detail now 404s).
   */
  const leave = (outcome: CleanDeleteOutcome) => {
    queryClient.removeQueries({ queryKey: queryKeys.users.detail(userId) })
    void queryClient.invalidateQueries({ queryKey: queryKeys.users.all })
    /* User totals and host counts show on these too. */
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all })
    void queryClient.invalidateQueries({ queryKey: queryKeys.hosts.all })
    if (outcome.kind === 'gone') {
      toast.info('This account had already been deleted.')
      void navigate(ROUTES.users)
      return
    }
    /* The summary shows on the list: this record no longer exists (E8). */
    void navigate(ROUTES.users, { state: { cleanDeleteResult: outcome.result } })
  }
  const query = useQuery({
    queryKey: queryKeys.users.cleanDeletePreview(userId),
    queryFn: ({ signal }) => fetchCleanDeletePreview(userId, signal),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    retry: false,
  })

  return (
    <Panel
      title="Clean delete account"
      description="Permanently erases this account and everything it left on CallsChat. This cannot be undone."
    >
      <div className="space-y-5">
        <ul className="list-disc space-y-1 pl-5 text-body text-foreground-muted">
          <li>
            Removes the account, its chats, calls, posts, media and KYC documents, and
            signs it out everywhere at once.
          </li>
          <li>Ends any live room or call it is in.</li>
          <li>
            Frees its phone number, email and username — anyone can register them again.
          </li>
          <li>The server keeps a permanent audit record of who did it and why.</li>
        </ul>

        {query.isPending ? (
          <LoadingState variant="cards" rows={3} />
        ) : query.isError ? (
          query.error instanceof NotFoundError ? (
            <p className="text-body text-foreground-muted">
              This account no longer exists — it may have just been deleted.
            </p>
          ) : (
            <ErrorState
              title="Couldn't check what a delete would remove"
              {...(isAppError(query.error) ? { description: query.error.message } : {})}
              onRetry={() => void query.refetch()}
            />
          )
        ) : (
          <>
            {query.data.blockers.length > 0 ? (
              <section aria-labelledby="clean-delete-blockers" className="space-y-2">
                <h3 id="clean-delete-blockers" className="text-body-strong">
                  This account can&apos;t be clean-deleted
                </h3>
                <ul className="space-y-2">
                  {query.data.blockers.map((item) => (
                    <GuardItem key={item.code} item={item} tone="blocker" />
                  ))}
                </ul>
              </section>
            ) : null}

            {query.data.warnings.length > 0 ? (
              <section aria-labelledby="clean-delete-warnings" className="space-y-2">
                <h3 id="clean-delete-warnings" className="text-body-strong">
                  Before you delete
                </h3>
                <ul className="space-y-2">
                  {query.data.warnings.map((item) => (
                    <GuardItem key={item.code} item={item} tone="warning" />
                  ))}
                </ul>
              </section>
            ) : null}

            <section aria-labelledby="clean-delete-impact" className="space-y-2">
              <h3 id="clean-delete-impact" className="text-body-strong">
                What would be removed
              </h3>
              <Impact preview={query.data} />
            </section>

            {query.data.canDelete ? (
              <div className="flex justify-end border-t border-border pt-4">
                <CleanDeleteDialog
                  preview={query.data}
                  onDone={leave}
                  onStale={() => void query.refetch()}
                />
              </div>
            ) : null}
          </>
        )}
      </div>
    </Panel>
  )
}
