import { expect, test, type Page, type Request } from '@playwright/test'
import axe from 'axe-core'

import { ACCOUNTS, expectNoSidewaysScroll, signIn } from './fixtures'

/**
 * Commission & fees (plan.md PF1–PF6), against the demo mock at every width.
 *
 * The mock starts as staging was on 2026-12-07: version 2, 75/25, 100 BDT per
 * 100 💎, withdrawals 500–50,000 (100,000 a day), default fee 1%. Its state
 * lives in memory, so a full page load starts from that seed again.
 * `__mockEconomy.rejectNext()` fails the next write once.
 *
 * Nothing here touches staging.
 */

const PAGE = '/commission-fees'

async function openPage(page: Page, account: string = ACCOUNTS.superAdmin) {
  await signIn(page, account)
  await page.goto(PAGE)
  await expect(page.getByTestId('current-rates')).toBeVisible()
}

function capture(page: Page, method: string, suffix: string) {
  const seen: Request[] = []
  page.on('request', (request) => {
    if (request.method() === method && request.url().endsWith(suffix))
      seen.push(request)
  })
  return seen
}

/* ------------------------------------------------------------------ *
 * PF1 — page shell + Global rates
 * ------------------------------------------------------------------ */

test('the page sits under Diamonds and shows the current version', async ({ page }) => {
  await openPage(page)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Commission & fees' }),
  ).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Global rates' })).toHaveAttribute(
    'data-state',
    'active',
  )
  const rates = page.getByTestId('current-rates')
  await expect(rates.getByRole('heading', { name: 'Version 2' })).toBeVisible()
  await expect(rates).toContainText('Current')
  await expect(rates).toContainText('by Super Administrator')
  await expect(rates).toContainText('Q4 2026 Rate Adjustment')
  await expect(rates).toContainText('Host 75%')
  await expect(rates).toContainText('Platform 25%')
  await expect(rates).toContainText("Platform's share")
  await expect(rates).toContainText('100.00 BDT per 100 💎')
  await expect(rates).toContainText('500 💎')
  await expect(rates).toContainText('50,000 💎')
  await expect(rates).toContainText('100,000 💎')
  await expect(rates).toContainText('1%')
  await expectNoSidewaysScroll(page)
})

test('the menu links to the page', async ({ page, isMobile }) => {
  test.skip(
    Boolean(isMobile),
    'the rail is a drawer on phones; covered at wider widths',
  )
  await signIn(page)
  const link = page.getByRole('link', { name: 'Commission & fees' })
  test.skip(!(await link.isVisible()), 'navigation collapsed at this width')
  await link.click()
  await expect(page).toHaveURL(/\/commission-fees$/)
})

test('publishing asks for a reason, sends exact integers and shows the new version', async ({
  page,
}) => {
  const posts = capture(page, 'POST', '/admin/economy/rates')
  await openPage(page)
  await page.getByRole('button', { name: 'Publish new version' }).click()
  const drawer = page.getByRole('dialog', { name: 'New rates (version 3)' })
  await expect(
    drawer.getByRole('heading', { name: 'New rates (version 3)' }),
  ).toBeVisible()

  await drawer.getByLabel('Host share').fill('65')
  await expect(drawer).toContainText('Platform share: 35%')
  await drawer.getByLabel('Flat fee').fill('10')
  await drawer.getByLabel('Percentage fee').fill('2')
  await drawer.getByRole('button', { name: 'Review and publish' }).click()

  const confirm = page.getByRole('dialog', { name: 'Publish version 3' })
  const changes = confirm.getByTestId('publish-changes')
  await expect(changes).toContainText('Host share')
  await expect(changes).toContainText('75%')
  await expect(changes).toContainText('65%')
  await expect(changes).toContainText('10.00 BDT')
  await expect(changes).not.toContainText('Minimum withdrawal')

  const publish = confirm.getByRole('button', { name: 'Publish version 3' })
  await confirm.getByLabel('Reason').fill('Q1 rates')
  /* Too short: the click shows the rule and sends nothing. */
  await publish.click()
  await expect(confirm).toContainText('at least 10 characters')
  expect(posts).toHaveLength(0)
  await confirm.getByLabel('Reason').fill('Q1 2027 platform commission to 35%')
  await publish.click()

  await expect(page.getByText('Version 3 is published')).toBeVisible()
  await expect(
    page.getByTestId('current-rates').getByRole('heading', { name: 'Version 3' }),
  ).toBeVisible()
  await expect(page.getByTestId('current-rates')).toContainText('Platform 35%')
  await expect(page.getByTestId('current-rates')).toContainText('10.00 BDT + 2%')

  expect(posts).toHaveLength(1)
  expect(posts[0]?.postDataJSON()).toEqual({
    payoutRateMinorPer100: 10_000,
    giftHostBps: 6500,
    giftPlatformBps: 3500,
    agencyCommissionSource: 'PLATFORM',
    minWithdrawDiamond: 500,
    maxWithdrawDiamond: 50_000,
    dailyWithdrawLimitDiamond: 100_000,
    withdrawFeeFlatMinor: 1000,
    withdrawFeeBps: 200,
    changeReason: 'Q1 2027 platform commission to 35%',
  })
})

