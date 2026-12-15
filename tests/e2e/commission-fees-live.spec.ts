import { expect, test } from '@playwright/test'

import {
  BPS_TOTAL,
  ECONOMY_PAGE_MAX,
  economyConfigSchema,
  economyHistorySchema,
  economyOverridePageSchema,
  feeRulesSchema,
  publicEconomyConfigSchema,
  revenueReportSchema,
} from '@/types/commission'

/**
 * Real-network smoke for Commission & fees (plan.md PF6).
 *
 * **Opt-in and read-only: GETs only.** It runs only with a token:
 *
 *   LIVE_API_TOKEN=… npx playwright test commission-fees-live --project=desktop-1440
 *
 * `LIVE_API_BASE_URL` defaults to staging. Nothing here publishes a version
 * (permanent), saves a fee rule, or adds or removes an override: each of
 * those changes live money.
 */

/* `tests/` compiles with the browser's types, so Node's `process` is reached untyped. */
const ENV =
  (globalThis as { process?: { env: Record<string, string | undefined> } }).process
    ?.env ?? {}
const TOKEN = ENV['LIVE_API_TOKEN']
const BASE = `${(ENV['LIVE_API_BASE_URL'] ?? 'https://test-api.callschat.com').replace(/\/$/, '')}/api/v1`
const ECONOMY = `${BASE}/admin/economy`

test.skip(!TOKEN, 'Set LIVE_API_TOKEN to run the real-network smoke.')
test.skip(
  ({ viewport }) => (viewport?.width ?? 0) !== 1440,
  'Runs once, at desktop-1440.',
)

const AUTH = { Authorization: `Bearer ${TOKEN ?? ''}` }

test('the current rates parse, and the split adds up to 100%', async ({ request }) => {
  const response = await request.get(`${ECONOMY}/rates`, { headers: AUTH })
  expect(response.status()).toBe(200)
  const parsed = economyConfigSchema.safeParse(await response.json())
  expect(parsed.error?.issues ?? []).toEqual([])
  const config = parsed.data
  expect((config?.giftHostBps ?? 0) + (config?.giftPlatformBps ?? 0)).toBe(BPS_TOTAL)
  expect(config?.minWithdrawDiamond ?? 0).toBeLessThanOrEqual(
    config?.maxWithdrawDiamond ?? 0,
  )
})

test('the history parses and holds the current version', async ({ request }) => {
  const current = await (
    await request.get(`${ECONOMY}/rates`, { headers: AUTH })
  ).json()
  const response = await request.get(
    `${ECONOMY}/rates/history?page=1&limit=${ECONOMY_PAGE_MAX}`,
    { headers: AUTH },
  )
  expect(response.status()).toBe(200)
  const parsed = economyHistorySchema.safeParse(await response.json())
  expect(parsed.error?.issues ?? []).toEqual([])
  expect(parsed.data?.items.map((item) => item.version)).toContain(
    (current as { version: number }).version,
  )
})

test('the fee rules parse', async ({ request }) => {
  const response = await request.get(`${ECONOMY}/fee-rules`, { headers: AUTH })
  expect(response.status()).toBe(200)
  const parsed = feeRulesSchema.safeParse(await response.json())
  expect(parsed.error?.issues ?? []).toEqual([])
})

test('the overrides page parses', async ({ request }) => {
  const response = await request.get(
    `${ECONOMY}/overrides?page=1&limit=${ECONOMY_PAGE_MAX}`,
    { headers: AUTH },
  )
  expect(response.status()).toBe(200)
  const parsed = economyOverridePageSchema.safeParse(await response.json())
  expect(parsed.error?.issues ?? []).toEqual([])
})

test('the revenue report parses, all time and for a Dhaka-day range', async ({
  request,
}) => {
  const allTime = await request.get(`${ECONOMY}/reports/revenue`, { headers: AUTH })
  expect(allTime.status()).toBe(200)
  expect(
    revenueReportSchema.safeParse(await allTime.json()).error?.issues ?? [],
  ).toEqual([])

  /* The panel's exact shape: Dhaka midnight to Dhaka 23:59:59.999, in UTC. */
  const startDate = new Date('2026-12-01T00:00:00.000+06:00').toISOString()
  const endDate = new Date('2026-12-07T23:59:59.999+06:00').toISOString()
  const ranged = await request.get(
    `${ECONOMY}/reports/revenue?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`,
    { headers: AUTH },
  )
  expect(ranged.status()).toBe(200)
  expect(
    revenueReportSchema.safeParse(await ranged.json()).error?.issues ?? [],
  ).toEqual([])
})

test('the public config parses and hides the platform share', async ({ request }) => {
  const response = await request.get(`${BASE}/economy/public-config`, {
    headers: AUTH,
  })
  expect(response.status()).toBe(200)
  const body = (await response.json()) as Record<string, unknown>
  const parsed = publicEconomyConfigSchema.safeParse(body)
  expect(parsed.error?.issues ?? []).toEqual([])
  expect(body).not.toHaveProperty('giftPlatformBps')
})
