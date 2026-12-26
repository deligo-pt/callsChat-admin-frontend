import { expect, test, type Page } from '@playwright/test'
import axe from 'axe-core'

import { ACCOUNTS, expectNoSidewaysScroll, signIn } from './fixtures'

/**
 * Super Admin account clean delete (root plan.md D1–D4), on the demo server.
 *
 * Demo cases (`src/mocks/handlers/cleanDelete.ts`): `usr_000005` is blocked,
 * `usr_000010` has money on it, `usr_000300` has none, `usr_000007` reports a
 * file that failed to delete. Nothing here touches a real server.
 */

async function openRecord(page: Page, id: string, account?: string) {
  await signIn(page, account)
  await page.goto(`/users/${id}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

const dangerTab = (page: Page) => page.getByRole('tab', { name: 'Danger zone' })

async function openDangerZone(page: Page, id: string) {
  await openRecord(page, id)
  await dangerTab(page).click()
  await expect(page).toHaveURL(/tab=danger/)
  await expect(page.getByText('What would be removed')).toBeVisible()
}

/* ------------------------------------------------------------------ *
 * D1 — the Danger zone tab
 * ------------------------------------------------------------------ */

test('a Super Admin sees the Danger zone; Admins and Moderators do not', async ({
  page,
}) => {
  await openRecord(page, 'usr_000300')
  await expect(dangerTab(page)).toBeVisible()

  await openRecord(page, 'usr_000300', ACCOUNTS.admin)
  await expect(page.getByRole('tab', { name: 'Overview' })).toBeVisible()
  await expect(dangerTab(page)).toHaveCount(0)

  await openRecord(page, 'usr_000300', ACCOUNTS.moderator)
  await expect(page.getByRole('tab', { name: 'Overview' })).toBeVisible()
  await expect(dangerTab(page)).toHaveCount(0)
})

test('a link to the tab is ignored for a role that may not see it', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.admin)
  await page.goto('/users/usr_000300?tab=danger')
  await expect(
    page.getByRole('tab', { name: 'Overview', selected: true }),
  ).toBeVisible()
  await expect(page.getByText('Clean delete account')).toHaveCount(0)
})

test('the preview loads as the tab opens, with the impact in plain words', async ({
  page,
}) => {
  const previews: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/clean-delete/preview')) previews.push(request.url())
  })
  await openRecord(page, 'usr_000300')
  /* Not before: opening the record alone must not run the dry run. */
  expect(previews).toHaveLength(0)

  await dangerTab(page).click()
  await expect(page.getByText('What would be removed')).toBeVisible()
  /* Twice in dev (React's double mount), once in production. */
  expect(previews.length).toBeGreaterThanOrEqual(1)

  const panel = page.locator('section', {
    has: page.getByRole('heading', { name: 'Clean delete account' }),
  })
  for (const label of [
    '1-on-1 chats',
    'Call records',
    'Live right now',
    'Photos and media',
    'Encrypted KYC documents',
    'Wallet',
  ]) {
    await expect(panel.getByText(label, { exact: true })).toBeVisible()
  }
  /* Raw API keys never reach the screen. */
  await expect(panel.getByText('directConversations1v1')).toHaveCount(0)
  /* No money on this one, so no money warning. */
  await expect(panel.getByText('Money is still on this account')).toHaveCount(0)
  await expectNoSidewaysScroll(page)
})

test('money on the account is a warning, with the figures', async ({ page }) => {
  await openDangerZone(page, 'usr_000010')
  const warnings = page.locator('section', {
    has: page.getByRole('heading', { name: 'Before you delete' }),
  })
  await expect(warnings.getByText('Money is still on this account')).toBeVisible()
  await expect(warnings.getByText(/forceDeleteFinancialRecords/)).toBeVisible()
  await expect(page.getByText(/[\d,]+ diamonds/).first()).toBeVisible()
})

test('a blocked account says why, and offers no way to delete', async ({ page }) => {
  await openDangerZone(page, 'usr_000005')
  await expect(
    page.getByRole('heading', { name: "This account can't be clean-deleted" }),
  ).toBeVisible()
  await expect(page.getByText('Has permanent admin audit history')).toBeVisible()
  await expect(page.getByText(/immutable WORM AdminAuditLog record/)).toBeVisible()
  await expect(page.getByRole('button', { name: /Delete/ })).toHaveCount(0)
})

test('a preview that fails can be retried', async ({ page }) => {
  await openRecord(page, 'usr_000300')
  /* Fails previews only (see the demo handler); the record stays up. */
  await page.evaluate(() => sessionStorage.setItem('mock.cleanDelete.failPreview', '1'))
  await dangerTab(page).click()
  await expect(
    page.getByText("Couldn't check what a delete would remove"),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /Delete/ })).toHaveCount(0)

  await page.evaluate(() => sessionStorage.removeItem('mock.cleanDelete.failPreview'))
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('What would be removed')).toBeVisible()
})

/* ------------------------------------------------------------------ *
 * D2 — confirm and delete
 * ------------------------------------------------------------------ */

function deleteRequests(page: Page) {
  const seen: { body: Record<string, unknown> }[] = []
  page.on('request', (request) => {
    if (request.method() === 'DELETE' && request.url().endsWith('/clean-delete')) {
      seen.push({ body: request.postDataJSON() as Record<string, unknown> })
    }
  })
  return seen
}

async function openDialog(page: Page, id: string) {
  await openDangerZone(page, id)
  await page.getByRole('button', { name: 'Delete account permanently' }).click()
  const dialog = page.getByRole('dialog', { name: 'Permanently delete this account' })
  await expect(dialog).toBeVisible()
  return dialog
}

test('nothing is sent until reason, money box and typed ID are all right', async ({
  page,
}) => {
  const sent = deleteRequests(page)
  const dialog = await openDialog(page, 'usr_000010')
  const submit = dialog.getByRole('button', { name: 'Permanently delete' })

  /* Pressing early says what's missing, rather than a silent grey button. */
  await submit.click()
  await expect(dialog.getByText('Write at least 5 characters.')).toBeVisible()
  await expect(dialog.getByText(/Tick this to confirm the money/)).toBeVisible()
  await expect(dialog.getByText('Type the user ID exactly as shown.')).toBeVisible()

  /* Five characters after trimming, as the server counts. */
  await dialog.getByLabel('Reason').fill('   abcd   ')
  await dialog.getByLabel(/I understand this account still has diamonds/).check()
  await dialog.getByLabel('Type the user ID to confirm').fill('usr_000011')
  await submit.click()
  await expect(dialog.getByText('Write at least 5 characters.')).toBeVisible()
  await expect(dialog.getByText('Type the user ID exactly as shown.')).toBeVisible()
  expect(sent).toHaveLength(0)

  await expect(dialog.getByText(/\d+ \/ 500/)).toHaveCount(0)
  await dialog.getByLabel('Reason').fill('Fraud ring, confirmed by trust and safety')
  await expect(dialog.getByText(/41 \/ 500/)).toBeVisible()
  await dialog.getByLabel('Type the user ID to confirm').fill('usr_000010')
  await submit.click()
  await expect(page).toHaveURL(/\/users$/)
  expect(sent).toHaveLength(1)
  expect(sent[0]!.body).toEqual({
    confirmUserId: 'usr_000010',
    reason: 'Fraud ring, confirmed by trust and safety',
    forceDeleteFinancialRecords: true,
  })
})

test('no money box when there is no money, and the flag is sent as false', async ({
  page,
}) => {
  const sent = deleteRequests(page)
  const dialog = await openDialog(page, 'usr_000300')
  await expect(
    dialog.getByLabel(/I understand this account still has diamonds/),
  ).toHaveCount(0)
  await dialog.getByLabel('Reason').fill('Duplicate test account')
  await dialog.getByLabel('Type the user ID to confirm').fill('usr_000300')
  await dialog.getByRole('button', { name: 'Permanently delete' }).click()
  await expect(page).toHaveURL(/\/users$/)
  expect(sent[0]!.body['forceDeleteFinancialRecords']).toBe(false)
})

test('a deleted account is gone from the list and its page', async ({ page }) => {
  const dialog = await openDialog(page, 'usr_000300')
  const name = (await dialog.locator('dd').first().innerText()).split(' · ')[0]!
  await dialog.getByLabel('Reason').fill('Duplicate test account')
  await dialog.getByLabel('Type the user ID to confirm').fill('usr_000300')
  await dialog.getByRole('button', { name: 'Permanently delete' }).click()
  await expect(page).toHaveURL(/\/users$/)
  await page
    .getByRole('dialog', { name: 'Account deleted' })
    .getByRole('button', { name: 'Done' })
    .click()

  /* Client-side, so the demo data keeps the delete. */
  await page.getByRole('searchbox', { name: 'Search' }).fill(name)
  await page.getByRole('searchbox', { name: 'Search' }).press('Enter')
  await expect(page.getByText('usr_000300')).toHaveCount(0)
})

test('money the preview missed: a 409 shows the server message and asks for the box', async ({
  page,
}) => {
  const dialog = await openDialog(page, 'usr_000300')
  /* Money arrived after the preview: the server now answers 409. */
  await page.evaluate(() =>
    sessionStorage.setItem('mock.cleanDelete.moneyAppeared', '1'),
  )
  await dialog.getByLabel('Reason').fill('Duplicate test account')
  await dialog.getByLabel('Type the user ID to confirm').fill('usr_000300')
  await dialog.getByRole('button', { name: 'Permanently delete' }).click()

  await expect(dialog.getByRole('alert')).toContainText(
    'forceDeleteFinancialRecords=true',
  )
  const box = dialog.getByLabel(/I understand this account still has diamonds/)
  await expect(box).toBeVisible()
  await expect(box).not.toBeChecked()
  /* Typed input survives. */
  await expect(dialog.getByLabel('Reason')).toHaveValue('Duplicate test account')

  await box.check()
  await dialog.getByRole('button', { name: 'Permanently delete' }).click()
  await expect(page).toHaveURL(/\/users$/)
})

test('a server-side mismatch lands on the ID field', async ({ page }) => {
  const dialog = await openDialog(page, 'usr_000300')
  /* What the field holds is right; the server disagrees (e.g. an id it reformatted). */
  await page.evaluate(() =>
    sessionStorage.setItem('mock.cleanDelete.forceMismatch', '1'),
  )
  await dialog.getByLabel('Reason').fill('Duplicate test account')
  await dialog.getByLabel('Type the user ID to confirm').fill('usr_000300')
  await dialog.getByRole('button', { name: 'Permanently delete' }).click()
  await expect(dialog.getByText(/Confirmation mismatch/)).toBeVisible()
  await expect(dialog.getByLabel('Type the user ID to confirm')).toHaveAttribute(
    'aria-invalid',
    'true',
  )
})

test('an account deleted by someone else meanwhile: says so and returns to the list', async ({
  page,
}) => {
  const dialog = await openDialog(page, 'usr_000300')
  /* Someone else deletes it first. */
  await page.evaluate(async () => {
    await fetch('/api/v1/admin/users/usr_000300/clean-delete', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmUserId: 'usr_000300', reason: 'other admin' }),
    })
  })
  await dialog.getByLabel('Reason').fill('Duplicate test account')
  await dialog.getByLabel('Type the user ID to confirm').fill('usr_000300')
  await dialog.getByRole('button', { name: 'Permanently delete' }).click()
  await expect(page).toHaveURL(/\/users$/)
  await expect(page.getByText('This account had already been deleted.')).toBeVisible()
})

test('Cancel sends nothing, and reopening starts empty', async ({ page }) => {
  const sent = deleteRequests(page)
  const dialog = await openDialog(page, 'usr_000300')
  await dialog.getByLabel('Reason').fill('Changed my mind')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Delete account permanently' }).click()
  await expect(
    page
      .getByRole('dialog', { name: 'Permanently delete this account' })
      .getByLabel('Reason'),
  ).toHaveValue('')
  expect(sent).toHaveLength(0)
})

/* ------------------------------------------------------------------ *
 * D3 — after the delete
 * ------------------------------------------------------------------ */

async function deleteFromDialog(page: Page, id: string) {
  const dialog = await openDialog(page, id)
  await dialog.getByLabel('Reason').fill('QA cleanup of a test account')
  const box = dialog.getByLabel(/I understand this account still has diamonds/)
  if (await box.count()) await box.check()
  await dialog.getByLabel('Type the user ID to confirm').fill(id)
  await dialog.getByRole('button', { name: 'Permanently delete' }).click()
  await expect(page).toHaveURL(/\/users$/)
  const summary = page.getByRole('dialog', { name: 'Account deleted' })
  await expect(summary).toBeVisible()
  return summary
}

test('the summary says what was removed, on the Users list', async ({ page }) => {
  const summary = await deleteFromDialog(page, 'usr_000300')
  await expect(summary).toContainText('can be registered again')
  for (const label of [
    'Direct messages',
    'Call records',
    'Total, incl. the account',
    'Photos and media',
    'Encrypted KYC documents',
    'Signed out everywhere',
    'Deleted at',
  ]) {
    await expect(summary.getByText(label, { exact: true })).toBeVisible()
  }
  await expect(summary.getByText(/couldn.t be removed from storage/)).toHaveCount(0)
  await expectNoSidewaysScroll(page)

  await summary.getByRole('button', { name: 'Done' }).click()
  await expect(summary).toHaveCount(0)
  /* Shown once: a reload doesn't bring it back. */
  await page.reload()
  await expect(page.getByText(/Showing 1–/)).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Account deleted' })).toHaveCount(0)
})

test('files that failed to delete are listed, with a copy button for ops', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const summary = await deleteFromDialog(page, 'usr_000007')
  await expect(
    summary.getByText(/1 file couldn.t be removed from storage/),
  ).toBeVisible()
  await expect(summary.getByText(/The account itself is deleted/)).toBeVisible()
  await expect(summary.getByText('media/avatars/usr_000007/original.jpg')).toBeVisible()

  await summary.getByRole('button', { name: 'Copy failed file keys' }).click()
  await expect(summary.getByRole('button', { name: 'Copied' })).toBeVisible()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toContain('media/avatars/usr_000007/original.jpg')
})

test('the tab counts drop by one after a delete', async ({ page }) => {
  await signIn(page)
  await page.goto('/users')
  await expect(page.getByRole('tab', { name: /All users\s*500/ })).toBeVisible()
  /* Client-side from here on, so the demo data keeps the delete. */
  await page.getByText(/Showing 1–/).waitFor()
  await page.evaluate(() => {
    window.history.pushState({}, '', '/users/usr_000300?tab=danger')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(page.getByText('What would be removed')).toBeVisible()
  await page.getByRole('button', { name: 'Delete account permanently' }).click()
  const dialog = page.getByRole('dialog', { name: 'Permanently delete this account' })
  await dialog.getByLabel('Reason').fill('QA cleanup of a test account')
  await dialog.getByLabel('Type the user ID to confirm').fill('usr_000300')
  await dialog.getByRole('button', { name: 'Permanently delete' }).click()
  await page
    .getByRole('dialog', { name: 'Account deleted' })
    .getByRole('button', { name: 'Done' })
    .click()
  await expect(page.getByRole('tab', { name: /All users\s*499/ })).toBeVisible()
})

/* ------------------------------------------------------------------ *
 * D4 — accessibility (contrast lives in `contrast.spec.ts`)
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

test('axe finds nothing on the Danger zone, ready or blocked', async ({ page }) => {
  await openDangerZone(page, 'usr_000010')
  expect(await axeViolations(page)).toEqual([])

  await page.goto('/users/usr_000005?tab=danger')
  await expect(page.getByText('Has permanent admin audit history')).toBeVisible()
  expect(await axeViolations(page)).toEqual([])
})

test('axe finds nothing in the delete dialog, errors showing', async ({ page }) => {
  const dialog = await openDialog(page, 'usr_000010')
  await expect(dialog).toHaveCSS('opacity', '1')
  expect(await axeViolations(page, '[role="dialog"]')).toEqual([])

  await dialog.getByRole('button', { name: 'Permanently delete' }).click()
  await expect(dialog.getByText('Write at least 5 characters.')).toBeVisible()
  expect(await axeViolations(page, '[role="dialog"]')).toEqual([])
})

test('the delete dialog can be filled and sent by keyboard alone', async ({ page }) => {
  await openDangerZone(page, 'usr_000010')
  const open = page.getByRole('button', { name: 'Delete account permanently' })
  await open.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Permanently delete this account' })
  await expect(dialog).toBeVisible()

  await dialog.getByLabel('Reason').focus()
  await page.keyboard.type('Keyboard-only cleanup')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  await expect(
    dialog.getByLabel(/I understand this account still has diamonds/),
  ).toBeChecked()
  await page.keyboard.press('Tab')
  await page.keyboard.type('usr_000010')
  /* Tab past Cancel to the delete button. */
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Permanently delete' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Account deleted' })).toBeVisible()
})

test('Escape closes the dialog and focus returns to the button', async ({ page }) => {
  await openDangerZone(page, 'usr_000300')
  const open = page.getByRole('button', { name: 'Delete account permanently' })
  await open.click()
  await expect(
    page.getByRole('dialog', { name: 'Permanently delete this account' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(open).toBeFocused()
})

test('axe finds nothing in the summary, failed files listed', async ({ page }) => {
  const summary = await deleteFromDialog(page, 'usr_000007')
  await expect(summary).toHaveCSS('opacity', '1')
  expect(await axeViolations(page, '[role="dialog"]')).toEqual([])
})