test('the form refuses bad values before anything is sent', async ({ page }) => {
  const posts = capture(page, 'POST', '/admin/economy/rates')
  await openPage(page)
  await page.getByRole('button', { name: 'Publish new version' }).click()
  const drawer = page.getByRole('dialog', { name: 'New rates (version 3)' })

  await drawer.getByLabel('Host share').fill('75.555')
  await drawer.getByLabel('Minimum withdrawal').fill('60000')
  await drawer.getByLabel('Percentage fee').fill('51')
  await drawer.getByRole('button', { name: 'Review and publish' }).click()

  await expect(drawer).toContainText('Use a number with at most 2 decimals.')
  await expect(drawer).toContainText('The minimum can’t be more than the maximum.')
  await expect(drawer).toContainText('The fee can be at most 50%.')
  await expect(page.getByRole('dialog', { name: 'Publish version 3' })).toHaveCount(0)
  expect(posts).toHaveLength(0)
})

test('unchanged values have nothing to publish', async ({ page }) => {
  await openPage(page)
  await page.getByRole('button', { name: 'Publish new version' }).click()
  const drawer = page.getByRole('dialog', { name: 'New rates (version 3)' })
  await expect(
    drawer.getByRole('button', { name: 'Review and publish' }),
  ).toBeDisabled()
  /* Changed and changed back is still nothing. */
  await drawer.getByLabel('Host share').fill('70')
  await drawer.getByLabel('Host share').fill('75')
  await expect(
    drawer.getByRole('button', { name: 'Review and publish' }),
  ).toBeDisabled()
})

test('a server refusal keeps the drawer open with its message', async ({ page }) => {
  await openPage(page)
  await page.evaluate(() =>
    globalThis.__mockEconomy?.rejectNext(
      'publish',
      400,
      'FST_ERR_VALIDATION',
      'body giftHostBps + giftPlatformBps must equal 10000',
    ),
  )
  await page.getByRole('button', { name: 'Publish new version' }).click()
  const drawer = page.getByRole('dialog', { name: 'New rates (version 3)' })
  await drawer.getByLabel('Host share').fill('80')
  await drawer.getByRole('button', { name: 'Review and publish' }).click()
  const confirm = page.getByRole('dialog', { name: 'Publish version 3' })
  await confirm.getByLabel('Reason').fill('Testing a refused publish')
  await confirm.getByRole('button', { name: 'Publish version 3' }).click()

  await expect(drawer.getByRole('alert')).toContainText('must equal 10000')
  await expect(drawer.getByLabel('Host share')).toHaveValue('80')

  /* Closing with unsaved values asks first; the page still shows version 2. */
  page.once('dialog', (dialog) => void dialog.accept())
  await drawer.getByRole('button', { name: 'Cancel' }).click()
  await expect(drawer).toHaveCount(0)
  await expect(
    page.getByTestId('current-rates').getByRole('heading', { name: 'Version 2' }),
  ).toBeVisible()
})

