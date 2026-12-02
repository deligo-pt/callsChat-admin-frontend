import { expect, test } from '@playwright/test'

import { adminSettingsResponseSchema, publicConfigSchema } from '@/types/settings'

/**
 * Real-network smoke for the Host Approval Toggle (plan.md HA3).
 *
 * **Opt-in and read-only: two GETs.** It runs only with a token:
 *
 *   LIVE_API_TOKEN=… npx playwright test host-approval-live --project=desktop-1440
 *
 * `LIVE_API_BASE_URL` defaults to staging. Nothing here PATCHes: the switch
 * changes who can go live for every user at once, and each save writes a
 * permanent audit entry.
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

test('the admin record carries both fields, and the public config agrees with it', async ({
  request,
}) => {
  const admin = await request.get(`${BASE}/admin/settings`, {
    headers: { Authorization: `Bearer ${TOKEN ?? ''}` },
  })
  expect(admin.status()).toBe(200)
  const parsedAdmin = adminSettingsResponseSchema.safeParse(await admin.json())
  expect(parsedAdmin.error?.issues ?? []).toEqual([])
  const settings = parsedAdmin.data?.data.settings
  expect(typeof settings?.requireHostApproval).toBe('boolean')
  expect(Number.isInteger(settings?.minLiveDurationMinutes)).toBe(true)

  /* No token: the apps read this before anyone signs in. */
  const config = await request.get(`${BASE}/system/config`)
  expect(config.status()).toBe(200)
  const parsedConfig = publicConfigSchema.safeParse(await config.json())
  expect(parsedConfig.error?.issues ?? []).toEqual([])
  expect(parsedConfig.data?.data.liveStream).toEqual({
    minLiveDurationMinutes: settings?.minLiveDurationMinutes,
    requireHostApproval: settings?.requireHostApproval,
  })
})
