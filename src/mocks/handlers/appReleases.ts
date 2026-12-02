import { delay, http, HttpResponse } from 'msw'

import { currentMockAdmin } from './auth'
import { API_PREFIX, applyScenario, errorResponse, isEmptyScenario } from './shared'

/**
 * Mock of `/admin/app-releases/*` and the public `/app-releases/*`
 * (plan.md D3, AR0).
 *
 * **Measured on staging 2026-11-29 (GETs only), copied word for word:**
 * - the `stats` and list envelopes, with `totalPages: 1` on an empty list;
 * - `limit` over 100 and unknown `appType` / `status` / `platform` are
 *   `400 FST_ERR_VALIDATION` with `querystring/<field>` messages;
 * - there is no `GET /admin/app-releases/:id` (`ROUTE_NOT_FOUND`);
 * - the public 404s: "Active APK release not found" and
 *   "Active Android APK release for BUSINESS not found".
 *
 * **From the guide only (writes were not sent, plan.md O2):** presign, commit,
 * PATCH and promote, their error codes and their wording. The 409 messages
 * and the body validation texts are written in the server's style, not
 * copied. Version uniqueness is assumed to be per app and platform.
 *
 * The PUT to storage has its own handler here (`releases/*` on the media
 * host, registered before the catalog's catch-all), so a commit can be
 * refused with `APK_NOT_UPLOADED` unless a PUT arrived for the presigned key,
 * as the real `HeadObject` check would. `slowUploads(ms)` holds those PUTs so
 * Cancel can be exercised — Playwright cannot hold a request the service
 * worker answers.
 */

const BASE = `${API_PREFIX}/admin/app-releases`
const PUBLIC = `${API_PREFIX}/app-releases`
const VALIDATION = 'FST_ERR_VALIDATION' as const
const MEDIA = 'https://media.callschat.com/calls-chat-media'

const APPS = ['PERSONAL', 'BUSINESS'] as const
const PLATFORMS = ['ANDROID', 'IOS'] as const
const STATUSES = ['DRAFT', 'ACTIVE', 'DISABLED'] as const
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/
const MIN_BYTES = 1024
const MAX_BYTES = 314_572_800
const APK_TYPE = 'application/vnd.android.package-archive'

type App = (typeof APPS)[number]
type Platform = (typeof PLATFORMS)[number]
type Status = (typeof STATUSES)[number]

interface MockRelease {
  id: string
  appType: App
  platform: Platform
  appName: string
  packageName: string | null
  versionName: string
  versionCode: number
  fileName: string
  storageKey: string
  fileSizeBytes: number
  sha256Checksum: string | null
  mimeType: string
  releaseNotes: string | null
  minOsVersion: string | null
  status: Status
  isLatest: boolean
  isMandatory: boolean
  downloadCount: number
  uploadedByAdminId: string
  uploadedByAdmin: { id: string; email: string | null; displayName: string | null }
  publishedAt: string | null
  downloadPath: string
  createdAt: string
  updatedAt: string
}

/* ------------------------------------------------------------------ *
 * State
 * ------------------------------------------------------------------ */

const SUPER = {
  id: 'cmt8orkov00004upco3oifg2v',
  email: 'admin@callschat.com',
  displayName: 'Super Administrator',
}

const NAMES: Record<App, string> = {
  PERSONAL: 'CallsChat',
  BUSINESS: 'CallsChat Business',
}
const PACKAGES: Record<App, string> = {
  PERSONAL: 'com.callschat.app',
  BUSINESS: 'com.callschat.business',
}

/** A stable, realistic-looking 64-char hex digest for demo rows (not a real hash). */
function demoChecksum(seed: string): string {
  let state = 2166136261
  let out = ''
  while (out.length < 64) {
    for (const char of seed + out.length) {
      state = Math.imul(state ^ char.charCodeAt(0), 16777619) >>> 0
    }
    out += state.toString(16).padStart(8, '0')
  }
  return out.slice(0, 64)
}

