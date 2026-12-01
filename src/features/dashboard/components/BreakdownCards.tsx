import type { CSSProperties } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/cn'
import { formatCount } from '@/lib/format'
import type { DashboardSnapshot } from '@/types/dashboard'

import { DashboardSection } from './DashboardSection'
import { ProgressRow, type BarTone } from './ProgressRow'

/**
 * Who the users are (plan.md DB4): status, roles and account types from the
 * snapshot's `breakdowns`, as labelled bars.
 *
 * ⚠️ **The groups do not always add up to the user total.** On staging
 * (2026-11-11) status sums to 32 and roles to 32 against 33 users — one
 * account sits in a state the breakdown does not list. Bars are therefore
 * sized against the real total, and the gap is shown as its own row rather than
 * hidden by stretching the listed groups to 100%.
 */

type Breakdowns = DashboardSnapshot['breakdowns']

interface Row {
  readonly label: string
  readonly count: number
  readonly tone: BarTone
}

function withGap(rows: Row[], total: number, gapLabel: string): Row[] {
  const listed = rows.reduce((sum, r) => sum + r.count, 0)
  const gap = total - listed
  return gap > 0 ? [...rows, { label: gapLabel, count: gap, tone: 'neutral' }] : rows
}

/**
 * `gapLabel` names the accounts the breakdown leaves out. For status it is
 * "Banned or not listed": the breakdown has no banned bucket, so every banned
 * account must be in the gap (staging 2026-11-11: exactly one, BANNED), though
 * the gap may hold others too (plan.md O7).
 */
function Rows({
  rows,
  total,
  gapLabel = 'Not listed',
}: {
  rows: Row[]
  total: number
  gapLabel?: string
}) {
  return (
    <div className="space-y-3.5">
      {withGap(rows, total, gapLabel).map((r) => (
        <ProgressRow
          key={r.label}
          label={r.label}
          count={r.count}
          total={total}
          tone={r.tone}
        />
      ))}
    </div>
  )
}

function RowsSkeleton({ count }: { count: number }) {
  return (
    <div className="space-y-4" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="space-y-1.5">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-2 w-full" />
        </div>
      ))}
    </div>
  )
}

interface CardProps {
  breakdowns: Breakdowns | undefined
  totalUsers: number | undefined
  loading: boolean
  /** The snapshot failed with nothing to show (DB5); the page banner has Retry. */
  unavailable?: boolean | undefined
  className?: string | undefined
  style?: CSSProperties | undefined
}

const TONE_HEX: Record<BarTone, string> = {
  primary: '#2563eb',
  accent: '#38bdf8',
  success: '#00b363',
  warning: '#fc8c00',
  danger: '#fe4b18',
  locked: '#c05dd6',
  neutral: '#91949d',
}

const TONE_DOT: Record<BarTone, string> = {
  primary: 'bg-primary',
  accent: 'bg-accent',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  locked: 'bg-locked',
  neutral: 'bg-neutral',
}

function StatusDonut({ rows, total }: { rows: Row[]; total: number }) {
  const allRows = withGap(rows, total, 'Banned or not listed')
  const chartData = allRows.filter((r) => r.count > 0)

  return (
    <div className="flex flex-col gap-4">
      <div className="relative mx-auto h-40 w-full max-w-[200px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey="count"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={44}
              outerRadius={68}
              paddingAngle={3}
              strokeWidth={0}
            >
              {chartData.map((entry) => (
                <Cell key={entry.label} fill={TONE_HEX[entry.tone]} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value) => [formatCount(Number(value ?? 0)), 'Accounts']}
              contentStyle={{
                borderRadius: '0.5rem',
                border: '1px solid var(--color-border)',
                backgroundColor: 'var(--color-popover)',
                color: 'var(--color-popover-foreground)',
                fontSize: '0.75rem',
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="tabular text-h4 font-semibold text-foreground">
            {formatCount(total)}
          </span>
          <span className="text-[11px] text-foreground-muted">Total</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-2">
        {allRows.map((r) => {
          const pct = total > 0 ? Math.round((r.count / total) * 100) : 0
          return (
            <div
              key={r.label}
              className="flex items-center justify-between gap-2 text-caption"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span
                  className={cn('size-2.5 shrink-0 rounded-full', TONE_DOT[r.tone])}
                  aria-hidden="true"
                />
                <span className="truncate text-foreground-muted">{r.label}</span>
              </span>
              <span className="shrink-0 tabular font-medium text-foreground">
                {formatCount(r.count)}{' '}
                <span className="text-foreground-muted">({pct}%)</span>
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function StatusBreakdownCard({
  breakdowns,
  totalUsers,
  loading,
  unavailable = false,
  className,
  style,
}: CardProps) {
  const ready = breakdowns && totalUsers !== undefined
  return (
    <DashboardSection
      title="Users by status"
      error={unavailable ? 'Not available right now.' : null}
      errorTone="muted"
      description={ready ? `${formatCount(totalUsers)} accounts in all` : undefined}
      loading={loading || !ready}
      skeleton={<RowsSkeleton count={4} />}
      className={className}
      style={style}
    >
      {ready ? (
        <StatusDonut
          total={totalUsers}
          rows={[
            { label: 'Active', count: breakdowns.status.active, tone: 'success' },
            {
              label: 'Pending',
              count: breakdowns.status.pendingVerification,
              tone: 'warning',
            },
            { label: 'Suspended', count: breakdowns.status.suspended, tone: 'danger' },
            { label: 'Inactive', count: breakdowns.status.inactive, tone: 'neutral' },
          ]}
        />
      ) : null}
    </DashboardSection>
  )
}

export function RolesBreakdownCard({
  breakdowns,
  totalUsers,
  loading,
  unavailable = false,
  className,
  style,
}: CardProps) {
  const ready = breakdowns && totalUsers !== undefined
  return (
    <DashboardSection
      title="Roles and account types"
      error={unavailable ? 'Not available right now.' : null}
      errorTone="muted"
      loading={loading || !ready}
      skeleton={<RowsSkeleton count={5} />}
      className={className}
      style={style}
    >
      {ready ? (
        <div className="space-y-5">
          <div className="space-y-3">
            <h3 className="text-overline text-foreground-muted uppercase">Roles</h3>
            <Rows
              total={totalUsers}
              rows={[
                { label: 'Users', count: breakdowns.roles.user, tone: 'primary' },
                {
                  label: 'Moderators',
                  count: breakdowns.roles.moderator,
                  tone: 'accent',
                },
                { label: 'Admins', count: breakdowns.roles.admin, tone: 'locked' },
              ]}
            />
          </div>
          <div className="space-y-3 border-t border-border pt-4">
            <h3 className="text-overline text-foreground-muted uppercase">
              Account types
            </h3>
            <Rows
              total={totalUsers}
              rows={[
                {
                  label: 'Personal',
                  count: breakdowns.accountTypes.personal,
                  tone: 'primary',
                },
                {
                  label: 'Business',
                  count: breakdowns.accountTypes.business,
                  tone: 'accent',
                },
              ]}
            />
          </div>
        </div>
      ) : null}
    </DashboardSection>
  )
}
