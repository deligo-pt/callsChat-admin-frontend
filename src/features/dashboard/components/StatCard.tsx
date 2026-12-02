import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Minus,
  type LucideIcon,
} from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/cn'
import { formatCount } from '@/lib/format'

import { CountUp } from './CountUp'

/**
 * A KPI card (plan.md §3): label, big number, a round icon badge on a soft
 * tone, and an optional change chip and link.
 *
 * Tones are the design system's, never raw colours (D3). `attention` gives the
 * card a warning edge for numbers someone should act on, e.g. flagged users.
 */

export type Tone = 'primary' | 'accent' | 'success' | 'warning' | 'danger' | 'locked'

const BADGE: Record<Tone, string> = {
  primary: 'bg-primary-soft text-primary-700',
  accent: 'bg-info-soft text-info-foreground',
  success: 'bg-success-soft text-success-foreground',
  warning: 'bg-warning-soft text-warning-foreground',
  danger: 'bg-danger-soft text-danger-foreground',
  locked: 'bg-locked-soft text-locked-foreground',
}

export function IconBadge({
  icon: Icon,
  tone,
  className,
}: {
  icon: LucideIcon
  tone: Tone
  className?: string | undefined
}) {
  return (
    <span
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-xl',
        BADGE[tone],
        className,
      )}
      aria-hidden="true"
    >
      <Icon className="size-5" />
    </span>
  )
}

/**
 * Change against a period. The server sends a percentage already (3.1 = 3.1%,
 * plan.md §1.1); this only formats it. Up is green and down is red unless
 * `upIsBad`, where rising is the bad direction.
 */
export function DeltaChip({
  percent,
  period,
  upIsBad = false,
}: {
  percent: number
  period: string
  upIsBad?: boolean
}) {
  const flat = Math.abs(percent) < 0.05
  const up = percent > 0
  const good = flat ? null : up !== upIsBad
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight
  const shown = `${up ? '+' : flat ? '' : '−'}${Math.abs(percent).toLocaleString(
    undefined,
    {
      maximumFractionDigits: 1,
    },
  )}%`

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-caption">
      <span
        className={cn(
          'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium tabular-nums',
          good === null && 'bg-neutral-soft text-neutral-foreground',
          good === true && 'bg-success-soft text-success-foreground',
          good === false && 'bg-danger-soft text-danger-foreground',
        )}
      >
        <Icon className="size-3.5" aria-hidden="true" />
        {shown}
      </span>
      <span className="text-foreground-muted">{period}</span>
    </span>
  )
}

const SOLID_CARD: Record<Tone, string> = {
  primary:
    'border-white/35 bg-gradient-to-br from-primary-500/90 to-primary-700/85 text-white shadow-[0_8px_24px_-4px_rgba(37,99,235,0.3)] ring-1 ring-inset ring-white/35 backdrop-blur-2xl backdrop-saturate-150',
  accent:
    'border-white/35 bg-gradient-to-br from-accent-500/90 to-accent-700/85 text-white shadow-[0_8px_24px_-4px_rgba(56,189,248,0.3)] ring-1 ring-inset ring-white/35 backdrop-blur-2xl backdrop-saturate-150',
  success:
    'border-white/35 bg-gradient-to-br from-green-500/90 to-green-700/85 text-white shadow-[0_8px_24px_-4px_rgba(0,179,99,0.3)] ring-1 ring-inset ring-white/35 backdrop-blur-2xl backdrop-saturate-150',
  warning:
    'border-white/35 bg-gradient-to-br from-orange-500/90 to-orange-600/85 text-white shadow-[0_8px_24px_-4px_rgba(252,140,0,0.3)] ring-1 ring-inset ring-white/35 backdrop-blur-2xl backdrop-saturate-150',
  danger:
    'border-white/35 bg-gradient-to-br from-red-500/90 to-red-700/85 text-white shadow-[0_8px_24px_-4px_rgba(254,75,24,0.3)] ring-1 ring-inset ring-white/35 backdrop-blur-2xl backdrop-saturate-150',
  locked:
    'border-white/35 bg-gradient-to-br from-violet-500/90 to-violet-700/85 text-white shadow-[0_8px_24px_-4px_rgba(192,93,214,0.3)] ring-1 ring-inset ring-white/35 backdrop-blur-2xl backdrop-saturate-150',
}

