import { isAppError } from '@/api/errors'
import { formatBytes } from '@/lib/format'
import {
  APK_EXTENSION,
  APK_MAX_BYTES,
  APK_MIN_BYTES,
  APP_NAMES,
  RELEASE_ERROR_CODES,
  SEMVER_PATTERN,
  type AppType,
} from '@/types/appReleases'

/**
 * The upload form's rules and error mapping (plan.md AR2, D7). Kept out of the
 * drawer so the component is only about layout and the 3-step flow.
 */

export interface UploadValues {
  readonly app: AppType
  readonly file: File | null
  readonly appName: string
  readonly versionName: string
  readonly versionCode: string
  readonly minOsVersion: string
  readonly releaseNotes: string
}

export type UploadField =
  'file' | 'appName' | 'versionName' | 'versionCode' | 'minOsVersion'
export type UploadErrors = Partial<Record<UploadField, string>>

/** Android's own ceiling for `versionCode` (2100000000). */
const MAX_VERSION_CODE = 2_100_000_000

export function checkFile(file: File): string | null {
  if (!APK_EXTENSION.test(file.name)) return 'Choose an .apk file.'
  if (file.size < APK_MIN_BYTES) {
    return `This file is ${formatBytes(file.size)}. An APK must be at least 1 KB.`
  }
  if (file.size > APK_MAX_BYTES) {
    return `This file is ${formatBytes(file.size)}. The limit is 300 MB.`
  }
  return null
}

export function parseVersionCode(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isSafeInteger(value) && value >= 1 && value <= MAX_VERSION_CODE
    ? value
    : null
}

export function validateUpload(values: UploadValues): UploadErrors {
  const errors: UploadErrors = {}
  if (!values.file) errors.file = 'Choose the APK to upload.'
  else {
    const problem = checkFile(values.file)
    if (problem) errors.file = problem
  }
  const name = values.versionName.trim()
  if (!name) errors.versionName = 'Enter the version name, for example 1.2.0.'
  else if (!SEMVER_PATTERN.test(name)) {
    errors.versionName = 'Use a version like 1.2.0 (major.minor.patch).'
  }
  if (!values.versionCode.trim()) {
    errors.versionCode = 'Enter the version code, for example 12.'
  } else if (parseVersionCode(values.versionCode) === null) {
    errors.versionCode = 'Use a whole number from 1 upwards.'
  }
  if (values.appName.trim().length > 100) {
    errors.appName = 'Keep the app name under 100 characters.'
  }
  if (values.minOsVersion.trim().length > 50) {
    errors.minOsVersion = 'Keep this under 50 characters.'
  }
  return errors
}

/**
 * Soft warnings — the upload is allowed, but the admin should look twice.
 * `live` is the app's current live build, from `stats`.
 */
export function uploadWarnings(
  values: UploadValues,
  parsedPackage: string | null,
  live: { readonly versionName: string; readonly versionCode: number } | null,
): string[] {
  const warnings: string[] = []
  const pkg = parsedPackage?.toLowerCase() ?? ''
  if (pkg) {
    const looksBusiness = pkg.includes('business')
    if (looksBusiness && values.app === 'PERSONAL') {
      warnings.push(
        `This APK's package (${parsedPackage}) looks like ${APP_NAMES.BUSINESS}, but you are uploading it to ${APP_NAMES.PERSONAL}.`,
      )
    } else if (!looksBusiness && values.app === 'BUSINESS') {
      warnings.push(
        `This APK's package (${parsedPackage}) does not look like ${APP_NAMES.BUSINESS}. Check you picked the right app.`,
      )
    }
  }
  const code = parseVersionCode(values.versionCode)
  if (live && code !== null && code <= live.versionCode) {
    warnings.push(
      `The live ${APP_NAMES[values.app]} build is v${live.versionName} (Code ${live.versionCode}). Phones with it installed will refuse a build with a lower or equal code as an update.`,
    )
  }
  return warnings
}

export interface MappedError {
  readonly field?: UploadField
  readonly message: string
}

/** Turns a presign or commit failure into a field error or a form message. */
export function mapUploadError(error: unknown, fallback: string): MappedError {
  if (!isAppError(error)) {
    return { message: error instanceof Error ? error.message : fallback }
  }
  switch (error.serverCode) {
    case RELEASE_ERROR_CODES.duplicateVersionName:
      return {
        field: 'versionName',
        message:
          'This version name is already used. Increase it, for example to the next patch.',
      }
    case RELEASE_ERROR_CODES.duplicateVersionCode:
      return {
        field: 'versionCode',
        message: 'This version code is already used. Increase the build number.',
      }
    default:
      break
  }
  const fieldError = error.fieldErrors.find((item) =>
    ['versionName', 'versionCode', 'appName', 'minOsVersion'].includes(item.field),
  )
  if (fieldError) {
    return { field: fieldError.field as UploadField, message: fieldError.message }
  }
  if (
    error.fieldErrors.some(
      (item) => item.field === 'fileName' || item.field === 'fileSizeBytes',
    )
  ) {
    return { field: 'file', message: error.message }
  }
  return { message: error.message || fallback }
}

/**
 * SHA-256 of the file, hex. `null` when the browser can't (no Web Crypto
 * outside a secure context, or out of memory on a very large file) — the
 * checksum is optional, so the upload goes ahead without it (plan.md D6).
 */
export async function sha256Hex(file: File): Promise<string | null> {
  try {
    if (!globalThis.crypto?.subtle) return null
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    return Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
  } catch {
    return null
  }
}
