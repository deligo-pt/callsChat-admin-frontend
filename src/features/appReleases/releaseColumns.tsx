import type { AdminColumn } from '@/components/data'
import { CopyableId, StatusBadge } from '@/components/display'
import { formatBytes, formatCount } from '@/lib/format'
import type { AppRelease } from '@/types/appReleases'

import { ApkCell, UploadedCell, VersionCell } from './cells'

/**
 * Version history columns (plan.md AR1, D12). The order is the server's —
 * live build first, then newest build code — and no header re-sorts.
 */

export const releaseColumns: readonly AdminColumn<AppRelease>[] = [
  {
    id: 'apk',
    header: 'APK name & package',
    card: 'title',
    sticky: true,
    width: '15rem',
    cell: (release) => <ApkCell release={release} />,
  },
  {
    id: 'version',
    header: 'Version',
    card: 'meta',
    width: '13rem',
    cell: (release) => <VersionCell release={release} />,
  },
  {
    id: 'status',
    header: 'Status',
    card: 'status',
    width: '7rem',
    cell: (release) => <StatusBadge domain="appRelease" value={release.status} />,
  },
  {
    id: 'size',
    header: 'Size',
    card: 'meta',
    width: '6rem',
    align: 'right',
    cell: (release) => (
      <span className="whitespace-nowrap tabular-nums">
        {formatBytes(release.fileSizeBytes)}
      </span>
    ),
  },
  {
    id: 'downloads',
    header: 'Downloads',
    card: 'meta',
    width: '7rem',
    align: 'right',
    cell: (release) => (
      <span className="tabular-nums">{formatCount(release.downloadCount)}</span>
    ),
  },
  {
    id: 'sha256',
    header: 'SHA-256',
    card: 'meta',
    width: '11rem',
    cell: (release) =>
      release.sha256Checksum ? (
        <CopyableId value={release.sha256Checksum} maxLength={14} label="SHA-256" />
      ) : (
        <span className="text-caption text-foreground-muted">Not recorded</span>
      ),
  },
  {
    id: 'uploaded',
    header: 'Uploaded by',
    card: 'meta',
    width: '11rem',
    cell: (release) => <UploadedCell release={release} />,
  },
]
