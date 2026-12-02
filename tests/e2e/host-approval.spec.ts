import { expect, test, type Page, type Request } from '@playwright/test'
import axe from 'axe-core'

import { ACCOUNTS, expectNoSidewaysScroll, signIn } from './fixtures'

/**
 * Host Approval Toggle (plan.md HA1–HA3), against the demo mock at every
 * width.
 *
 * The mock starts with approval **ON** and a 2-minute minimum (the guide's
 * defaults). The populated host seed adds Mina Open, an auto-provisioned
 * ACTIVE host copied from staging. `__mockLiveStream.set()` flips the flag
 * without the UI, and `.rejectNext()` fails the next save once.
 *
 * Nothing here touches staging; `host-approval-live.spec.ts` is the opt-in,
 * read-only smoke.
 */

const SETTINGS = '/settings/host-approval'
const APPLICATIONS = '/host-applications'

function approvalSwitch(page: Page) {
  return page.getByRole('switch', { name: 'Require host application & approval' })
}

/** The mock's switches exist once the app has rendered. */
async function openSettings(page: Page, account: string = ACCOUNTS.superAdmin) {
  await signIn(page, account)
  await page.goto(SETTINGS)
  await expect(approvalSwitch(page)).toBeVisible()
}

async function seedHosts(page: Page) {
  await page.evaluate(() => globalThis.__mockHosts?.seed())
  await page.reload()
  await expect(approvalSwitch(page)).toBeVisible()
}

async function setApproval(page: Page, value: boolean) {
  await page.evaluate((next) => {
    globalThis.__mockLiveStream?.set({ requireHostApproval: next })
  }, value)
}

function capture(page: Page) {
  const seen: Request[] = []
  page.on('request', (request) => {
    if (
      request.method() === 'PATCH' &&
      request.url().endsWith('/admin/settings/live-stream')
    ) {
      seen.push(request)
    }
  })
  return seen
}

/* ------------------------------------------------------------------ *
 * HA1 — Settings → Host approval
 * ------------------------------------------------------------------ */

test('the section sits in the Settings menu and shows the current values', async ({
  page,
}) => {
  await openSettings(page)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Host approval' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Who can go live' })).toBeVisible()
  await expect(approvalSwitch(page)).toBeChecked()
  await expect(page.getByTestId('host-approval-state')).toContainText(
    'must submit a host application',
  )
  await expect(page.getByLabel('Minutes')).toHaveValue('2')
  await expectNoSidewaysScroll(page)
})

test('turning approval off asks first, then saves only that field', async ({
  page,
}) => {
  const patches = capture(page)
  await openSettings(page)

  await approvalSwitch(page).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Turn on Open Live Mode?')).toBeVisible()
  await expect(
    dialog.getByText(/Suspended and banned hosts stay blocked/),
  ).toBeVisible()
  /* No reason field: the API takes none. */
  await expect(dialog.getByRole('textbox')).toHaveCount(0)
  await expectNoSidewaysScroll(page)
  await dialog.getByRole('button', { name: 'Turn off approval' }).click()

  await expect(
    page.getByText('Open Live Mode is on. Anyone can go live now.'),
  ).toBeVisible()
  await expect(approvalSwitch(page)).not.toBeChecked()
  await expect(page.getByTestId('host-approval-state')).toContainText(
    'Open Live Mode is on',
  )
  await expect(approvalSwitch(page)).toBeFocused()
  expect(patches.map((request) => request.postDataJSON())).toEqual([
    { requireHostApproval: false },
  ])
})

test('Cancel changes nothing and sends nothing', async ({ page }) => {
  const patches = capture(page)
  await openSettings(page)
  await approvalSwitch(page).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(approvalSwitch(page)).toBeChecked()
  expect(patches).toHaveLength(0)
})

test('turning approval back on names how many auto-provisioned hosts it stops', async ({
  page,
}) => {
  await openSettings(page)
  await seedHosts(page)
  await setApproval(page, false)
  await page.reload()
  await expect(approvalSwitch(page)).not.toBeChecked()

  await approvalSwitch(page).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Require host approval again?')).toBeVisible()
  await expect(dialog.getByTestId('auto-host-count')).toHaveText(
    'Affected now: 1 active host that started without an application.',
  )
  await dialog.getByRole('button', { name: 'Require approval' }).click()
  await expect(approvalSwitch(page)).toBeChecked()
})

test('a failed save leaves the switch where the server has it, and says why', async ({
  page,
}) => {
  await openSettings(page)
  await page.evaluate(() =>
    globalThis.__mockLiveStream?.rejectNext('INTERNAL_ERROR', 'Database unavailable.'),
  )
  await approvalSwitch(page).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Turn off approval' })
    .click()
  await expect(
    page.getByRole('alert').filter({ hasText: 'Database unavailable.' }),
  ).toBeVisible()
  await expect(approvalSwitch(page)).toBeChecked()
})

