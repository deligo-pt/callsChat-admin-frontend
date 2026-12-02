import { Download, Layers, Smartphone } from 'lucide-react'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/cn'
import { formatCount } from '@/lib/format'
import { APP_NAMES, type AppReleaseStats, type AppType } from '@/types/appReleases'

import { LiveBadge } from './cells'

/**
 * KPI cards from `GET /admin/app-releases/stats` (plan.md AR1, guide §7.2).
 * Styled to match the compact, colorful card system of the updated admin UI.
 */
export function ReleaseStats({
  stats,
  loading,
}: {
  stats: AppReleaseStats | undefined
  loading: boolean
}) {
  return (
    <section aria-labelledby="release-stats-heading" className="space-y-2.5">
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
          icon={Layers}
          tone="primary"
        />
        <TotalCard
          label="Total downloads"
          hint="Both apps, every build"
          value={stats?.totalDownloads}
          loading={loading}
          icon={Download}
          tone="success"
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
      className="col-span-2 flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-border bg-card p-4 shadow-sm sm:col-span-1"
      data-testid={`release-stat-${app.toLowerCase()}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-caption font-medium text-foreground-muted">
          <span
            className={cn(
              'flex size-7 shrink-0 items-center justify-center rounded-lg',
              app === 'PERSONAL'
                ? 'bg-primary-soft text-primary-700'
                : 'bg-info-soft text-info-foreground',
            )}
            aria-hidden="true"
          >
            <Smartphone className="size-3.5" />
          </span>
          <span className="truncate">{APP_NAMES[app]}</span>
        </span>
        {latest ? <LiveBadge /> : null}
      </div>

      {loading ? (
        <Skeleton className="h-7 w-32" />
      ) : latest ? (
        <p className="min-w-0 text-h3 font-semibold text-foreground">
          <span className="sr-only">{name} </span>
          <span className="tabular-nums">v{latest.versionName}</span>{' '}
          <span className="text-body font-normal text-foreground-muted tabular-nums">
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
  icon: Icon,
  tone,
}: {
  label: string
  hint: string
  value: number | undefined
  loading: boolean
  icon: typeof Layers
  tone: 'primary' | 'success'
}) {
  return (
    <li
      className={cn(
        'flex min-w-0 flex-col justify-between gap-2 rounded-xl border p-4 shadow-sm',
        tone === 'primary'
          ? 'border-primary/20 bg-primary-soft/55'
          : 'border-success/25 bg-success-soft/60',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-caption font-medium text-foreground-muted">
          {label}
        </span>
        <span
          className={cn(
            'flex size-7 shrink-0 items-center justify-center rounded-lg bg-card shadow-xs',
            tone === 'primary' ? 'text-primary-700' : 'text-success-foreground',
          )}
          aria-hidden="true"
        >
          <Icon className="size-3.5" />
        </span>
      </div>

      {loading || value === undefined ? (
        <Skeleton className="h-7 w-16" />
      ) : (
        <p className="text-2xl leading-none font-bold tracking-tight text-foreground tabular-nums">
          {formatCount(value)}
        </p>
      )}
      <span className="text-caption text-foreground-muted">{hint}</span>
    </li>
  )
}
