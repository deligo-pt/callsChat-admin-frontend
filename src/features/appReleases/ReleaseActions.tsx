import { Download, MoreHorizontal, Pencil, Radio, Undo2 } from 'lucide-react'

import { appReleaseDownloadUrl } from '@/api/appReleases'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { releaseLabel, type AppRelease } from '@/types/appReleases'

import { isRollback, type LiveBuild } from './labels'

/**
 * One row's actions (plan.md AR3, guide §7.5). Behind a menu: promoting
 * changes what every new user installs, which should never be one stray click
 * away. There is no delete, by design (D8).
 */

export function ReleaseActions({
  release,
  live,
  canManage,
  onEdit,
  onPromote,
}: {
  release: AppRelease
  /** The current live build of the same app, or `null` if it has none. */
  live: LiveBuild | null
  canManage: boolean
  onEdit: (release: AppRelease) => void
  onPromote: (release: AppRelease) => void
}) {
  const label = releaseLabel(release)
  /* The public route serves ACTIVE builds only (measured: 404 otherwise). */
  const downloadable = release.status === 'ACTIVE'
  const rollback = isRollback(release, live)

  if (!canManage && !downloadable) return null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Actions for ${label}`}>
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="truncate text-caption text-foreground-muted">
          {label}
        </DropdownMenuLabel>
        {canManage && !release.isLatest ? (
          <DropdownMenuItem onSelect={() => onPromote(release)}>
            {rollback ? <Undo2 aria-hidden="true" /> : <Radio aria-hidden="true" />}
            {rollback ? 'Roll back to this build' : 'Set as live download'}
          </DropdownMenuItem>
        ) : null}
        {canManage ? (
          <DropdownMenuItem onSelect={() => onEdit(release)}>
            <Pencil aria-hidden="true" />
            Edit details and status
          </DropdownMenuItem>
        ) : null}
        {downloadable ? (
          <>
            {canManage ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem asChild>
              <a
                href={appReleaseDownloadUrl(release.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-start gap-0.5"
              >
                <span className="flex items-center gap-2">
                  <Download className="size-4" aria-hidden="true" />
                  Download APK
                </span>
                <span className="pl-6 text-caption text-foreground-muted">
                  Counts as a download in the stats
                </span>
              </a>
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
