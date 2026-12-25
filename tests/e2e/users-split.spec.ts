import { expect, test, type Page, type Request } from '@playwright/test'
import axe from 'axe-core'

import { ACCOUNTS, expectNoSidewaysScroll, signIn } from './fixtures'

/**
 * Users split — Personal vs Business, and full contact numbers (plan.md
 * Part 2, U1–U5), against the demo mock at every width.
 *
 * The mock seeds 500 users: 440 personal and 60 business. Nothing here
 * touches staging.
 */

const tab = (page: Page, name: string) =>
  page.getByRole('tab', { name: new RegExp(`^${name}`) })

/** Every `GET /admin/users` list request (not the tab counts, which ask for 1). */
function listRequests(page: Page) {
  const seen: Request[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (
      request.method() === 'GET' &&
      url.pathname.endsWith('/admin/users') &&
      url.searchParams.get('limit') !== '1'
    )
      seen.push(request)
  })
  return seen
}

async function openUsers(page: Page, path = '/users', account?: string) {
  await signIn(page, account)
  await page.goto(path)
  await expect(page.getByRole('heading', { name: 'Users', level: 1 })).toBeVisible()
}

/* ------------------------------------------------------------------ *
 * U1 — tabs
 * ------------------------------------------------------------------ */

test('the page opens on All users, with a count on every tab', async ({ page }) => {
  await openUsers(page)
  await expect(tab(page, 'All users')).toHaveAttribute('aria-selected', 'true')
  await expect(tab(page, 'All users')).toContainText('500')
  await expect(tab(page, 'Personal users')).toContainText('440')
  await expect(tab(page, 'Business users')).toContainText('60')
  await expect(page.getByText(/Showing 1–25 of 500/)).toBeVisible()
  await expect(page).not.toHaveURL(/type=/)
  await expectNoSidewaysScroll(page)
})

test('each tab lists only its own accounts and keeps the tab in the URL', async ({
  page,
}) => {
  const requests = listRequests(page)
  await openUsers(page)

  await tab(page, 'Personal users').click()
  await expect(page).toHaveURL(/[?&]type=personal/)
  await expect(page.getByText(/Showing 1–25 of 440/)).toBeVisible()
  expect(new URL(requests.at(-1)!.url()).searchParams.get('accountType')).toBe(
    'PERSONAL',
  )

  await tab(page, 'Business users').click()
  await expect(page).toHaveURL(/[?&]type=business/)
  await expect(page.getByText(/Showing 1–25 of 60/)).toBeVisible()
  expect(new URL(requests.at(-1)!.url()).searchParams.get('accountType')).toBe(
    'BUSINESS',
  )

  /* A reload lands on the same tab. */
  await page.reload()
  await expect(tab(page, 'Business users')).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText(/Showing 1–25 of 60/)).toBeVisible()

  await tab(page, 'All users').click()
  await expect(page).not.toHaveURL(/type=/)
  await expect(page.getByText(/Showing 1–25 of 500/)).toBeVisible()
  expect(new URL(requests.at(-1)!.url()).searchParams.has('accountType')).toBe(false)
})

test('an old ?accountType= link opens the matching tab', async ({ page }) => {
  await openUsers(page, '/users?accountType=BUSINESS&status=ACTIVE')
  await expect(page).toHaveURL(/[?&]type=business/)
  await expect(page).not.toHaveURL(/accountType=/)
  await expect(page).toHaveURL(/status=ACTIVE/)
  await expect(tab(page, 'Business users')).toHaveAttribute('aria-selected', 'true')
})

test('switching tab keeps search and filters and goes back to page 1', async ({
  page,
}) => {
  await openUsers(page, '/users?status=ACTIVE&page=2')
  await tab(page, 'Personal users').click()
  await expect(page).toHaveURL(/status=ACTIVE/)
  await expect(page).not.toHaveURL(/page=/)
  await expect(page.getByText('Status:')).toBeVisible()

  /* "Clear all" clears filters, never the tab. */
  await page.getByRole('button', { name: /Clear all/ }).click()
  await expect(page).not.toHaveURL(/status=/)
  await expect(page).toHaveURL(/[?&]type=personal/)
  await expect(page.getByText(/Showing 1–25 of 440/)).toBeVisible()
})

