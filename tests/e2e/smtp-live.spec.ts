import { expect, test } from '@playwright/test'

import { smtpSettingsResponseSchema } from '@/types/smtp'

/**
 * Real-network smoke for Email (SMTP) settings (root plan.md M4).
 *
 * **Opt-in and read-only: GETs only.** It never saves settings and never
 * sends a test email (that would deliver a real message). It runs only with a
 * Super Admin token:
 *
 *   LIVE_API_TOKEN=… npx playwright test smtp-live --project=desktop-1440
 *
 * `LIVE_API_BASE_URL` defaults to staging.
 */

/* `tests/` compiles with the browser's types, so Node's `process` is reached untyped. */
const ENV =
  (globalThis as { process?: { env: Record<string, string | undefined> } }).process
    ?.env ?? {}
const TOKEN = ENV['LIVE_API_TOKEN']
const BASE = `${(ENV['LIVE_API_BASE_URL'] ?? 'https://test-api.callschat.com').replace(/\/$/, '')}/api/v1`
const SMTP = `${BASE}/admin/settings/smtp`

test.skip(!TOKEN, 'Set LIVE_API_TOKEN to run the real-network smoke.')
test.skip(
  ({ viewport }) => (viewport?.width ?? 0) !== 1440,
  'Runs once, at desktop-1440.',
)

test('the live settings parse, and never include a readable password', async ({
  request,
}) => {
  const response = await request.get(SMTP, {
    headers: { Authorization: `Bearer ${TOKEN ?? ''}` },
  })
  expect(response.status()).toBe(200)
  const parsed = smtpSettingsResponseSchema.safeParse(await response.json())
  expect(parsed.error?.issues ?? []).toEqual([])
  const settings = parsed.data!.data
  expect(['DATABASE', 'ENV_FALLBACK', 'UNCONFIGURED']).toContain(settings.source)
  if (settings.passMasked) expect(settings.passMasked).toMatch(/^•+.{0,4}$/)
  expect(JSON.stringify(parsed.data)).not.toMatch(/"pass"\s*:/)
})

test('no token is a 401', async ({ request }) => {
  const response = await request.get(SMTP)
  expect(response.status()).toBe(401)
})
