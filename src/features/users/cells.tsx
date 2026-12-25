import { MaskedValue, PhoneNumber, StatusBadge } from '@/components/display'
import { Badge } from '@/components/ui/badge'
import { formatDate } from '@/lib/datetime'
import { resolveStatus } from '@/lib/status'
import { restrictionOf, type UserSummary } from '@/types/identity'

import { HostBadge } from './HostBadge'

/**
 * Cell renderers for the user directory.
 *
 * Separated from `userColumns.tsx` so that file exports only its column
 * configuration — a module mixing component and non-component exports breaks
 * React Fast Refresh, and the lint rule enforcing that is worth respecting.
 */

/**
 * Restriction badges.
 *
 * plan.md Phase 3, "Rules enforced": an account status and a capability
 * restriction are structurally different things and are never merged into one
 * indicator. A gifting block is a restriction badge; it is not a status.
 */
export function RestrictionCell({ user }: { user: UserSummary }) {
  const restrictions = user.activeRestrictions.map(restrictionOf)

  if (restrictions.length === 0) {
    return <span className="text-caption text-foreground-subtle">None</span>
  }

  // Two badges keep the row height stable; the rest collapse into a counter.
  const shown = restrictions.slice(0, 2)
  const remaining = restrictions.length - shown.length

  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1">
      {shown.map((restriction) => (
        <span
          key={restriction.capability}
          title={describe(restriction)}
          className="max-w-full min-w-0"
        >
          {/*
           * May wrap: "Diamond purchase blocked" is wider than a 360px card's
           * value column and pushed the page sideways (found in U1).
           */}
          <StatusBadge
            domain="restriction"
            value={restriction.capability}
            className="max-w-full whitespace-normal"
          />
        </span>
      ))}
      {remaining > 0 ? (
        <span
          className="text-caption text-foreground-muted"
          title={restrictions.slice(2).map(describe).join('\n')}
        >
          +{remaining}
        </span>
      ) : null}
    </span>
  )
}

/**
 * "Messaging — <reason> · until 5 Nov 2026", from whatever the row carries.
 * The list sends the reason and expiry since 2026-11-01 (`restrictionOf`).
 */
function describe(restriction: ReturnType<typeof restrictionOf>): string {
  const parts = [resolveStatus('restriction', restriction.capability).label]
  if (restriction.reason) parts.push(restriction.reason)
  parts.push(
    restriction.expiresAt ? `until ${formatDate(restriction.expiresAt)}` : 'no expiry',
  )
  return parts.join(' — ')
}

export function IdentityCell({ user }: { user: UserSummary }) {
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="flex items-center gap-1.5">
        <span className="truncate font-medium">{user.displayName}</span>
        <HostBadge user={user} />
      </span>
      {user.username ? (
        <span className="truncate text-caption text-foreground-muted">
          @{user.username}
        </span>
      ) : null}
    </span>
  )
}

/**
 * Contact details: the full phone number, then the email (plan.md Part 2,
 * E2).
 *
 * Phone numbers are shown in full to everyone who can open Users, with a call
 * link and copy — that is the point of the list for the teams who phone
 * users. The email keeps its mask: the decision covered numbers only.
 */
export function ContactCell({ user }: { user: UserSummary }) {
  if (!user.phone && !user.email) {
    return <span className="text-caption text-foreground-subtle">—</span>
  }
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      {user.phone ? (
        <PhoneNumber value={user.phone} verified={user.phoneVerified} />
      ) : null}
      {user.email ? (
        <span className="text-caption text-foreground-muted">
          <MaskedValue value={user.email} kind="email" />
        </span>
      ) : null}
    </span>
  )
}

/** Business phone and email — Business users tab only. */
export function BusinessContactCell({ user }: { user: UserSummary }) {
  const phone = user.businessInfo?.businessPhone?.trim()
  const email = user.businessInfo?.businessEmail?.trim()
  if (!phone && !email) {
    return <span className="text-caption text-foreground-subtle">—</span>
  }
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      {phone ? <PhoneNumber value={phone} label="business phone" /> : null}
      {email ? (
        <span className="truncate text-caption text-foreground-muted">{email}</span>
      ) : null}
    </span>
  )
}

/**
 * Company and `@handle`, on the Business users tab (plan.md Part 2, U1). The
 * handle is shown with an `@`, as the apps do; search takes it either way.
 */
export function BusinessCell({ user }: { user: UserSummary }) {
  const info = user.businessInfo
  const company = info?.companyName?.trim()
  const handle = info?.businessHandle?.trim()
  if (!company && !handle)
    return <span className="text-caption text-foreground-subtle">—</span>
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="flex items-center gap-1.5">
        <span className="truncate">{company ?? handle}</span>
        {info?.isVerified ? (
          <Badge className="bg-success-soft text-success-foreground">Verified</Badge>
        ) : null}
      </span>
      {company && handle ? (
        <span className="truncate text-caption text-foreground-muted">@{handle}</span>
      ) : null}
    </span>
  )
}