test('the minimum duration refuses what the server refuses, and saves the rest', async ({
  page,
}) => {
  const patches = capture(page)
  await openSettings(page)
  const minutes = page.getByLabel('Minutes')
  const save = page.getByRole('button', { name: 'Save changes' })

  for (const [value, message] of [
    ['0', 'Must be at least 1 minute.'],
    ['2.5', 'Enter a whole number of minutes.'],
    ['1441', 'Can’t be more than 1440 minutes (24 hours).'],
  ] as const) {
    await minutes.fill(value)
    await save.click()
    await expect(page.getByText(message)).toBeVisible()
  }
  expect(patches).toHaveLength(0)

  /* The server's wording lands on the field, without the `body/…` prefix. */
  await page.evaluate(() =>
    globalThis.__mockLiveStream?.rejectNext(
      'FST_ERR_VALIDATION',
      'body/minLiveDurationMinutes Minimum live duration must be at least 1 minute',
    ),
  )
  await minutes.fill('5')
  await save.click()
  await expect(
    page.getByText('Minimum live duration must be at least 1 minute'),
  ).toBeVisible()

  await save.click()
  await expect(
    page.getByText('Saved. It applies to live sessions from now on.'),
  ).toBeVisible()
  await expect(minutes).toHaveValue('5')
  expect(patches.at(-1)?.postDataJSON()).toEqual({ minLiveDurationMinutes: 5 })
})

test('an ADMIN can read the section but not change it; a MODERATOR cannot open it', async ({
  page,
  browser,
}) => {
  await openSettings(page, ACCOUNTS.admin)
  await expect(approvalSwitch(page)).toBeDisabled()
  await expect(page.getByLabel('Minutes')).toBeDisabled()

  const moderator = await browser.newPage()
  await signIn(moderator, ACCOUNTS.moderator)
  await moderator.goto(SETTINGS)
  await expect(
    moderator.getByRole('switch', { name: 'Require host application & approval' }),
  ).toHaveCount(0)
  await moderator.close()
})

/* ------------------------------------------------------------------ *
 * HA2 — host screens
 * ------------------------------------------------------------------ */

test('Host applications warns only while Open Live Mode is on, and links to the setting', async ({
  page,
}) => {
  await openSettings(page)
  await page.goto(APPLICATIONS)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Host applications' }),
  ).toBeVisible()
  await expect(page.getByTestId('open-live-mode-banner')).toHaveCount(0)

  await setApproval(page, false)
  await page.reload()
  const banner = page.getByTestId('open-live-mode-banner')
  await expect(banner).toContainText('Open Live Mode is on')
  await expect(banner).toContainText('new applications are refused')
  await expectNoSidewaysScroll(page)

  await banner.getByRole('link', { name: 'Host approval settings' }).click()
  await expect(page).toHaveURL(/\/settings\/host-approval$/)
})

test('the Live hosts roster marks hosts who never applied', async ({ page }) => {
  await openSettings(page)
  await seedHosts(page)
  await page.goto('/hosts')
  const badges = page.getByTestId('auto-provisioned-badge')
  await expect(badges).toHaveCount(1)
  await expect(badges.first()).toContainText('Auto-provisioned')
  await expect(badges.first()).toHaveAttribute('title', /must apply to go live again/)
  await expectNoSidewaysScroll(page)
})

/* ------------------------------------------------------------------ *
 * Accessibility
 * ------------------------------------------------------------------ */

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
    const result = await run(document.querySelector(selector) ?? document.body, {
      rules: { 'color-contrast': { enabled: false } },
      resultTypes: ['violations'],
    })
    return result.violations.map((v) => `${v.id} (${v.nodes.length})`)
  }, root)
}

test('axe finds nothing on the section, both dialogs, the banner or the roster', async ({
  page,
}) => {
  await openSettings(page)
  await seedHosts(page)
  expect(await axeViolations(page)).toEqual([])

  await approvalSwitch(page).click()
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1')
  expect(await axeViolations(page, '[role="dialog"]')).toEqual([])
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Turn off approval' })
    .click()
  await expect(approvalSwitch(page)).not.toBeChecked()

  await approvalSwitch(page).click()
  await expect(page.getByTestId('auto-host-count')).toContainText('1 active host')
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1')
  expect(await axeViolations(page, '[role="dialog"]')).toEqual([])
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()

  await page.goto(APPLICATIONS)
  await expect(page.getByTestId('open-live-mode-banner')).toBeVisible()
  expect(await axeViolations(page)).toEqual([])

  await page.goto('/hosts')
  await expect(page.getByTestId('auto-provisioned-badge')).toHaveCount(1)
  expect(await axeViolations(page)).toEqual([])
})
