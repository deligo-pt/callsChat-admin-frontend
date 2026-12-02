import { expect, test } from '@playwright/test'

import {
  appReleaseListSchema,
  appReleaseStatsEnvelopeSchema,
} from '@/types/appReleases'

/**
 * Real-network smoke for App Releases (plan.md AR4).
 *
 * **Opt-in and read-only: two GETs.** It runs only with a token:
 *
 *   LIVE_API_TOKEN=… npx playwright test app-releases-live --project=desktop-1440
 *
 * `LIVE_API_BASE_URL` defaults to staging. Nothing here presigns, uploads,
 * edits or promotes — a release can never be deleted — and no download link
 * is opened, because each one counts in the public stats (plan.md O6).
 */

/* `tests/` compiles with the browser's types, so Node's `process` is reached untyped. */
const ENV =
  (globalThis as { process?: { env: Record<string, string | undefined> } }).process
    ?.env ?? {}
const TOKEN = ENV['LIVE_API_TOKEN']
const BASE = `${(ENV['LIVE_API_BASE_URL'] ?? 'https://test-api.callschat.com').replace(/\/$/, '')}/api/v1`

test.skip(!TOKEN, 'Set LIVE_API_TOKEN to run the real-network smoke.')
test.skip(
  ({ viewport }) => (viewport?.width ?? 0) !== 1440,
  'Runs once, at desktop-1440.',
)

const AUTH = { Authorization: `Bearer ${TOKEN ?? ''}` }

test('the stats parse with the panel’s schema', async ({ request }) => {
  const response = await request.get(`${BASE}/admin/app-releases/stats`, {
    headers: AUTH,
  })
  expect(response.status()).toBe(200)
  const parsed = appReleaseStatsEnvelopeSchema.safeParse(await response.json())
  expect(parsed.error?.issues ?? []).toEqual([])
  const stats = parsed.data?.data
  expect(stats?.totalVersions).toBe(
    (stats?.personal.totalVersions ?? 0) + (stats?.business.totalVersions ?? 0),
  )
})

test('the version history parses with the panel’s schema', async ({ request }) => {
  const response = await request.get(`${BASE}/admin/app-releases?page=1&limit=100`, {
    headers: AUTH,
  })
  expect(response.status()).toBe(200)
  const parsed = appReleaseListSchema.safeParse(await response.json())
  expect(parsed.error?.issues ?? []).toEqual([])
  const rows = parsed.data?.data ?? []
  /* At most one live build per app and platform. */
  for (const app of ['PERSONAL', 'BUSINESS'] as const) {
    expect(
      rows.filter((row) => row.appType === app && row.isLatest).length,
    ).toBeLessThanOrEqual(1)
  }
})
