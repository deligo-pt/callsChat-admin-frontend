/**
 * Reads the name, package, version and minimum Android version out of an
 * `.apk`'s `AndroidManifest.xml`, in the browser, before uploading
 * (guide §5, plan.md D5).
 *
 * ⚠️ `app-info-parser` is loaded **only when this runs** (dynamic import), so
 * its ~450 KB browser bundle never lands in the main chunk. Its package
 * `main` is Node code (`commander`, `fs`); the self-contained browser build is
 * `dist/app-info-parser.min.js`, which is what is imported here.
 *
 * Any failure — an unusual manifest, a corrupted file, the chunk failing to
 * load — rejects, and the form stays fully editable by hand.
 */

export interface ParsedApk {
  readonly appName: string | null
  readonly packageName: string | null
  readonly versionName: string | null
  readonly versionCode: number | null
  readonly minOsVersion: string | null
}

/** Guide §5's table, completed for the levels it skipped. */
const SDK_TO_ANDROID: Readonly<Record<number, string>> = {
  21: 'Android 5.0+',
  22: 'Android 5.1+',
  23: 'Android 6.0+',
  24: 'Android 7.0+',
  25: 'Android 7.1+',
  26: 'Android 8.0+',
  27: 'Android 8.1+',
  28: 'Android 9.0+',
  29: 'Android 10+',
  30: 'Android 11+',
  31: 'Android 12+',
  32: 'Android 12L+',
  33: 'Android 13+',
  34: 'Android 14+',
  35: 'Android 15+',
  36: 'Android 16+',
}

export function androidVersionForSdk(sdk: number): string {
  return SDK_TO_ANDROID[sdk] ?? `Android API ${sdk}+`
}

interface RawManifest {
  readonly package?: unknown
  readonly versionName?: unknown
  readonly versionCode?: unknown
  readonly usesSdk?: { readonly minSdkVersion?: unknown }
  readonly application?: { readonly label?: unknown }
}

type ParserClass = new (file: File) => { parse(): Promise<RawManifest> }

async function loadParser(): Promise<ParserClass> {
  const module = (await import('app-info-parser/dist/app-info-parser.min.js')) as {
    default?: unknown
  }
  const Parser = (module.default ?? module) as ParserClass
  if (typeof Parser !== 'function') throw new Error('APK reader failed to load.')
  return Parser
}

function text(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string' && typeof raw !== 'number') return null
  const trimmed = String(raw).trim()
  /* An unresolved resource reference is not a name. */
  return trimmed && !trimmed.startsWith('resourceId:') ? trimmed : null
}

export async function parseApk(file: File): Promise<ParsedApk> {
  const Parser = await loadParser()
  const info = await new Parser(file).parse()

  const code = Number(info.versionCode)
  const minSdk = Number(info.usesSdk?.minSdkVersion)

  return {
    appName: text(info.application?.label),
    packageName: text(info.package),
    versionName: text(info.versionName),
    versionCode: Number.isInteger(code) && code > 0 ? code : null,
    minOsVersion:
      Number.isInteger(minSdk) && minSdk > 0 ? androidVersionForSdk(minSdk) : null,
  }
}