const SOFT_CARD: Record<Tone, string> = {
  primary:
    'border-white/85 bg-primary-soft/65 shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)] ring-1 ring-inset ring-white/80 backdrop-blur-2xl backdrop-saturate-150 dark:border-white/15 dark:bg-primary-soft/35 dark:ring-white/10',
  accent:
    'border-white/85 bg-info-soft/65 shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)] ring-1 ring-inset ring-white/80 backdrop-blur-2xl backdrop-saturate-150 dark:border-white/15 dark:bg-info-soft/35 dark:ring-white/10',
  success:
    'border-white/85 bg-success-soft/65 shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)] ring-1 ring-inset ring-white/80 backdrop-blur-2xl backdrop-saturate-150 dark:border-white/15 dark:bg-success-soft/35 dark:ring-white/10',
  warning:
    'border-white/85 bg-warning-soft/65 shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)] ring-1 ring-inset ring-white/80 backdrop-blur-2xl backdrop-saturate-150 dark:border-white/15 dark:bg-warning-soft/35 dark:ring-white/10',
  danger:
    'border-white/85 bg-danger-soft/65 shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)] ring-1 ring-inset ring-white/80 backdrop-blur-2xl backdrop-saturate-150 dark:border-white/15 dark:bg-danger-soft/35 dark:ring-white/10',
  locked:
    'border-white/85 bg-locked-soft/65 shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)] ring-1 ring-inset ring-white/80 backdrop-blur-2xl backdrop-saturate-150 dark:border-white/15 dark:bg-locked-soft/35 dark:ring-white/10',
}

export function StatCard({
  label,
  value,
  format = formatCount,
  icon,
  tone = 'primary',
  variant = 'default',
  footer,
  link,
  attention = false,
  loading = false,
  unavailable = false,
  className,
  style,
}: {
  label: string
  value: number | undefined
  format?: (value: number) => string
  icon: LucideIcon
  tone?: Tone
  variant?: 'default' | 'solid' | 'soft'
  /** A change chip or a short note under the number. */
  footer?: ReactNode
  link?: { to: string; label: string } | undefined
  attention?: boolean
  loading?: boolean
  /** The source failed with nothing to show: a dash, not an endless skeleton. */
  unavailable?: boolean
  className?: string | undefined
  style?: CSSProperties | undefined
}) {
  const isSolid = variant === 'solid'
  const effectiveTone = attention ? 'warning' : tone

  return (
    <article
      aria-label={label}
      className={cn(
        'group relative flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-xl border p-4 shadow-sm transition-all',
        variant === 'default' &&
          'border-white/75 bg-white/45 shadow-[0_8px_32px_rgba(31,38,135,0.08)] ring-1 ring-white/60 backdrop-blur-xl backdrop-saturate-150 ring-inset hover:bg-white/60 dark:border-white/15 dark:bg-card/45 dark:ring-white/10',
        variant === 'soft' && SOFT_CARD[effectiveTone],
        isSolid && SOLID_CARD[effectiveTone],
        attention && !isSolid && 'border-warning/50',
        className,
      )}
      style={style}
    >
      {isSolid ? (
        <span
          className="pointer-events-none absolute -right-5 -bottom-5 size-24 rounded-full bg-white/10"
          aria-hidden="true"
        />
      ) : null}
      {attention && !isSolid ? (
        <span
          className="absolute inset-x-0 top-0 h-0.5 bg-warning"
          aria-hidden="true"
        />
      ) : null}

      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1.5">
          <p
            className={cn(
              'truncate text-body font-medium',
              isSolid ? 'text-white/90' : 'text-foreground-muted',
            )}
          >
            {label}
          </p>
          {unavailable ? (
            <p
              className={cn(
                'text-3xl leading-none font-bold',
                isSolid ? 'text-white/80' : 'text-foreground-muted',
              )}
              aria-hidden="true"
            >
              —
            </p>
          ) : loading || value === undefined ? (
            <Skeleton className={cn('h-9 w-24', isSolid && 'bg-white/20')} />
          ) : (
            <CountUp
              value={value}
              format={format}
              className={cn(
                'block text-4xl leading-none font-bold tracking-tight',
                isSolid ? 'text-white' : 'text-foreground',
              )}
            />
          )}
        </div>
        <IconBadge
          icon={icon}
          tone={effectiveTone}
          className={isSolid ? 'rounded-full bg-white/20 text-white' : undefined}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {unavailable ? (
          <p
            className={cn(
              'text-caption',
              isSolid ? 'text-white/80' : 'text-foreground-muted',
            )}
          >
            Not available
          </p>
        ) : loading || value === undefined ? (
          <Skeleton className={cn('h-4 w-24', isSolid && 'bg-white/20')} />
        ) : footer ? (
          <div
            className={cn(
              'min-w-0',
              isSolid &&
                '[&_*]:text-white/90 [&_span>span:first-child]:bg-white/20 [&_span>span:first-child]:text-white',
            )}
          >
            {footer}
          </div>
        ) : (
          <span />
        )}

        {link && !loading && !unavailable ? (
          <Link
            to={link.to}
            className={cn(
              'inline-flex items-center gap-1 rounded-sm text-caption font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              isSolid ? 'text-white/95' : 'text-primary',
            )}
          >
            {link.label} <ArrowRight className="size-3" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </article>
  )
}