test('an ADMIN reads the rates but cannot publish', async ({ page }) => {
  await openPage(page, ACCOUNTS.admin)
  await expect(page.getByTestId('current-rates')).toContainText('Host 75%')
  await expect(page.getByRole('button', { name: 'Publish new version' })).toHaveCount(0)
  await expect(page.getByText('Only a Super Admin can change rates.')).toBeVisible()
})

test('a MODERATOR has no access', async ({ page }) => {
  await signIn(page, ACCOUNTS.moderator)
  await expect(page.getByRole('link', { name: 'Commission & fees' })).toHaveCount(0)
  await page.goto(PAGE)
  await expect(page.getByTestId('current-rates')).toHaveCount(0)
})

/* ------------------------------------------------------------------ *
 * PF2 — payout method fees
 * ------------------------------------------------------------------ */

async function openFees(page: Page, account: string = ACCOUNTS.superAdmin) {
  await signIn(page, account)
  await page.goto(`${PAGE}?tab=fees`)
  await expect(page.getByTestId('fee-rules')).toBeVisible()
}

test('each method shows its fee, and Rocket falls back to the default', async ({
  page,
}) => {
  await openFees(page)
  await expect(page.getByRole('tab', { name: 'Payout method fees' })).toHaveAttribute(
    'data-state',
    'active',
  )
  const bkash = page.getByTestId('fee-card-BKASH')
  await expect(bkash).toContainText('Saved: 10.00 BDT + 1.5%')
  await expect(page.getByTestId('fee-example-BKASH')).toHaveText(
    'A 1,000.00 BDT payout costs 25.00 BDT.',
  )
  await expect(page.getByTestId('fee-card-NAGAD')).toContainText(
    'Saved: 5.00 BDT + 1.2%',
  )
  await expect(page.getByTestId('fee-card-BANK')).toContainText('Saved: 25.00 BDT')

  const rocket = page.getByTestId('fee-card-ROCKET')
  await expect(rocket).toContainText('No rule')
  await expect(rocket).toContainText('Uses the default fee (1%)')
  await expect(page.getByTestId('fee-example-ROCKET')).toHaveText(
    'A 1,000.00 BDT payout costs 10.00 BDT (default fee).',
  )
  await expect(rocket.getByRole('button', { name: 'Save Rocket fee' })).toBeDisabled()
  await expectNoSidewaysScroll(page)
})

test('saving a method sends exact integers and only that method', async ({ page }) => {
  const puts: Request[] = []
  page.on('request', (request) => {
    if (
      request.method() === 'PUT' &&
      request.url().includes('/admin/economy/fee-rules/')
    ) {
      puts.push(request)
    }
  })
  await openFees(page)
  const rocket = page.getByTestId('fee-card-ROCKET')
  await rocket.getByRole('switch', { name: 'Rocket: use its own fee' }).click()
  await rocket.getByLabel('Rocket flat fee').fill('5')
  await rocket.getByLabel('Rocket percentage fee').fill('1.85')
  await rocket.getByLabel('Rocket note').fill('Rocket cash-out 1.85% + 5 BDT')
  await expect(page.getByTestId('fee-example-ROCKET')).toHaveText(
    'A 1,000.00 BDT payout costs 23.50 BDT.',
  )
  await rocket.getByRole('button', { name: 'Save Rocket fee' }).click()

  await expect(page.getByText('Rocket fee is saved.')).toBeVisible()
  await expect(rocket).toContainText('Saved: 5.00 BDT + 1.85%')
  await expect(rocket).toContainText('Active')
  expect(puts).toHaveLength(1)
  expect(puts[0]?.url()).toMatch(/\/fee-rules\/ROCKET$/)
  expect(puts[0]?.postDataJSON()).toEqual({
    flatMinor: 500,
    bps: 185,
    isActive: true,
    description: 'Rocket cash-out 1.85% + 5 BDT',
  })
})