function seedRow(
  index: number,
  appType: App,
  versionName: string,
  versionCode: number,
  status: Status,
  isLatest: boolean,
  daysAgo: number,
  sizeMb: number,
  downloads: number,
  releaseNotes: string | null,
): MockRelease {
  const at = new Date(Date.UTC(2026, 10, 28) - daysAgo * 86_400_000).toISOString()
  const id = `apk_seed_${String(index).padStart(2, '0')}`
  const slug = appType === 'PERSONAL' ? 'CallsChat' : 'CallsChatBusiness'
  const storageKey = `releases/${appType.toLowerCase()}/android/v${versionName}-b${versionCode}-${id.slice(-4)}.apk`
  return {
    id,
    appType,
    platform: 'ANDROID',
    appName: NAMES[appType],
    packageName: PACKAGES[appType],
    versionName,
    versionCode,
    fileName: `${slug}-v${versionName}.apk`,
    storageKey,
    fileSizeBytes: Math.round(sizeMb * 1_048_576),
    sha256Checksum: demoChecksum(id + versionName),
    mimeType: APK_TYPE,
    releaseNotes,
    minOsVersion: 'Android 8.0+',
    status,
    isLatest,
    isMandatory: false,
    downloadCount: downloads,
    uploadedByAdminId: SUPER.id,
    uploadedByAdmin: { ...SUPER },
    publishedAt: status === 'DRAFT' ? null : at,
    downloadPath: `/api/v1/app-releases/download/${id}`,
    createdAt: at,
    updatedAt: at,
  }
}

function seed(): MockRelease[] {
  return [
    seedRow(
      1,
      'PERSONAL',
      '1.3.0',
      14,
      'ACTIVE',
      true,
      3,
      61.4,
      842,
      '- Faster call setup on weak networks\n- Fixed notification sound on Android 14',
    ),
    seedRow(
      2,
      'PERSONAL',
      '1.4.0-beta.1',
      15,
      'DRAFT',
      false,
      1,
      63.0,
      0,
      'Internal test build. Not for the landing page.',
    ),
    seedRow(
      3,
      'PERSONAL',
      '1.2.1',
      13,
      'ACTIVE',
      false,
      19,
      60.8,
      1310,
      '- Crash fix when switching audio devices',
    ),
    seedRow(
      4,
      'PERSONAL',
      '1.2.0',
      12,
      'DISABLED',
      false,
      26,
      60.7,
      402,
      'Disabled: microphone permission loop on some Samsung devices.',
    ),
    seedRow(
      5,
      'BUSINESS',
      '1.1.0',
      6,
      'ACTIVE',
      true,
      6,
      74.2,
      215,
      '- Team inbox\n- Business profile badges',
    ),
    seedRow(6, 'BUSINESS', '1.0.4', 4, 'ACTIVE', false, 34, 72.9, 388, null),
  ]
}

let releases: MockRelease[] = seed()
/** Keys handed out by presign, so a commit can check it was asked for. */
let presigned = new Map<
  string,
  { appType: App; versionName: string; versionCode: number }
>()
/** Bytes received per storage key, as `HeadObject` would report them. */
let uploads = new Map<string, number>()
let uploadDelayMs = 0
let sequence = 100

/** Restore the demo seed. */
export function resetMockAppReleases(): void {
  releases = seed()
  presigned = new Map()
  uploads = new Map()
  uploadDelayMs = 0
  sequence = 100
}

/** Nothing uploaded yet — what staging actually holds (2026-11-29). */
export function emptyMockAppReleases(): void {
  releases = []
}

export function mockAppReleases(): readonly MockRelease[] {
  return releases
}

/*
 * Test switch (plan.md D3). The client refuses most inputs the server would,
 * so the server's own codes are unreachable through the UI. `rejectNext`
 * makes the next call to `route` answer with that code, once.
 */
type Route = 'presign' | 'commit' | 'update' | 'promote'
let rejection: { route: Route; code: string; message: string } | null = null

const REJECTION_STATUS: Record<string, number> = {
  DUPLICATE_VERSION_NAME: 409,
  DUPLICATE_VERSION_CODE: 409,
  DUPLICATE_RELEASE: 409,
  APK_NOT_UPLOADED: 400,
  CANNOT_DISABLE_LATEST_RELEASE: 400,
  FST_ERR_VALIDATION: 400,
  INTERNAL_ERROR: 500,
}

declare global {
  var __mockAppReleases:
    | {
        readonly rejectNext: (route: Route, code: string, message?: string) => void
        readonly empty: () => void
        readonly reset: () => void
        readonly slowUploads: (ms: number) => void
      }
    | undefined
}

