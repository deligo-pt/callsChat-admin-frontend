import { Check, CheckCircle2, Copy, TriangleAlert } from 'lucide-react'

import { DateTime } from '@/components/display'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatCount } from '@/lib/format'
import { useCopyToClipboard } from '@/lib/hooks/useCopyToClipboard'
import type { CleanDeleteResult } from '@/types/cleanDelete'

/** The result's record keys worth naming; the rest only add to the total. */
const RECORD_LABELS: ReadonlyArray<readonly [string, string]> = [
  ['directConversations1v1', '1-on-1 chats'],
  ['directMessages', 'Direct messages'],
  ['groupMessages', 'Group messages'],
  ['channelMessages', 'Channel messages'],
  ['callLogs', 'Call records'],
  ['withdrawalRequests', 'Withdrawal requests'],
  ['paymentDetails', 'Payment details'],
]

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className="min-w-0 text-foreground-muted">{label}</dt>
      <dd className="text-right font-medium tabular-nums">{value}</dd>
    </div>
  )
}

/**
 * What a clean delete removed (root plan.md D3, E8). Shown on the Users list
 * after the redirect, because the record it came from no longer exists.
 */
export function CleanDeleteSummary({
  result,
  onClose,
}: {
  result: CleanDeleteResult
  onClose: () => void
}) {
  const { copy, copied } = useCopyToClipboard()
  const { targetSummary: who, deletedDatabaseRecords: records } = result
  const storage = result.storageCleanup
  const eviction = result.runtimeEviction
  const failed = [...storage.mediaKeysFailed, ...storage.vaultKeysFailed]
  const totalRecords = Object.values(records).reduce<number>(
    (sum, value) => (typeof value === 'number' ? sum + value : sum),
    0,
  )
  const name =
    who.displayName ?? (who.username ? `@${who.username}` : result.deletedUserId)

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 className="size-5 text-success" aria-hidden="true" />
            Account deleted
          </DialogTitle>
          <DialogDescription>
            {name}
            {who.username && who.displayName ? ` (@${who.username})` : ''} is gone for
            good. Its phone number, email and username can be registered again.
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-6 space-y-4 overflow-y-auto px-6 py-1">
          {failed.length > 0 ? (
            <div
              role="status"
              className="space-y-2 rounded-md border border-warning/40 bg-warning-soft px-3 py-2.5 text-warning-foreground"
            >
              <p className="flex items-start gap-2 text-body">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  <span className="font-medium">
                    {formatCount(failed.length)}{' '}
                    {failed.length === 1 ? 'file' : 'files'} couldn&apos;t be removed
                    from storage.
                  </span>{' '}
                  The account itself is deleted. Send these file keys to the ops team so
                  they can remove them by hand.
                </span>
              </p>
              <ul className="max-h-32 space-y-1 overflow-y-auto rounded-sm bg-surface px-2 py-1.5 font-mono text-caption break-all text-foreground">
                {failed.map((item) => (
                  <li key={item.key}>
                    {item.key}
                    <span className="text-foreground-muted"> — {item.error}</span>
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  void copy(
                    failed.map((item) => `${item.key}\t${item.error}`).join('\n'),
                  )
                }
              >
                {copied ? <Check /> : <Copy />}
                {copied ? 'Copied' : 'Copy failed file keys'}
              </Button>
            </div>
          ) : null}

          <section aria-labelledby="clean-delete-records">
            <h3 id="clean-delete-records" className="text-body-strong">
              Records removed
            </h3>
            <dl className="mt-1 divide-y divide-border text-body">
              {RECORD_LABELS.filter(([key]) => typeof records[key] === 'number').map(
                ([key, label]) => (
                  <Row
                    key={key}
                    label={label}
                    value={formatCount(records[key] as number)}
                  />
                ),
              )}
              <Row
                label="Total, incl. the account"
                value={formatCount(totalRecords + 1)}
              />
            </dl>
          </section>

          <section aria-labelledby="clean-delete-files">
            <h3 id="clean-delete-files" className="text-body-strong">
              Files and sessions
            </h3>
            <dl className="mt-1 divide-y divide-border text-body">
              <Row
                label="Photos and media"
                value={`${formatCount(storage.mediaKeysDeleted)} of ${formatCount(storage.mediaKeysAttempted)}`}
              />
              <Row
                label="Encrypted KYC documents"
                value={`${formatCount(storage.vaultKeysDeleted)} of ${formatCount(storage.vaultKeysAttempted)}`}
              />
              <Row
                label="Signed out everywhere"
                value={
                  eviction.redisSessionRevoked && eviction.socketsDisconnected
                    ? 'Yes'
                    : 'Not confirmed'
                }
              />
              <Row
                label="Live rooms ended"
                value={formatCount(eviction.terminatedLiveKitRooms.length)}
              />
              <Row
                label="Deleted at"
                value={<DateTime value={result.executedAt} timeZone="Asia/Dhaka" />}
              />
            </dl>
          </section>
        </div>

        <DialogFooter>
          <Button type="button" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