test('switching a method off makes it use the default fee', async ({ page }) => {
  await openFees(page)
  const bank = page.getByTestId('fee-card-BANK')
  await bank.getByRole('switch', { name: 'Bank transfer: use its own fee' }).click()
  await expect(page.getByTestId('fee-example-BANK')).toHaveText(
    'A 1,000.00 BDT payout costs 10.00 BDT (default fee).',
  )
  await bank.getByRole('button', { name: 'Save Bank transfer fee' }).click()
  await expect(bank).toContainText('Off')
  await expect(bank).toContainText('Uses the default fee (1%)')
})

test('a bad fee is refused on the card, and a server refusal is shown there', async ({
  page,
}) => {
  await openFees(page)
  const nagad = page.getByTestId('fee-card-NAGAD')
  await nagad.getByLabel('Nagad percentage fee').fill('60')
  await nagad.getByRole('button', { name: 'Save Nagad fee' }).click()
  await expect(nagad).toContainText('The fee can be at most 50%.')

  await page.evaluate(() =>
    globalThis.__mockEconomy?.rejectNext(
      'fee-rule',
      400,
      'FST_ERR_VALIDATION',
      'body/bps Number must be between 0 and 5000',
    ),
  )
  await nagad.getByLabel('Nagad percentage fee').fill('2')
  await nagad.getByRole('button', { name: 'Save Nagad fee' }).click()
  await expect(nagad.getByRole('alert')).toContainText(
    'Number must be between 0 and 5000',
  )
  await expect(nagad).toContainText('Saved: 5.00 BDT + 1.2%')

  await nagad.getByRole('button', { name: 'Discard' }).click()
  await expect(nagad.getByLabel('Nagad percentage fee')).toHaveValue('1.2')
})

test('an ADMIN sees the fees but cannot change them', async ({ page }) => {
  await openFees(page, ACCOUNTS.admin)
  await expect(page.getByText('Only a Super Admin can change fees.')).toBeVisible()
  await expect(page.getByTestId('fee-card-BKASH')).toContainText(
    'Saved: 10.00 BDT + 1.5%',
  )
  await expect(page.getByLabel('bKash flat fee')).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Save bKash fee' })).toHaveCount(0)
})

/* ------------------------------------------------------------------ *
 * PF3 — VIP host overrides
 * ------------------------------------------------------------------ */

/**
 * The hosts roster is empty by default; its populated seed (Alex Rivers,
 * Mina Open, …) is remembered for the tab, and so is `seedOverrides`, which puts Alex on
 * 80/20 with a 110 BDT payout rate and a 300 💎 minimum.
 */
async function openOverrides(
  page: Page,
  options: { account?: string; withOverride?: boolean } = {},
) {
  await signIn(page, options.account ?? ACCOUNTS.superAdmin)
  await page.goto(`${PAGE}?tab=overrides`)
  await expect(page.getByTestId('overrides')).toBeVisible()
  await page.evaluate(() => globalThis.__mockHosts?.seed())
  if (options.withOverride) {
    await page.evaluate(() => globalThis.__mockEconomy?.seedOverrides())
  }
  /* Both seeds are remembered for the tab; the reload picks them up. */
  await page.reload()
  await expect(page.getByTestId('overrides')).toBeVisible()
}