globalThis.__mockAppReleases = {
  rejectNext: (route, code, message) => {
    rejection = { route, code, message: message ?? `Mock rejection: ${code}` }
  },
  empty: emptyMockAppReleases,
  reset: resetMockAppReleases,
  slowUploads: (ms) => {
    uploadDelayMs = Math.max(0, ms)
  },
}

function takeRejection(route: Route): Response | null {
  if (!rejection || rejection.route !== route) return null
  const { code, message } = rejection
  rejection = null
  return errorResponse(REJECTION_STATUS[code] ?? 400, code as never, message)
}

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

function guard(): Response | null {
  const admin = currentMockAdmin()
  if (!admin) {
    return errorResponse(
      401,
      'UNAUTHORIZED',
      'Missing or malformed Authorization token',
    )
  }
  /* The guide admits all three admin roles (plan.md O1). */
  if (!['ADMIN', 'SUPER_ADMIN', 'MODERATOR'].includes(admin.role)) {
    return errorResponse(403, 'FORBIDDEN', 'Access Denied')
  }
  return null
}

async function prelude(): Promise<Response | null> {
  return (await applyScenario()) ?? guard()
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await request.json()
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return null
  }
}

function enumMessage(
  where: string,
  field: string,
  values: readonly string[],
  received: unknown,
) {
  return `${where}/${field} Invalid enum value. Expected ${values
    .map((value) => `'${value}'`)
    .join(' | ')}, received '${String(received)}'`
}

function sorted(rows: MockRelease[]): MockRelease[] {
  return [...rows].sort(
    (a, b) => Number(b.isLatest) - Number(a.isLatest) || b.versionCode - a.versionCode,
  )
}

function latestOf(app: App): MockRelease | null {
  return releases.find((row) => row.appType === app && row.isLatest) ?? null
}

function makeLatest(target: MockRelease, at: string): void {
  for (const row of releases) {
    if (
      row !== target &&
      row.appType === target.appType &&
      row.platform === target.platform &&
      row.isLatest
    ) {
      row.isLatest = false
      row.updatedAt = at
    }
  }
  target.isLatest = true
  target.status = 'ACTIVE'
  target.publishedAt ??= at
  target.updatedAt = at
}

function uploader() {
  const admin = currentMockAdmin()
  return {
    id: admin?.id ?? SUPER.id,
    email: admin?.id === SUPER.id || !admin ? SUPER.email : null,
    displayName: admin?.displayName ?? SUPER.displayName,
  }
}

/** Body checks shared by presign and commit, in the server's style. */
function versionIssues(body: Record<string, unknown>): string[] {
  const issues: string[] = []
  const { appType, platform, versionName, versionCode, fileName } = body
  if (appType === undefined) issues.push('body/appType Required')
  else if (!APPS.includes(appType as App))
    issues.push(enumMessage('body', 'appType', APPS, appType))
  if (platform !== undefined && !PLATFORMS.includes(platform as Platform)) {
    issues.push(enumMessage('body', 'platform', PLATFORMS, platform))
  }
  if (typeof versionName !== 'string') issues.push('body/versionName Required')
  else if (!SEMVER.test(versionName)) {
    issues.push(
      'body/versionName versionName must be a valid semantic version (e.g. 1.2.0)',
    )
  }
  if (versionCode === undefined) issues.push('body/versionCode Required')
  else if (typeof versionCode !== 'number' || !Number.isInteger(versionCode)) {
    issues.push('body/versionCode Expected integer, received ' + typeof versionCode)
  } else if (versionCode < 1) {
    issues.push('body/versionCode Number must be greater than or equal to 1')
  }
  if (typeof fileName !== 'string') issues.push('body/fileName Required')
  else if (!/\.apk$/i.test(fileName))
    issues.push('body/fileName fileName must end with .apk')
  return issues
}

function duplicate(
  app: App,
  platform: Platform,
  versionName: string,
  versionCode: number,
): Response | null {
  const same = releases.filter(
    (row) => row.appType === app && row.platform === platform,
  )
  if (same.some((row) => row.versionName === versionName)) {
    return errorResponse(
      409,
      'DUPLICATE_VERSION_NAME' as never,
      `Version ${versionName} already exists for ${NAMES[app]}. Increase the version name.`,
    )
  }
  if (same.some((row) => row.versionCode === versionCode)) {
    return errorResponse(
      409,
      'DUPLICATE_VERSION_CODE' as never,
      `Version code ${versionCode} already exists for ${NAMES[app]}. Increase the build number.`,
    )
  }
  return null
}

