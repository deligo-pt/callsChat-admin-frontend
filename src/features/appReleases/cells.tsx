import { DateTime } from '@/components/display'
import type { AppRelease } from '@/types/appReleases'

import { appNameOf } from './labels'

/** Cells for the version history (plan.md AR1, D12). */

/** Green LIVE pill: the build the landing page serves for that app. */
export function LiveBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-caption font-semibold text-success-foreground">
      <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
      LIVE
    </span>
  )
}

export function ApkCell({ release }: { release: AppRelease }) {
  return (
    <div className="min-w-0">
      <p className="truncate font-medium text-foreground">{appNameOf(release)}</p>
      <p className="truncate font-mono text-caption text-foreground-muted">
        {release.packageName ?? release.fileName}
      </p>
    </div>
  )
}

export function VersionCell({ release }: { release: AppRelease }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="font-medium whitespace-nowrap text-foreground tabular-nums">
        v{release.versionName}
      </span>
      <span className="text-caption whitespace-nowrap text-foreground-muted tabular-nums">
        (Code {release.versionCode})
      </span>
      {release.isLatest ? <LiveBadge /> : null}
    </div>
  )
}

export function UploadedCell({ release }: { release: AppRelease }) {
  const who =
    release.uploadedByAdmin?.displayName ??
    release.uploadedByAdmin?.email ??
    'Unknown admin'
  return (
    <div className="min-w-0">
      <p className="truncate text-foreground">{who}</p>
      <p className="text-caption text-foreground-muted">
        <DateTime value={release.createdAt} variant="date" />
      </p>
    </div>
  )
}