test('with no overrides, the tab says every host uses the global rates', async ({
  page,
}) => {
  await openOverrides(page)
  await expect(page.getByText('No hosts have custom rates')).toBeVisible()
  await expect(page.getByText('Every host uses the global rates.')).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test('an override shows its own values and "Global" for the rest', async ({ page }) => {
  await openOverrides(page, { withOverride: true })
  const list = page.getByTestId('overrides')
  await expect(list).toContainText('Alex Rivers')
  await expect(list).toContainText('80% / 20%')
  await expect(list).toContainText('110.00 BDT')
  await expect(list).toContainText('300 💎')
  await expect(list).toContainText('Global')
  await expect(list).toContainText('Top creator VIP tier')
  await expectNoSidewaysScroll(page)
})

test('adding an override picks a host by search and sends only what is set', async ({
  page,
}) => {
  const puts: Request[] = []
  page.on('request', (request) => {
    if (
      request.method() === 'PUT' &&
      request.url().includes('/admin/economy/overrides/')
    ) {
      puts.push(request)
    }
  })
  await openOverrides(page)
  await page.getByRole('button', { name: 'Add override' }).click()
  const drawer = page.getByRole('dialog', { name: 'Add VIP override' })

  await drawer.getByRole('searchbox', { name: 'Host' }).fill('mina')
  await drawer.getByRole('button', { name: /Mina Open/ }).click()
  await expect(drawer.getByTestId('override-picked-host')).toContainText('@mina_live')

  await drawer.getByLabel('Host share').fill('85')
  await expect(drawer).toContainText('Platform gets 15%.')
  await drawer.getByLabel('Reason').fill('Launch partner contract, 85/15')
  await drawer.getByRole('button', { name: 'Add override' }).click()

  await expect(page.getByText('Mina Open now has custom rates.')).toBeVisible()
  await expect(page.getByTestId('overrides')).toContainText('85% / 15%')
  expect(puts).toHaveLength(1)
  /* Keyed on the host *profile* id, not the user id. */
  expect(puts[0]?.url()).toMatch(/\/overrides\/prof_125$/)
  expect(puts[0]?.postDataJSON()).toEqual({
    giftHostBps: 8500,
    reason: 'Launch partner contract, 85/15',
  })
})

test('the form needs a host, a rate and a reason, and checks limits against global', async ({
  page,
}) => {
  await openOverrides(page)
  await page.getByRole('button', { name: 'Add override' }).click()
  const drawer = page.getByRole('dialog', { name: 'Add VIP override' })
  await drawer.getByLabel('Reason').fill('short')
  await drawer.getByRole('button', { name: 'Add override' }).click()
  await expect(drawer).toContainText('Choose a host.')
  await expect(drawer).toContainText('Set at least one rate.')
  await expect(drawer).toContainText('at least 10 characters')

  /* Global max is 50,000: a 60,000 minimum alone breaks it. */
  await drawer.getByLabel('Minimum withdrawal').fill('60000')
  await expect(drawer).toContainText('can’t be more than the maximum (50,000)')
})

test('editing keeps the host and saves the new values', async ({ page }) => {
  await openOverrides(page, { withOverride: true })
  await page.getByRole('button', { name: 'Edit rates for Alex Rivers' }).click()
  const drawer = page.getByRole('dialog', { name: 'Edit rates for Alex Rivers' })
  await expect(drawer.getByLabel('Host share')).toHaveValue('80')
  await expect(drawer.getByLabel('Minimum withdrawal')).toHaveValue('300')
  await drawer.getByLabel('Host share').fill('82.5')
  await drawer.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByTestId('overrides')).toContainText('82.5% / 17.5%')
})

test('revert asks first, then the host is back on global rates', async ({ page }) => {
  const deletes: Request[] = []
  page.on('request', (request) => {
    if (
      request.method() === 'DELETE' &&
      request.url().includes('/admin/economy/overrides/')
    ) {
      deletes.push(request)
    }
  })
  await openOverrides(page, { withOverride: true })
  await page.getByRole('button', { name: 'Revert Alex Rivers to global rates' }).click()
  const confirm = page.getByRole('dialog', {
    name: 'Revert Alex Rivers to global rates',
  })
  await expect(confirm).toContainText('@alexrivers')
  await confirm.getByRole('button', { name: 'Revert to global' }).click()

  await expect(page.getByText('Alex Rivers is back on the global rates.')).toBeVisible()
  await expect(page.getByText('No hosts have custom rates')).toBeVisible()
  expect(deletes).toHaveLength(1)
  expect(deletes[0]?.url()).toMatch(/\/overrides\/prof_123$/)
})

test('an ADMIN sees overrides but no add, edit or revert', async ({ page }) => {
  await openOverrides(page, { account: ACCOUNTS.admin, withOverride: true })
  await expect(page.getByTestId('overrides')).toContainText('Alex Rivers')
  await expect(page.getByText('Only a Super Admin can change overrides.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add override' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Revert/ })).toHaveCount(0)
})

