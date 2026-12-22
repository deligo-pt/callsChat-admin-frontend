import { expect, test, type APIRequestContext } from '@playwright/test'

import { envelopeSchema, paginatedSchema } from '@/types/common'
import { userDetailSchema, userSummarySchema } from '@/types/identity'

/**
 * Real-network smoke for the Users split (plan.md Part 2, U5).
 *
 * **Opt-in and read-only: GETs only.** It runs only with a token:
 *
 *   LIVE_API_TOKEN=… npx playwright test users-split-live --project=desktop-1440
 *
 * `LIVE_API_BASE_URL` defaults to staging.
 *
 * ⚠️ **No export here, on purpose.** Every `GET /admin/users/export` writes a
 * `user.pii_export` audit entry, so a smoke test would fill the audit log with
 * fake marketing pulls.
 *
 * Phone numbers are real people's: assertions compare them as booleans so a
 * failure never prints one.
 */

/* `tests/` compiles with the browser's types, so Node's `process` is reached untyped. */
const ENV =
  (globalThis as { process?: { env: Record<string, string | undefined> } }).process
    ?.env ?? {}
const TOKEN = ENV['LIVE_API_TOKEN']
const BASE = `${(ENV['LIVE_API_BASE_URL'] ?? 'https://test-api.callschat.com').replace(/\/$/, '')}/api/v1`
const USERS = `${BASE}/admin/users`

test.skip(!TOKEN, 'Set LIVE_API_TOKEN to run the real-network smoke.')
test.skip(
  ({ viewport }) => (viewport?.width ?? 0) !== 1440,
  'Runs once, at desktop-1440.',
)

const AUTH = { Authorization: `Bearer ${TOKEN ?? ''}` }
const listSchema = paginatedSchema(userSummarySchema)

async function list(request: APIRequestContext, query: string) {
  const response = await request.get(`${USERS}?${query}`, { headers: AUTH })
  expect(response.status()).toBe(200)
  const parsed = listSchema.safeParse(await response.json())
  expect(parsed.error?.issues ?? []).toEqual([])
  return parsed.data!
}

test('each tab parses and holds only its own type', async ({ request }) => {
  const personal = await list(request, 'accountType=PERSONAL&limit=100')
  expect(personal.data.every((user) => user.accountType === 'PERSONAL')).toBe(true)
  expect(personal.data.every((user) => !user.businessInfo)).toBe(true)

  const business = await list(request, 'accountType=BUSINESS&limit=100')
  expect(business.data.every((user) => user.accountType === 'BUSINESS')).toBe(true)
})

test('All users is Personal plus Business', async ({ request }) => {
  const [all, personal, business] = await Promise.all([
    list(request, 'accountType=ALL&limit=1'),
    list(request, 'accountType=PERSONAL&limit=1'),
    list(request, 'accountType=BUSINESS&limit=1'),
  ])
  expect(all.pagination.total).toBe(
    personal.pagination.total + business.pagination.total,
  )
})

test('a record parses, Personal and Business alike', async ({ request }) => {
  for (const type of ['PERSONAL', 'BUSINESS']) {
    const first = (await list(request, `accountType=${type}&limit=1`)).data[0]
    test.skip(!first, `No ${type} account on this server.`)
    const response = await request.get(`${USERS}/${encodeURIComponent(first!.id)}`, {
      headers: AUTH,
    })
    expect(response.status()).toBe(200)
    const parsed = envelopeSchema(userDetailSchema).safeParse(await response.json())
    expect(parsed.error?.issues ?? []).toEqual([])
  }
})

test('a Bangladeshi number is found by its full and its local form', async ({
  request,
}) => {
  const rows = (await list(request, 'limit=100')).data
  const user = rows.find((row) => /^\+8801\d{9}$/.test(row.phone ?? ''))
  test.skip(!user, 'No account with a Bangladeshi mobile on this server.')
  const phone = user!.phone!

  for (const search of [phone, `0${phone.slice(4)}`]) {
    const found = await list(request, `search=${encodeURIComponent(search)}&limit=100`)
    expect(found.data.some((row) => row.id === user!.id)).toBe(true)
  }
})

test('a date range is accepted as Dhaka-day timestamps', async ({ request }) => {
  /* The exact pair the panel sends for 1–10 Dec 2026 (E6). */
  await list(
    request,
    'createdFrom=2026-11-30T18:00:00.000Z&createdTo=2026-12-10T17:59:59.999Z&limit=1',
  )
})
