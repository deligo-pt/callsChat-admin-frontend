import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/cn'
import { formatCount } from '@/lib/format'
import { APP_NAMES, type AppReleaseStats, type AppType } from '@/types/appReleases'

import { LiveBadge } from './cells'

/**
 * KPI cards from `GET /admin/app-releases/stats` (plan.md AR1, guide §7.2).
 *
 * One card per app with the build users get today, then the totals. Platform
 * figures: they ignore the filters below, and say so.
 */
export function ReleaseStats({
  stats,
  loading,
}: {
  stats: AppReleaseStats | undefined
  loading: boolean
}) {
  return (
    <section aria-labelledby="release-stats-heading" className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="release-stats-heading"
          className="text-overline text-foreground-subtle uppercase"
        >
          Live downloads
        </h2>
        <span className="text-caption text-foreground-muted">
          All builds, unaffected by the filters below
        </span>
      </div>
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <AppCard app="PERSONAL" stats={stats} loading={loading} />
        <AppCard app="BUSINESS" stats={stats} loading={loading} />
        <TotalCard
          label="Stored builds"
          hint="Kept forever: builds are never deleted"
          value={stats?.totalVersions}
          loading={loading}
        />
        <TotalCard
          label="Total downloads"
          hint="Both apps, every build"
          value={stats?.totalDownloads}
          loading={loading}
        />
      </ul>
    </section>
  )
}

function AppCard({
  app,
  stats,
  loading,
}: {
  app: AppType
  stats: AppReleaseStats | undefined
  loading: boolean
}) {
  const figures = app === 'PERSONAL' ? stats?.personal : stats?.business
  const latest = figures?.latest
  const name = latest?.appName?.trim() || APP_NAMES[app]

  return (
    <li
      className="col-span-2 flex min-w-0 flex-col gap-1 rounded-md border border-border bg-surface p-4 sm:col-span-1"
      data-testid={`release-stat-${app.toLowerCase()}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-caption text-foreground-muted">
          {APP_NAMES[app]}
        </span>
        {latest ? <LiveBadge /> : null}
      </div>
      {loading ? (
        <Skeleton className="h-7 w-32" />
      ) : latest ? (
        <p className="min-w-0 text-h3 text-foreground">
          <span className="sr-only">{name} </span>
          <span className="tabular-nums">v{latest.versionName}</span>{' '}
          <span className="text-body text-foreground-muted tabular-nums">
            (Code {latest.versionCode})
          </span>
        </p>
      ) : (
        <p className="text-body font-medium text-foreground-muted">No live build yet</p>
      )}
      {loading || !figures ? (
        <Skeleton className="h-4 w-40" />
      ) : (
        <p className="text-caption text-foreground-muted">
          {formatCount(figures.totalDownloads)} downloads ·{' '}
          {formatCount(figures.totalVersions)}{' '}
          {figures.totalVersions === 1 ? 'build' : 'builds'}
        </p>
      )}
    </li>
  )
}

function TotalCard({
  label,
  hint,
  value,
  loading,
}: {
  label: string
  hint: string
  value: number | undefined
  loading: boolean
}) {
  return (
    <li
      className={cn(
        'flex min-w-0 flex-col gap-1 rounded-md border border-border bg-surface-muted p-4',
      )}
    >
      <span className="text-caption text-foreground-muted">{label}</span>
      {loading || value === undefined ? (
        <Skeleton className="h-7 w-16" />
      ) : (
        <p className="text-h3 text-foreground tabular-nums">{formatCount(value)}</p>
      )}
      <span className="text-caption text-foreground-muted">{hint}</span>
    </li>
  )
}