test('Type shows on All users only; Business users adds company and handle', async ({
  page,
}, testInfo) => {
  const wide = (testInfo.project.use.viewport?.width ?? 0) >= 1024
  await openUsers(page)
  const header = (name: string) =>
    page.getByRole('table').getByRole('columnheader', { name, exact: true })

  if (wide) await expect(header('Type')).toBeVisible()

  await tab(page, 'Personal users').click()
  await expect(page.getByText(/of 440/)).toBeVisible()
  if (wide) {
    await expect(header('Type')).toHaveCount(0)
    await expect(header('Business')).toHaveCount(0)
  }

  await tab(page, 'Business users').click()
  await expect(page.getByText(/of 60/)).toBeVisible()
  if (wide) {
    await expect(header('Business')).toBeVisible()
    await expect(header('Type')).toHaveCount(0)
  }
  /* Every demo business has a handle; the cell shows it with an @. */
  await expect(
    page
      .getByRole('main')
      .getByText(/^@[a-z]+-[a-z]+-\d+$/)
      .first(),
  ).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test('a Moderator gets the same three tabs', async ({ page }) => {
  await openUsers(page, '/users', ACCOUNTS.moderator)
  await expect(tab(page, 'All users')).toBeVisible()
  await expect(tab(page, 'Personal users')).toBeVisible()
  await expect(tab(page, 'Business users')).toBeVisible()
})

/* ------------------------------------------------------------------ *
 * U2 — full phone numbers and business details
 * ------------------------------------------------------------------ */

type DemoUser = {
  id: string
  displayName: string
  phone: string | null
  phoneVerified?: boolean
  businessInfo?: {
    companyName?: string | null
    businessHandle?: string | null
    businessPhone?: string | null
    businessEmail?: string | null
  } | null
}

/** One demo user matching `query`, read through the mock like the page does. */
async function demoUser(page: Page, query: string): Promise<DemoUser> {
  const found = await page.evaluate(async (q) => {
    const response = await fetch(`/api/v1/admin/users?limit=100&${q}`)
    return ((await response.json()) as { data: unknown[] }).data
  }, query)
  const user = found[0] as DemoUser | undefined
  if (!user) throw new Error(`No demo user for ${query}`)
  return user
}

/** `+8801712345678` → `+880 1712-345678`, as the panel shows it. */
const readable = (e164: string) => `+880 ${e164.slice(4, 8)}-${e164.slice(8)}`

test('a phone number is shown in full, and calls and copies without opening the record', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await openUsers(page)
  const user = await demoUser(page, 'country=bangladesh')
  const phone = user.phone!

  /* Found by the local 01… form, as the doc promises. */
  await page.goto(`/users?search=${encodeURIComponent(`0${phone.slice(4)}`)}`)
  const call = page.getByRole('link', { name: `Call ${readable(phone)}` })
  await expect(call).toBeVisible()
  await expect(call).toHaveAttribute('href', `tel:${phone}`)

  await page.getByRole('button', { name: 'Copy phone number' }).first().click()
  await expect(page.getByRole('button', { name: 'Copied' }).first()).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(phone)
  /* Copying is its own action: the row did not open. */
  await expect(page).toHaveURL(/\/users\?/)
})

test('an unverified number says so', async ({ page }) => {
  await openUsers(page)
  const user = await demoUser(page, 'phoneVerified=false')
  await page.goto(`/users?search=${user.id}`)
  await expect(page.getByRole('main').getByText(user.displayName).first()).toBeVisible()
  await expect(page.getByRole('main').getByText('Unverified')).toBeVisible()
})

test('the Business users tab shows the business phone and email', async ({
  page,
}, testInfo) => {
  await openUsers(page)
  const withContact = await page.evaluate(async () => {
    const response = await fetch('/api/v1/admin/users?accountType=BUSINESS&limit=100')
    const rows = ((await response.json()) as { data: DemoUser[] }).data
    return rows.find(
      (row) => row.businessInfo?.businessPhone && row.businessInfo.businessEmail,
    )
  })
  expect(withContact).toBeTruthy()
  const business = withContact!
  await page.goto(`/users?type=business&search=${business.id}`)

  if ((testInfo.project.use.viewport?.width ?? 0) >= 1024) {
    await expect(
      page.getByRole('columnheader', { name: 'Business contact', exact: true }),
    ).toBeVisible()
  }
  const businessPhone = business.businessInfo!.businessPhone!
  await expect(
    page.getByRole('link', { name: `Call ${readable(businessPhone)}` }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Copy business phone' })).toBeVisible()
  await expect(page.getByText(business.businessInfo!.businessEmail!)).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test('the user page shows the full number, and a Business section for businesses only', async ({
  page,
}) => {
  await openUsers(page)
  const personal = await demoUser(page, 'accountType=PERSONAL&country=bangladesh')
  await page.goto(`/users/${personal.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(personal.displayName)
  /* Header and the Contact panel both show it. */
  await expect(
    page.getByRole('link', { name: `Call ${readable(personal.phone!)}` }),
  ).toHaveCount(2)
  await expect(
    page.getByRole('heading', { name: 'Business', exact: true }),
  ).toHaveCount(0)

  const business = await page.evaluate(async () => {
    const response = await fetch('/api/v1/admin/users?accountType=BUSINESS&limit=100')
    const rows = ((await response.json()) as { data: DemoUser[] }).data
    return rows.find(
      (row) => row.businessInfo?.businessPhone && row.businessInfo.businessEmail,
    )!
  })
  await page.goto(`/users/${business.id}`)
  const section = page.locator('section', {
    has: page.getByRole('heading', { name: 'Business', exact: true }),
  })
  await expect(section.first()).toContainText(business.businessInfo!.companyName!)
  await expect(section.first()).toContainText(
    `@${business.businessInfo!.businessHandle!}`,
  )
  await expect(
    section.first().getByRole('link', {
      name: `Call ${readable(business.businessInfo!.businessPhone!)}`,
    }),
  ).toBeVisible()
  const website = section.first().getByRole('link', { name: /^https:\/\// })
  await expect(website).toHaveAttribute('target', '_blank')
  await expect(website).toHaveAttribute('rel', /noopener/)
  await expectNoSidewaysScroll(page)
})

test('a Moderator sees full numbers too', async ({ page }) => {
  await openUsers(page, '/users', ACCOUNTS.moderator)
  await expect(page.getByRole('link', { name: /^Call \+/ }).first()).toBeVisible()
  /* No masked phone anywhere (emails keep their mask: E2 covers numbers). */
  await expect(page.getByRole('main').getByText(/^\+\d+•/)).toHaveCount(0)
})

/* ------------------------------------------------------------------ *
 * U3 — filters and search
 * ------------------------------------------------------------------ */

/** Below lg the controls live in a bottom sheet. */
async function openFilters(page: Page) {
  await expect(page.getByText(/Showing 1–/)).toBeVisible()
  const button = page.getByRole('button', { name: /^Filters/ })
  if (await button.isVisible()) {
    await button.click()
    await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible()
  }
}

async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}

const lastQuery = (requests: Request[]) => new URL(requests.at(-1)!.url()).searchParams

test('the registration range sends Dhaka days and shows one chip', async ({ page }) => {
  const requests = listRequests(page)
  await openUsers(page, '/users?registeredFrom=2026-12-01&registeredTo=2026-12-10')
  /* However many demo users fall in the range, the list settles. */
  await expect(page.getByText(/users found\./)).toBeAttached()

  /* 1 Dec 00:00 and 10 Dec 23:59:59.999 in Dhaka (+06:00), in UTC. */
  expect(lastQuery(requests).get('createdFrom')).toBe('2026-11-30T18:00:00.000Z')
  expect(lastQuery(requests).get('createdTo')).toBe('2026-12-10T17:59:59.999Z')
  await expect(page.getByText('Registered:')).toBeVisible()
  await expect(page.getByText(/01 Dec 2026 – 10 Dec 2026/).first()).toBeVisible()

  await page.getByRole('button', { name: 'Remove Registered filter' }).click()
  await expect(page).not.toHaveURL(/registered/)
  await expect(page.getByText(/of 500/)).toBeVisible()
  expect(lastQuery(requests).has('createdFrom')).toBe(false)
})

test('a malformed date in a link is never sent', async ({ page }) => {
  const requests = listRequests(page)
  await openUsers(page, '/users?registeredFrom=12%2F01%2F2026&registeredTo=2026-12-10')
  await expect(page.getByText(/users found\./)).toBeAttached()
  expect(lastQuery(requests).has('createdFrom')).toBe(false)
  expect(lastQuery(requests).get('createdTo')).toBe('2026-12-10T17:59:59.999Z')
})

test('phone verified, verified and "No restrictions" reach the server', async ({
  page,
}) => {
  const requests = listRequests(page)
  await openUsers(page)
  await openFilters(page)

  await choose(page, 'Phone', 'Not verified')
  await expect(page).toHaveURL(/phoneVerified=false/)
  await expect.poll(() => lastQuery(requests).get('phoneVerified')).toBe('false')

  await choose(page, 'Verified (KYC / KYB)', 'Verified')
  await expect(page).toHaveURL(/isVerified=true/)
  await expect.poll(() => lastQuery(requests).get('isVerified')).toBe('true')

  await choose(page, 'Restrictions', 'No restrictions')
  await expect(page).toHaveURL(/hasRestrictions=false/)
  await expect.poll(() => lastQuery(requests).get('hasRestrictions')).toBe('false')
})

test('"Verified" is named for what it means on each tab', async ({ page }) => {
  await openUsers(page, '/users?type=personal')
  await openFilters(page)
  await expect(page.getByLabel('KYC verified', { exact: true })).toBeVisible()

  await openUsers(page, '/users?type=business&isVerified=true')
  await expect(page.getByText('Business verified:')).toBeVisible()
})

test('country is typed, and matched whatever the case', async ({ page }) => {
  const requests = listRequests(page)
  await openUsers(page)
  await openFilters(page)
  const country = page.getByLabel('Country', { exact: true })
  await country.fill('bangladesh')
  await country.press('Enter')
  await expect(page).toHaveURL(/country=bangladesh/)
  await expect.poll(() => lastQuery(requests).get('country')).toBe('bangladesh')
  await expect(page.getByText(/of 500/)).toHaveCount(0)
})

test('a business is found by @handle: the @ is dropped before searching', async ({
  page,
}) => {
  const requests = listRequests(page)
  await openUsers(page, '/users?type=business')
  const handle = await page.evaluate(async () => {
    const response = await fetch('/api/v1/admin/users?accountType=BUSINESS&limit=1')
    const rows = (
      (await response.json()) as {
        data: { businessInfo: { businessHandle: string } }[]
      }
    ).data
    return rows[0]!.businessInfo.businessHandle
  })
  const search = page.getByRole('searchbox', { name: 'Search' })
  await search.fill(`@${handle}`)
  await search.press('Enter')
  await expect(page).toHaveURL(new RegExp(`search=${handle}`))
  await expect.poll(() => lastQuery(requests).get('search')).toBe(handle)
  await expect(page.getByText(/Showing 1–1 of 1/)).toBeVisible()
})

test('only filters the server still lacks are listed as unavailable', async ({
  page,
}) => {
  await openUsers(page)
  const note = page.getByText('Not available yet:').locator('..')
  await expect(note).toContainText('Restriction type')
  await expect(note).not.toContainText('Registration date range')
  await expect(note).not.toContainText('No restrictions')
})

test('a range picked in the calendar is the range in the link and the chip', async ({
  page,
}) => {
  await openUsers(page)
  await openFilters(page)
  await page.getByRole('button', { name: /^Registered:/ }).click()
  await page.getByRole('button', { name: 'Today', exact: true }).click()

  await expect(page).toHaveURL(/registeredFrom=\d{4}-\d{2}-\d{2}/)
  const url = new URL(page.url())
  const day = url.searchParams.get('registeredFrom')!
  expect(url.searchParams.get('registeredTo')).toBe(day)
  /* The chip names that same calendar day. */
  const [year, month, date] = day.split('-')
  const monthName = new Date(
    Date.UTC(Number(year), Number(month) - 1, 15),
  ).toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })
  await expect(
    page
      .getByText(`${date} ${monthName} ${year} – ${date} ${monthName} ${year}`)
      .first(),
  ).toBeAttached()
})

/* ------------------------------------------------------------------ *
 * U4 — export per tab, and the staff grant
 * ------------------------------------------------------------------ */

function exportRequests(page: Page) {
  const seen: Request[] = []
  page.on('request', (request) => {
    if (request.url().includes('/admin/users/export')) seen.push(request)
  })
  return seen
}

test('a CSV export downloads the open tab with its filters, after a plain warning', async ({
  page,
}) => {
  const requests = exportRequests(page)
  await openUsers(page, '/users?type=personal&phoneVerified=true')
  await expect(page.getByText(/Showing 1–/)).toBeVisible()

  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Export personal users' })
  await expect(dialog).toContainText('personal users matching the current filters')
  await expect(dialog).toContainText('full phone numbers and email addresses')
  await expect(dialog).toContainText('Personal users matching the 1 active filter')
  /* The API takes no reason, so none is asked for. */
  await expect(dialog.getByLabel(/Reason/)).toHaveCount(0)
  await expect(dialog.getByRole('radio', { name: /CSV/ })).toBeChecked()

  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Generate export' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(
    /^personal_users_export_\d{4}-\d{2}-\d{2}\.csv$/,
  )

  const query = new URL(requests.at(-1)!.url()).searchParams
  expect(query.get('format')).toBe('csv')
  expect(query.get('accountType')).toBe('PERSONAL')
  expect(query.get('phoneVerified')).toBe('true')
  expect(query.has('page')).toBe(false)
  await expect(
    page.getByText(/personal_users_export_.*\.csv downloaded — [\d,]+ rows\./),
  ).toBeVisible()
})

test('JSON is a choice, and its name is built in the panel in Dhaka time', async ({
  page,
}) => {
  const requests = exportRequests(page)
  await openUsers(page, '/users?type=business')
  await expect(page.getByText(/of 60/)).toBeVisible()

  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Export business users' })
  await dialog.getByRole('radio', { name: /JSON/ }).click()

  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Generate export' }).click()
  const file = await download
  const today = await page.evaluate(() =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date()),
  )
  /* JSON carries no Content-Disposition, on staging or here (O2). */
  expect(file.suggestedFilename()).toBe(`business_users_export_${today}.json`)
  expect(new URL(requests.at(-1)!.url()).searchParams.get('format')).toBe('json')
  await expect(page.getByText(/downloaded — 60 rows\./)).toBeVisible()
})

test('only a Super Admin sees Export', async ({ page }) => {
  await openUsers(page, '/users', ACCOUNTS.admin)
  await expect(page.getByText(/Showing 1–/)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Export/ })).toHaveCount(0)

  await openUsers(page, '/users', ACCOUNTS.moderator)
  await expect(page.getByText(/Showing 1–/)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Export/ })).toHaveCount(0)
})

test('a Super Admin can grant "Export user contacts" to staff', async ({ page }) => {
  const patches: Request[] = []
  page.on('request', (request) => {
    if (request.method() === 'PATCH' && request.url().includes('/permissions'))
      patches.push(request)
  })
  await signIn(page)
  await page.goto('/staff')
  await page.getByText('Sarah Connor', { exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Sarah Connor', level: 1 }),
  ).toBeVisible()

  const grant = page.getByLabel('Export user contacts')
  await expect(grant).not.toBeChecked()
  await grant.check()
  await page.getByRole('button', { name: 'Save permissions' }).click()
  await expect(page.getByText(/Saved\./)).toBeVisible()
  const body = patches.at(-1)!.postDataJSON() as { permissions: string[] }
  expect(body.permissions).toContain('USER_EXPORT')

  await page.reload()
  await expect(page.getByLabel('Export user contacts')).toBeChecked()
  await expectNoSidewaysScroll(page)
})

/* ------------------------------------------------------------------ *
 * U5 — accessibility (contrast lives in `contrast.spec.ts`)
 * ------------------------------------------------------------------ */

/** axe violations inside the LAST element matching `root`. */
async function axeViolations(page: Page, root = 'main'): Promise<string[]> {
  await page.addScriptTag({ content: axe.source })
  return page.evaluate(async (selector) => {
    const run = (
      window as unknown as {
        axe: {
          run: (
            context: Element,
            options: unknown,
          ) => Promise<{ violations: Array<{ id: string; nodes: unknown[] }> }>
        }
      }
    ).axe.run
    const matches = document.querySelectorAll(selector)
    const result = await run(matches[matches.length - 1] ?? document.body, {
      rules: { 'color-contrast': { enabled: false } },
      resultTypes: ['violations'],
    })
    return result.violations.map((v) => `${v.id} (${v.nodes.length})`)
  }, root)
}

test('axe finds nothing on each tab, filters applied', async ({ page }) => {
  await openUsers(page, '/users?phoneVerified=false&registeredFrom=2026-01-01')
  await expect(page.getByText(/Showing 1–/)).toBeVisible()
  expect(await axeViolations(page)).toEqual([])

  await openUsers(page, '/users?type=business&isVerified=false')
  await expect(page.getByText(/Showing 1–/)).toBeVisible()
  expect(await axeViolations(page)).toEqual([])
})

test('axe finds nothing in the filter sheet or the export dialog', async ({ page }) => {
  await openUsers(page, '/users?type=personal')
  await openFilters(page)
  if (await page.getByRole('dialog', { name: 'Filters' }).isVisible()) {
    await expect(page.getByRole('dialog', { name: 'Filters' })).toHaveCSS(
      'opacity',
      '1',
    )
    expect(await axeViolations(page, '[role="dialog"]')).toEqual([])
    await page.keyboard.press('Escape')
  }

  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Export personal users' })
  await expect(dialog).toHaveCSS('opacity', '1')
  expect(await axeViolations(page, '[role="dialog"]')).toEqual([])
})

test('axe finds nothing on a business record', async ({ page }) => {
  await openUsers(page, '/users?type=business')
  const user = await demoUser(page, 'accountType=BUSINESS')
  await page.goto(`/users/${user.id}`)
  await expect(
    page.getByRole('heading', { name: 'Business', exact: true }),
  ).toBeVisible()
  expect(await axeViolations(page)).toEqual([])
})