/* ------------------------------------------------------------------ *
 * Handlers
 * ------------------------------------------------------------------ */

export const appReleaseHandlers = [
  http.get(`${BASE}/stats`, async () => {
    const stop = await prelude()
    if (stop) return stop
    const rows = isEmptyScenario() ? [] : releases
    const per = (app: App) => {
      const mine = rows.filter((row) => row.appType === app)
      return {
        totalVersions: mine.length,
        totalDownloads: mine.reduce((sum, row) => sum + row.downloadCount, 0),
        latest: isEmptyScenario() ? null : latestOf(app),
      }
    }
    return HttpResponse.json({
      success: true,
      data: {
        totalVersions: rows.length,
        totalDownloads: rows.reduce((sum, row) => sum + row.downloadCount, 0),
        personal: per('PERSONAL'),
        business: per('BUSINESS'),
      },
    })
  }),

  http.get(BASE, async ({ request }) => {
    const stop = await prelude()
    if (stop) return stop
    const url = new URL(request.url)
    const get = (key: string) => url.searchParams.get(key)

    const issues: string[] = []
    const appType = get('appType')
    const platform = get('platform')
    const status = get('status')
    if (appType !== null && !APPS.includes(appType as App)) {
      issues.push(enumMessage('querystring', 'appType', APPS, appType))
    }
    if (platform !== null && !PLATFORMS.includes(platform as Platform)) {
      issues.push(enumMessage('querystring', 'platform', PLATFORMS, platform))
    }
    if (status !== null && !STATUSES.includes(status as Status)) {
      issues.push(enumMessage('querystring', 'status', STATUSES, status))
    }
    const page = Number(get('page') ?? 1)
    const limit = Number(get('limit') ?? 20)
    if (!Number.isInteger(page) || page < 1) {
      issues.push('querystring/page Number must be greater than or equal to 1')
    }
    if (!Number.isInteger(limit) || limit < 1) {
      issues.push('querystring/limit Number must be greater than or equal to 1')
    } else if (limit > 100) {
      issues.push('querystring/limit Number must be less than or equal to 100')
    }
    if (issues.length > 0) return errorResponse(400, VALIDATION, issues.join(', '))

    const search = get('search')?.trim().toLowerCase() ?? ''
    const rows = sorted(isEmptyScenario() ? [] : releases).filter(
      (row) =>
        (!appType || row.appType === appType) &&
        (!platform || row.platform === platform) &&
        (!status || row.status === status) &&
        (!search ||
          row.versionName.toLowerCase().includes(search) ||
          row.fileName.toLowerCase().includes(search) ||
          (row.releaseNotes ?? '').toLowerCase().includes(search)),
    )
    const total = rows.length
    return HttpResponse.json({
      success: true,
      data: rows.slice((page - 1) * limit, page * limit),
      /* Measured: `totalPages` is 1, not 0, when there is nothing. */
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    })
  }),

  http.post(`${BASE}/presign`, async ({ request }) => {
    const stop = (await prelude()) ?? takeRejection('presign')
    if (stop) return stop
    const body = await readBody(request)
    if (!body) return errorResponse(400, VALIDATION, 'body must be object')

    const issues = versionIssues(body)
    const size = body['fileSizeBytes']
    if (size === undefined) issues.push('body/fileSizeBytes Required')
    else if (typeof size !== 'number' || !Number.isInteger(size)) {
      issues.push('body/fileSizeBytes Expected integer, received ' + typeof size)
    } else if (size < MIN_BYTES) {
      issues.push(
        `body/fileSizeBytes Number must be greater than or equal to ${MIN_BYTES}`,
      )
    } else if (size > MAX_BYTES) {
      issues.push(
        `body/fileSizeBytes Number must be less than or equal to ${MAX_BYTES}`,
      )
    }
    if (issues.length > 0) return errorResponse(400, VALIDATION, issues.join(', '))

    const app = body['appType'] as App
    const platform = (body['platform'] as Platform | undefined) ?? 'ANDROID'
    const versionName = body['versionName'] as string
    const versionCode = body['versionCode'] as number
    const conflict = duplicate(app, platform, versionName, versionCode)
    if (conflict) return conflict

    sequence += 1
    const suffix = sequence.toString(16).padStart(8, '0')
    const storageKey = `releases/${app.toLowerCase()}/${platform.toLowerCase()}/v${versionName}-b${versionCode}-${suffix}.apk`
    presigned.set(storageKey, { appType: app, versionName, versionCode })
    return HttpResponse.json({
      success: true,
      data: {
        uploadUrl: `${MEDIA}/${storageKey}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=mock`,
        storageKey,
        contentType: APK_TYPE,
        expiresInSeconds: 900,
      },
    })
  }),

  http.post(BASE, async ({ request }) => {
    const stop = (await prelude()) ?? takeRejection('commit')
    if (stop) return stop
    const body = await readBody(request)
    if (!body) return errorResponse(400, VALIDATION, 'body must be object')

    const issues = versionIssues(body)
    const storageKey = body['storageKey']
    if (typeof storageKey !== 'string' || storageKey.length === 0) {
      issues.push('body/storageKey Required')
    }
    const status = body['status']
    if (status !== undefined && !STATUSES.includes(status as Status)) {
      issues.push(enumMessage('body', 'status', STATUSES, status))
    }
    const sha = body['sha256Checksum']
    if (
      sha !== undefined &&
      sha !== null &&
      !(typeof sha === 'string' && /^[0-9a-f]{64}$/i.test(sha))
    ) {
      issues.push(
        'body/sha256Checksum sha256Checksum must be a 64-character hex string',
      )
    }
    if (issues.length > 0) return errorResponse(400, VALIDATION, issues.join(', '))

    const key = storageKey as string
    const uploadedBytes = uploads.get(key)
    if (!presigned.has(key) || uploadedBytes === undefined) {
      return errorResponse(
        400,
        'APK_NOT_UPLOADED' as never,
        'The APK file was not found in storage. Upload it before saving the release.',
      )
    }

    const app = body['appType'] as App
    const platform = (body['platform'] as Platform | undefined) ?? 'ANDROID'
    const versionName = body['versionName'] as string
    const versionCode = body['versionCode'] as number
    if (duplicate(app, platform, versionName, versionCode)) {
      return errorResponse(
        409,
        'DUPLICATE_RELEASE' as never,
        'This release was already saved.',
      )
    }

    const at = new Date().toISOString()
    sequence += 1
    const id = `apk_${sequence.toString(36)}_${Date.now().toString(36)}`
    const text = (field: string) => {
      const value = body[field]
      return typeof value === 'string' && value.trim() ? value.trim() : null
    }
    const row: MockRelease = {
      id,
      appType: app,
      platform,
      appName: text('appName') ?? NAMES[app],
      packageName: text('packageName'),
      versionName,
      versionCode,
      fileName: body['fileName'] as string,
      storageKey: key,
      /* Authoritative size from storage (guide §1: `HeadObject`). */
      fileSizeBytes: uploadedBytes,
      sha256Checksum: typeof sha === 'string' ? sha.toLowerCase() : null,
      mimeType: APK_TYPE,
      releaseNotes: text('releaseNotes'),
      minOsVersion: text('minOsVersion'),
      status: (status as Status | undefined) ?? 'ACTIVE',
      isLatest: false,
      isMandatory: body['isMandatory'] === true,
      downloadCount: 0,
      uploadedByAdminId: uploader().id,
      uploadedByAdmin: uploader(),
      publishedAt: (status ?? 'ACTIVE') === 'ACTIVE' ? at : null,
      downloadPath: `/api/v1/app-releases/download/${id}`,
      createdAt: at,
      updatedAt: at,
    }
    releases.push(row)
    presigned.delete(key)
    /* Assumed: going live forces ACTIVE, as promote does (guide §4.6). */
    if (body['setAsLatest'] !== false) makeLatest(row, at)
    return HttpResponse.json(
      { success: true, message: 'App release created successfully', data: row },
      { status: 201 },
    )
  }),

  http.patch(`${BASE}/:id`, async ({ params, request }) => {
    const stop = (await prelude()) ?? takeRejection('update')
    if (stop) return stop
    const row = releases.find((candidate) => candidate.id === params['id'])
    if (!row) return errorResponse(404, 'NOT_FOUND', 'App release not found')
    const body = await readBody(request)
    if (!body) return errorResponse(400, VALIDATION, 'body must be object')

    const issues: string[] = []
    const status = body['status']
    if (status !== undefined && !STATUSES.includes(status as Status)) {
      issues.push(enumMessage('body', 'status', STATUSES, status))
    }
    if (body['isMandatory'] !== undefined && typeof body['isMandatory'] !== 'boolean') {
      issues.push(
        'body/isMandatory Expected boolean, received ' + typeof body['isMandatory'],
      )
    }
    for (const field of ['appName', 'releaseNotes', 'minOsVersion']) {
      const value = body[field]
      if (value !== undefined && value !== null && typeof value !== 'string') {
        issues.push(`body/${field} Expected string, received ${typeof value}`)
      }
    }
    if (issues.length > 0) return errorResponse(400, VALIDATION, issues.join(', '))

    if (row.isLatest && (status === 'DISABLED' || status === 'DRAFT')) {
      return errorResponse(
        400,
        'CANNOT_DISABLE_LATEST_RELEASE' as never,
        'Cannot disable or draft the current latest release. Promote another version first.',
      )
    }

    const at = new Date().toISOString()
    if (body['appName'] !== undefined) {
      row.appName = (body['appName'] as string | null)?.trim() || NAMES[row.appType]
    }
    if (body['releaseNotes'] !== undefined) {
      row.releaseNotes = (body['releaseNotes'] as string | null)?.trim() || null
    }
    if (body['minOsVersion'] !== undefined) {
      row.minOsVersion = (body['minOsVersion'] as string | null)?.trim() || null
    }
    if (status !== undefined) {
      row.status = status as Status
      if (row.status === 'ACTIVE') row.publishedAt ??= at
    }
    if (typeof body['isMandatory'] === 'boolean') row.isMandatory = body['isMandatory']
    row.updatedAt = at
    return HttpResponse.json({
      success: true,
      message: 'App release updated successfully',
      data: row,
    })
  }),

  http.post(`${BASE}/:id/promote`, async ({ params }) => {
    const stop = (await prelude()) ?? takeRejection('promote')
    if (stop) return stop
    const row = releases.find((candidate) => candidate.id === params['id'])
    if (!row) return errorResponse(404, 'NOT_FOUND', 'App release not found')
    makeLatest(row, new Date().toISOString())
    return HttpResponse.json({
      success: true,
      message: `${row.appName} v${row.versionName} is now the latest release`,
      data: row,
    })
  }),

  /* Measured: there is no single-release read. */
  http.get(`${BASE}/:id`, ({ params }) =>
    errorResponse(
      404,
      'ROUTE_NOT_FOUND',
      `Cannot GET /api/v1/admin/app-releases/${String(params['id'])} – the requested route does not exist.`,
    ),
  ),

  /* ---------------------- storage (the PUT) ---------------------- */

  http.put(`${MEDIA}/releases/*`, async ({ request }) => {
    if (uploadDelayMs > 0) await delay(uploadDelayMs)
    const bytes = await request.arrayBuffer()
    const key = new URL(request.url).pathname.replace(/^\/calls-chat-media\//, '')
    uploads.set(key, bytes.byteLength)
    return new HttpResponse(null, { status: 200 })
  }),

  /* --------------------------- public --------------------------- */

  http.get(`${PUBLIC}/latest`, async () => {
    const scenario = await applyScenario()
    if (scenario) return scenario
    const pick = (app: App) => {
      const row = isEmptyScenario() ? null : latestOf(app)
      return row && row.status === 'ACTIVE' ? row : null
    }
    return HttpResponse.json({
      success: true,
      data: { personal: pick('PERSONAL'), business: pick('BUSINESS') },
    })
  }),

  http.get(`${PUBLIC}/:app/download`, ({ params }) => {
    const app = String(params['app']).toUpperCase() as App
    const row = APPS.includes(app) ? latestOf(app) : null
    if (!row || row.status !== 'ACTIVE') {
      return errorResponse(
        404,
        'NOT_FOUND',
        `Active Android APK release for ${app} not found`,
      )
    }
    row.downloadCount += 1
    return new HttpResponse(null, {
      status: 302,
      headers: { Location: `${MEDIA}/${row.storageKey}` },
    })
  }),

  http.get(`${PUBLIC}/download/:id`, ({ params }) => {
    const row = releases.find((candidate) => candidate.id === params['id'])
    if (!row || row.status !== 'ACTIVE') {
      return errorResponse(404, 'NOT_FOUND', 'Active APK release not found')
    }
    row.downloadCount += 1
    return new HttpResponse(null, {
      status: 302,
      headers: { Location: `${MEDIA}/${row.storageKey}` },
    })
  }),
]
