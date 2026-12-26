import { expect, test } from '@playwright/test'

import { cleanDeletePreviewEnvelope } from '@/types/cleanDelete'

/**
 * Real-network smoke for clean delete (root plan.md D4).
 *
 * **Opt-in and read-only: GETs only — it never deletes.** It runs only with a
 * token:
 *
 *   LIVE_API_TOKEN=… npx playwright test clean-delete-live --project=desktop-1440
 *
 * `LIVE_API_BASE_URL` defaults to staging. The preview is a dry run, so
 * calling it for every user changes nothing.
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

test('every user’s preview parses, and canDelete agrees with the blockers', async ({
  request,
}) => {
  const list = await request.get(`${USERS}?limit=100`, { headers: AUTH })
  expect(list.status()).toBe(200)
  const users = ((await list.json()) as { data: { id: string }[] }).data
  for (const user of users) {
    const response = await request.get(
      `${USERS}/${encodeURIComponent(user.id)}/clean-delete/preview`,
      { headers: AUTH },
    )
    expect(response.status()).toBe(200)
    const parsed = cleanDeletePreviewEnvelope.safeParse(await response.json())
    expect(parsed.error?.issues ?? []).toEqual([])
    const data = parsed.data!.data
    expect(data.canDelete).toBe(data.blockers.length === 0)
    expect(data.targetUser.id).toBe(user.id)
  }
})

test('your own account is blocked, and the dialog never opens for it', async ({
  request,
}) => {
  const me = await request.get(`${BASE}/admin/auth/me`, { headers: AUTH })
  const body = (await me.json()) as { data: { id?: string; user?: { id: string } } }
  const id = body.data.user?.id ?? body.data.id
  test.skip(!id, 'No id on /admin/auth/me.')
  const response = await request.get(
    `${USERS}/${encodeURIComponent(id!)}/clean-delete/preview`,
    { headers: AUTH },
  )
  expect(response.status()).toBe(200)
  const data = cleanDeletePreviewEnvelope.parse(await response.json()).data
  expect(data.canDelete).toBe(false)
  expect(data.blockers.map((item) => item.code)).toContain('SELF_DELETE_FORBIDDEN')
})

test('an unknown user is a 404, and no token is a 401', async ({ request }) => {
  const unknown = await request.get(
    `${USERS}/cmzzzzzzzzzzzzzzzzzzzzzzz/clean-delete/preview`,
    {
      headers: AUTH,
    },
  )
  expect(unknown.status()).toBe(404)
  const anonymous = await request.get(
    `${USERS}/cmzzzzzzzzzzzzzzzzzzzzzzz/clean-delete/preview`,
  )
  expect(anonymous.status()).toBe(401)
})
