import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { toast } from 'sonner'

import { fetchLiveHosts } from '@/api/hosts'
import { queryKeys } from '@/api/queryKeys'
import { ConfirmActionDialog } from '@/components/feedback'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import type { SystemSettings } from '@/types/settings'

import { SettingsCard } from '../SettingsCard'
import { useLiveStreamMutation } from '../useSettings'

import {
  APPROVAL_LABEL,
  APPROVAL_OFF_TEXT,
  APPROVAL_ON_TEXT,
  saveErrorMessage,
} from './labels'

/**
 * The host approval switch (plan.md HA1, D1–D2).
 *
 * Saves **after a confirmation, in both directions**: OFF lets every user go
 * live at once; ON stops the auto-provisioned hosts until they apply. There
 * is no Save button — it is one global flag with an immediate effect, like
 * the Bootstrap kill switches.
 *
 * The switch always shows the **server's** value: it only moves once the
 * save is confirmed and refetched, so a failed save cannot leave it showing
 * a state the backend never accepted.
 */

/** One page of the roster is all the count is ever drawn from (plan.md O3). */
const COUNT_QUERY = { page: 1, limit: 100 } as const

export function HostApprovalCard({
  settings,
  canEdit,
  canSeeHosts,
}: {
  settings: SystemSettings
  canEdit: boolean
  /** Whether this admin may read the host roster, for the count in the warning. */
  canSeeHosts: boolean
}) {
  const current = settings.requireHostApproval
  const [pending, setPending] = useState<boolean | null>(null)
  const switchRef = useRef<HTMLButtonElement>(null)

  const mutation = useLiveStreamMutation()

  /*
   * Read only when an admin is about to turn approval back ON — the one
   * moment the number matters — and only if they can see the roster at all.
   */
  const hosts = useQuery({
    queryKey: queryKeys.hosts.list(COUNT_QUERY),
    queryFn: ({ signal }) => fetchLiveHosts(COUNT_QUERY, signal),
    enabled: pending === true && canSeeHosts,
    staleTime: 0,
  })

  function close() {
    setPending(null)
    requestAnimationFrame(() => switchRef.current?.focus())
  }

  if (current === undefined) {
    return (
      <SettingsCard title="Who can go live">
        <Alert>
          <AlertDescription>
            This backend doesn&rsquo;t report the host approval setting yet, so it
            can&rsquo;t be shown or changed here.
          </AlertDescription>
        </Alert>
      </SettingsCard>
    )
  }

  const error = saveErrorMessage(mutation.error)
  const turningOn = pending === true

  let autoCount: string | null = null
  if (turningOn && hosts.data) {
    const count = hosts.data.data.filter(
      (host) => host.isAutoProvisioned === true && host.status === 'ACTIVE',
    ).length
    const more = hosts.data.pagination.total > hosts.data.data.length
    autoCount = `${more ? 'At least ' : ''}${count} active ${count === 1 ? 'host' : 'hosts'}`
  }

  return (
    <SettingsCard
      title="Who can go live"
      description="Who may start a live audio or video room. Takes effect for every user immediately."
      updatedAt={settings.updatedAt}
      updatedBy={settings.updatedBy}
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <Label htmlFor="require-host-approval" className="text-body-strong">
              {APPROVAL_LABEL}
            </Label>
            <p
              id="require-host-approval-description"
              className="text-caption text-foreground-muted"
              data-testid="host-approval-state"
            >
              {current ? APPROVAL_ON_TEXT : APPROVAL_OFF_TEXT}
            </p>
          </div>
          <Switch
            id="require-host-approval"
            ref={switchRef}
            checked={current}
            disabled={!canEdit || mutation.isPending}
            aria-describedby="require-host-approval-description"
            onCheckedChange={(next) => {
              mutation.reset()
              setPending(next)
            }}
          />
        </div>

        {error ? (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      <ConfirmActionDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) close()
        }}
        reason="none"
        severity={turningOn ? 'warning' : 'critical'}
        title={turningOn ? 'Require host approval again?' : 'Turn on Open Live Mode?'}
        target={
          turningOn
            ? 'Users who went live without applying'
            : 'Every user who isn’t suspended or banned'
        }
        effect={
          turningOn
            ? 'Users who only went live in Open Live Mode must submit a host application and be approved before going live again. Hosts an admin approved are not affected.'
            : 'Anyone can start a live audio or video room straight away, without applying. Their host profile is created on their first broadcast. Suspended and banned hosts stay blocked.'
        }
        details={
          turningOn && canSeeHosts ? (
            <p
              className="text-body text-foreground-muted"
              data-testid="auto-host-count"
            >
              {hosts.isPending
                ? 'Counting auto-provisioned hosts…'
                : autoCount
                  ? `Affected now: ${autoCount} that started without an application.`
                  : 'The number of affected hosts could not be counted.'}
            </p>
          ) : undefined
        }
        confirmLabel={turningOn ? 'Require approval' : 'Turn off approval'}
        loading={mutation.isPending}
        onConfirm={() => {
          if (pending === null) return
          const next = pending
          mutation.mutate(
            { requireHostApproval: next },
            {
              onSuccess: () => {
                toast.success(
                  next
                    ? 'Host approval is on. New hosts must apply first.'
                    : 'Open Live Mode is on. Anyone can go live now.',
                )
                close()
              },
              onError: () => close(),
            },
          )
        }}
      />
    </SettingsCard>
  )
}