/* ------------------------------------------------------------------ *
 * PF4 — revenue & history
 * ------------------------------------------------------------------ */

async function openHistory(page: Page, account: string = ACCOUNTS.superAdmin) {
  await signIn(page, account)
  await page.goto(`${PAGE}?tab=history`)
  await expect(page.getByTestId('revenue-report')).toBeVisible()
}

test('the report opens on this month in Dhaka days and shows the figures as sent', async ({
  page,
}) => {
  const reports: Request[] = []
  page.on('request', (request) => {
    if (request.url().includes('/admin/economy/reports/revenue')) reports.push(request)
  })
  await openHistory(page)
  await expect(page.getByTestId('revenue-totalGiftVolumeDiamonds')).toContainText(
    '29,450 💎',
  )
  await expect(page.getByTestId('revenue-totalHostEarningsDiamonds')).toContainText(
    '21,015 💎',
  )
  await expect(page.getByTestId('revenue-totalPlatformEarningsDiamonds')).toContainText(
    '7,247 💎',
  )
  await expect(page.getByTestId('revenue-totalAgencyEarningsDiamonds')).toContainText(
    '0 💎',
  )
  await expect(page.getByTestId('revenue-transactionCount')).toContainText('43')
  await expect(page.getByTestId('revenue-report')).toContainText('may not add up')
  /* The label names the same first day as the picker (it once slipped back to the 30th). */
  await expect(page.getByTestId('revenue-range')).toContainText(/^01 /)

  /* Full timestamps: the 1st of the month at 00:00 Dhaka is 18:00 UTC the day before. */
  const url = new URL(reports.at(-1)?.url() ?? 'http://x')
  expect(url.searchParams.get('startDate')).toMatch(/T18:00:00\.000Z$/)
  expect(url.searchParams.get('endDate')).toMatch(/T17:59:59\.999Z$/)
  await expectNoSidewaysScroll(page)
})

test('"All time" drops the dates', async ({ page }) => {
  await openHistory(page)
  await page.getByRole('button', { name: 'All time' }).click()
  await expect(page.getByTestId('revenue-range')).toContainText('All time')
  await expect(page.getByTestId('revenue-totalGiftVolumeDiamonds')).toContainText(
    '33,570 💎',
  )
  await expect(page.getByTestId('revenue-transactionCount')).toContainText('82')
})

test('the history lists every version and marks the current one', async ({ page }) => {
  await openHistory(page)
  const history = page.getByTestId('version-history')
  await expect(history).toContainText('v2')
  await expect(history).toContainText('v1')
  await expect(history).toContainText('75% / 25%')
  await expect(history).toContainText('70% / 30%')
  await expect(history).toContainText('System initialization baseline version')
  await expect(history).toContainText('Super Administrator')
  await expect(history).toContainText('System')
  /* v1 still says isActive on staging (O4); only v2 is Current. */
  await expect(history.getByText('Current')).toHaveCount(1)
})

test('a version opens its full details', async ({ page }) => {
  await openHistory(page)
  await page
    .getByTestId('version-history')
    .getByText('System initialization baseline version')
    .click()
  const sheet = page.getByRole('dialog', { name: 'Version 1' })
  await expect(sheet).toContainText('70%')
  await expect(sheet).toContainText('1,000 💎')
  await expect(sheet).toContainText('100,000 💎')
  await expect(sheet).toContainText('200,000 💎')
  await expect(sheet).toContainText('No fee')
  await expect(sheet).toContainText('System')
  await expect(sheet).not.toContainText('Current')
})

