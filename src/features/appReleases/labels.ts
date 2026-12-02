import { APP_NAMES, type AppRelease } from '@/types/appReleases'

/** The parsed APK name, or the app's own name when the build has none. */
export function appNameOf(release: Pick<AppRelease, 'appName' | 'appType'>): string {
  return release.appName?.trim() || APP_NAMES[release.appType]
}

export interface LiveBuild {
  readonly versionName: string
  readonly versionCode: number
}

/** Making an older build live is a rollback, and says so (D10). */
export function isRollback(release: AppRelease, live: LiveBuild | null): boolean {
  return live !== null && release.versionCode < live.versionCode
}
