import { z } from 'zod'

import { idSchema, isoDateTime, paginationSchema } from '@/types/common'
import { SEMVER_PATTERN } from '@/types/legal'

/**
 * App Releases — `/admin/app-releases/*` (plan.md §2, AR0).
 *
 * Measured on staging 2026-11-29, **GETs only**: `stats` and the paged list
 * match the guide, `limit` over 100 and an unknown enum are 400s, and there is
 * no `GET /admin/app-releases/:id`. Staging held no release, so the row shape
 * below is the guide's (§3). Fields the guide calls nullable are nullable here,
 * and the counters are not trusted to be present, so a real row we have never
 * seen degrades instead of failing the whole page (plan.md O2).
 */

export const APP_TYPES = ['PERSONAL', 'BUSINESS'] as const
export type AppType = (typeof APP_TYPES)[number]

export const APP_PLATFORMS = ['ANDROID', 'IOS'] as const
export type AppPlatform = (typeof APP_PLATFORMS)[number]

export const APP_RELEASE_STATUSES = ['DRAFT', 'ACTIVE', 'DISABLED'] as const
export type AppReleaseStatus = (typeof APP_RELEASE_STATUSES)[number]

/** Display names (guide header). The server falls back to the same names. */
export const APP_NAMES: Readonly<Record<AppType, string>> = {
  PERSONAL: 'CallsChat',
  BUSINESS: 'CallsChat Business',
}

/** `limit` above 100 is a 400 (measured); the default is 20. */
export const MAX_RELEASE_LIMIT = 100

/** Presign rules (guide §3): 1 KB to 300 MB, `.apk`, SemVer, code ≥ 1. */
export const APK_MIN_BYTES = 1024
export const APK_MAX_BYTES = 314_572_800
export const APK_CONTENT_TYPE = 'application/vnd.android.package-archive'
export const APK_EXTENSION = /\.apk$/i
export { SEMVER_PATTERN }

/** Server codes from the guide (§4.3–4.5). Not measured: they need writes. */
export const RELEASE_ERROR_CODES = {
  duplicateVersionName: 'DUPLICATE_VERSION_NAME',
  duplicateVersionCode: 'DUPLICATE_VERSION_CODE',
  duplicateRelease: 'DUPLICATE_RELEASE',
  apkNotUploaded: 'APK_NOT_UPLOADED',
  cannotDisableLatest: 'CANNOT_DISABLE_LATEST_RELEASE',
} as const

export function isAppType(value: unknown): value is AppType {
  return typeof value === 'string' && (APP_TYPES as readonly string[]).includes(value)
}

export function isAppReleaseStatus(value: unknown): value is AppReleaseStatus {
  return (
    typeof value === 'string' &&
    (APP_RELEASE_STATUSES as readonly string[]).includes(value)
  )
}

export function isAppPlatform(value: unknown): value is AppPlatform {
  return (
    typeof value === 'string' && (APP_PLATFORMS as readonly string[]).includes(value)
  )
}

const count = z.int().nonnegative().catch(0)

export const appReleaseSchema = z.object({
  id: idSchema,
  appType: z.enum(APP_TYPES),
  platform: z.enum(APP_PLATFORMS).catch('ANDROID'),
  appName: z.string().nullish(),
  packageName: z.string().nullish(),
  versionName: z.string(),
  versionCode: z.int(),
  fileName: z.string(),
  storageKey: z.string().nullish(),
  fileSizeBytes: count,
  sha256Checksum: z.string().nullish(),
  mimeType: z.string().nullish(),
  releaseNotes: z.string().nullish(),
  minOsVersion: z.string().nullish(),
  status: z.enum(APP_RELEASE_STATUSES),
  isLatest: z.boolean(),
  isMandatory: z.boolean().catch(false),
  downloadCount: count,
  uploadedByAdminId: z.string().nullish(),
  uploadedByAdmin: z
    .object({
      id: z.string(),
      email: z.string().nullish(),
      displayName: z.string().nullish(),
    })
    .nullish(),
  publishedAt: isoDateTime.nullish(),
  downloadPath: z.string().nullish(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
})
export type AppRelease = z.infer<typeof appReleaseSchema>

const appStatsSchema = z.object({
  totalVersions: count,
  totalDownloads: count,
  latest: appReleaseSchema.partial().extend({ id: idSchema }).nullable().catch(null),
})

export const appReleaseStatsSchema = z.object({
  totalVersions: count,
  totalDownloads: count,
  personal: appStatsSchema,
  business: appStatsSchema,
})
export type AppReleaseStats = z.infer<typeof appReleaseStatsSchema>

export const appReleaseStatsEnvelopeSchema = z.object({
  success: z.literal(true),
  data: appReleaseStatsSchema,
})

export const appReleaseListSchema = z.object({
  success: z.literal(true),
  data: z.array(appReleaseSchema),
  pagination: paginationSchema,
})

export const appReleaseEnvelopeSchema = z.object({
  success: z.literal(true),
  message: z.string().optional(),
  data: appReleaseSchema,
})

export interface PresignRequest {
  readonly appType: AppType
  readonly platform?: AppPlatform
  readonly versionName: string
  readonly versionCode: number
  readonly fileName: string
  readonly fileSizeBytes: number
}

export const presignResponseSchema = z.object({
  uploadUrl: z.string().min(1),
  storageKey: z.string().min(1),
  contentType: z.string().catch(APK_CONTENT_TYPE),
  expiresInSeconds: z.int().positive().catch(900),
})
export type PresignResponse = z.infer<typeof presignResponseSchema>

export const presignEnvelopeSchema = z.object({
  success: z.literal(true),
  data: presignResponseSchema,
})

export interface CreateAppReleaseRequest {
  readonly appType: AppType
  readonly platform?: AppPlatform
  readonly appName?: string | null
  readonly packageName?: string | null
  readonly versionName: string
  readonly versionCode: number
  readonly fileName: string
  readonly storageKey: string
  readonly sha256Checksum?: string | null
  readonly releaseNotes?: string | null
  readonly minOsVersion?: string | null
  readonly status?: AppReleaseStatus
  readonly setAsLatest?: boolean
  readonly isMandatory?: boolean
}

export interface UpdateAppReleaseRequest {
  readonly appName?: string | null
  readonly releaseNotes?: string | null
  readonly minOsVersion?: string | null
  readonly status?: AppReleaseStatus
  readonly isMandatory?: boolean
}

/** `{appName} · v{versionName} (Code {versionCode})` — guide §5 UX rule. */
export function releaseLabel(
  release: Pick<AppRelease, 'appType' | 'versionName' | 'versionCode'> & {
    readonly appName?: string | null | undefined
  },
): string {
  const name = release.appName?.trim() || APP_NAMES[release.appType]
  return `${name} · v${release.versionName} (Code ${release.versionCode})`
}