test('a publish shows up in the history as the new current version', async ({
  page,
}) => {
  await openPage(page)
  await page.getByRole('button', { name: 'Publish new version' }).click()
  const drawer = page.getByRole('dialog', { name: 'New rates (version 3)' })
  await drawer.getByLabel('Host share').fill('72')
  await drawer.getByRole('button', { name: 'Review and publish' }).click()
  const confirm = page.getByRole('dialog', { name: 'Publish version 3' })
  await confirm.getByLabel('Reason').fill('Year-end adjustment to 72/28')
  await confirm.getByRole('button', { name: 'Publish version 3' }).click()
  await expect(page.getByText('Version 3 is published')).toBeVisible()

  await page.getByRole('tab', { name: 'Revenue & history' }).click()
  const history = page.getByTestId('version-history')
  await expect(history).toContainText('v3')
  await expect(history).toContainText('Year-end adjustment to 72/28')
  await expect(history.getByText('Current')).toHaveCount(1)
})

test('an ADMIN sees the report and history', async ({ page }) => {
  await openHistory(page, ACCOUNTS.admin)
  await expect(page.getByTestId('revenue-totalGiftVolumeDiamonds')).toContainText('💎')
  await expect(page.getByTestId('version-history')).toContainText('v2')
})

/* ------------------------------------------------------------------ *
 * PF6 — accessibility
 * ------------------------------------------------------------------ */

/**
 * axe violations (contrast aside: `contrast.spec.ts` owns it) inside the
 * LAST element matching `root`, so a confirm stacked on a drawer is scanned
 * rather than the drawer under it.
 */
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

async function settledDialog(page: Page, name: string) {
  const dialog = page.getByRole('dialog', { name })
  /* Scanned once the fade-in ends. */
  await expect(dialog).toHaveCSS('opacity', '1')
  return dialog
}

test('axe finds nothing on the rates tab, the publish drawer or its confirm', async ({
  page,
}) => {
  await openPage(page)
  expect(await axeViolations(page)).toEqual([])

  await page.getByRole('button', { name: 'Publish new version' }).click()
  const drawer = await settledDialog(page, 'New rates (version 3)')
  await drawer.getByLabel('Host share').fill('80.555')
  await drawer.getByRole('button', { name: 'Review and publish' }).click()
  await expect(drawer.getByText('Use a number with at most 2 decimals.')).toBeVisible()
  expect(await axeViolations(page, '[role="dialog"]')).toEqual([])

  await drawer.getByLabel('Host share').fill('65')
  await drawer.getByRole('button', { name: 'Review and publish' }).click()
  await settledDialog(page, 'Publish version 3')
  expect(await axeViolations(page, '[role="dialog"]')).toEqual([])
})

test('axe finds nothing on the fees tab, with a card being edited', async ({
  page,
}) => {
  await openFees(page)
  await page.getByLabel('bKash flat fee').fill('12')
  expect(await axeViolations(page)).toEqual([])
})

test('axe finds nothing on the overrides tab, its drawer or the revert confirm', async ({
  page,
}) => {
  await openOverrides(page, { withOverride: true })
  expect(await axeViolations(page)).toEqual([])

  await page.getByRole('button', { name: 'Add override' }).click()
  await settledDialog(page, 'Add VIP override')
  expect(await axeViolations(page, '[role="dialog"]')).toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.getByRole('button', { name: 'Revert Alex Rivers to global rates' }).click()
  await settledDialog(page, 'Revert Alex Rivers to global rates')
  expect(await axeViolations(page, '[role="dialog"]')).toEqual([])
})

test('axe finds nothing on the history tab or a version’s details', async ({
  page,
}) => {
  await openHistory(page)
  await expect(page.getByTestId('version-history')).toContainText('v2')
  expect(await axeViolations(page)).toEqual([])

  await page
    .getByTestId('version-history')
    .getByText('System initialization baseline version')
    .click()
  await settledDialog(page, 'Version 1')
  expect(await axeViolations(page, '[role="dialog"]')).toEqual([])
})
