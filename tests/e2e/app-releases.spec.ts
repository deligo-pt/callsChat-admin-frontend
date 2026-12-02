import { expect, test, type Page, type Request } from '@playwright/test'
import axe from 'axe-core'

import { ACCOUNTS, expectNoSidewaysScroll, signIn } from './fixtures'

/**
 * App Releases (plan.md AR1–AR4), against the demo mock at every width.
 *
 * The mock's seed: CallsChat v1.3.0 (Code 14) live, a v1.4.0-beta.1 draft,
 * v1.2.1 and a disabled v1.2.0; CallsChat Business v1.1.0 (Code 6) live and
 * v1.0.4. `tests/e2e/files/CallsChat-demo-v1.6.0.apk` is a real 3.8 KB APK
 * built with `aapt2`: `com.callschat.demo`, v1.6.0, code 21, min SDK 26.
 * `unreadable.apk` is 4 KB of `0x01`: the right name, nothing to parse.
 *
 * Nothing here touches staging; `app-releases-live.spec.ts` is the opt-in,
 * read-only smoke.
 */

const PATH = '/app-releases'
const APK = 'tests/e2e/files/CallsChat-demo-v1.6.0.apk'

async function open(page: Page, account: string = ACCOUNTS.superAdmin) {
  await signIn(page, account)
  await page.goto(PATH)
  /* The mock's test switches exist once the page has rendered. */
  await expect(page.getByRole('heading', { name: 'Version history' })).toBeVisible()
  await expect(history(page).getByText('v1.2.1').first()).toBeVisible()
}

function history(page: Page) {
  return page.locator('section[aria-labelledby="release-history-heading"]')
}

function actions(page: Page, label: string) {
  return page.getByRole('button', { name: `Actions for ${label}` }).first()
}

function uploadDrawer(page: Page) {
  return page.getByRole('dialog', { name: 'Upload new APK' })
}

async function openUpload(page: Page) {
  await page.getByRole('button', { name: 'Upload new APK' }).click()
  const drawer = uploadDrawer(page)
  await expect(drawer).toBeVisible()
  return drawer
}

function capture(page: Page, method: string, part: string) {
  const seen: Request[] = []
  page.on('request', (request) => {
    if (request.method() === method && request.url().includes(part)) seen.push(request)
  })
  return seen
}

/* ------------------------------------------------------------------ *
 * AR1 — the page
 * ------------------------------------------------------------------ */

test('shows each app’s live build, the totals and the version history', async ({
  page,
}) => {
  await open(page)
  await expect(
    page.getByRole('heading', { level: 1, name: 'App Releases' }),
  ).toBeVisible()
  await expect(page.getByTestId('release-stat-personal')).toContainText('v1.3.0')
  await expect(page.getByTestId('release-stat-personal')).toContainText('(Code 14)')
  await expect(page.getByTestId('release-stat-business')).toContainText('v1.1.0')
  await expect(page.getByText('Stored builds')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Settings → Bootstrap' })).toBeVisible()
  await expect(history(page).getByText('LIVE', { exact: true })).toHaveCount(2)
  await expectNoSidewaysScroll(page)
})

test('filters by app, status and search, and keeps them in the URL', async ({
  page,
}) => {
  await open(page)
  await page.getByRole('button', { name: 'CallsChat Business', exact: true }).click()
  await expect(page).toHaveURL(/app=BUSINESS/)
  await expect(history(page).getByText('v1.0.4')).toBeVisible()
  await expect(history(page).getByText('v1.2.1')).toHaveCount(0)

  await page.goto(`${PATH}?search=1.2`)
  await expect(history(page).getByText('v1.2.1').first()).toBeVisible()
  await expect(history(page).getByText('v1.3.0')).toHaveCount(0)
  /* The cards are platform totals and ignore the filters, by design. */
  await expect(page.getByTestId('release-stat-personal')).toContainText('v1.3.0')

  await page.goto(`${PATH}?status=DISABLED`)
  await expect(history(page).getByText('v1.2.0')).toBeVisible()
  await expect(history(page).getByText('v1.2.1')).toHaveCount(0)

  /* An unknown value is dropped rather than sent, where it would be a 400. */
  await page.goto(`${PATH}?app=FOO&status=NOPE`)
  await expect(history(page).getByText('v1.2.1').first()).toBeVisible()
})

test('says so when an app has no builds yet, and offers the first upload', async ({
  page,
}) => {
  await open(page)
  await page.evaluate(() => globalThis.__mockAppReleases?.empty())
  await page.getByRole('button', { name: 'CallsChat Business', exact: true }).click()
  await expect(page.getByText('No CallsChat Business builds yet')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Upload the first APK' })).toBeVisible()
})

test('an ADMIN can read and download, and nothing more; a MODERATOR gets nothing', async ({
  page,
  browser,
}) => {
  await open(page, ACCOUNTS.admin)
  await expect(page.getByRole('button', { name: 'Upload new APK' })).toHaveCount(0)
  await actions(page, 'CallsChat · v1.2.1 (Code 13)').click()
  await expect(page.getByRole('menuitem')).toHaveCount(1)
  await expect(page.getByRole('menuitem', { name: /Download APK/ })).toBeVisible()
  await page.keyboard.press('Escape')
  /* A disabled build has no download, so an ADMIN has no menu on it. */
  await expect(
    page.getByRole('button', { name: 'Actions for CallsChat · v1.2.0 (Code 12)' }),
  ).toHaveCount(0)

  const moderator = await browser.newPage()
  await signIn(moderator, ACCOUNTS.moderator)
  await moderator.goto(PATH)
  await expect(moderator.getByRole('heading', { name: 'Version history' })).toHaveCount(
    0,
  )
  await moderator.close()
})

/* ------------------------------------------------------------------ *
 * AR2 — uploading
 * ------------------------------------------------------------------ */

test('reads the APK, uploads it, saves it and makes it live', async ({ page }) => {
  const puts = capture(page, 'PUT', '/releases/')
  const commits = capture(page, 'POST', '/admin/app-releases')
  await open(page)
  const drawer = await openUpload(page)

  await drawer.getByLabel('APK file').setInputFiles(APK)
  await expect(drawer.getByTestId('apk-preview')).toContainText(
    'CallsChat Demo · v1.6.0 (Code 21)',
  )
  await expect(drawer.getByTestId('apk-preview')).toContainText('com.callschat.demo')
  await expect(drawer.getByLabel('Version name')).toHaveValue('1.6.0')
  await expect(drawer.getByLabel('Version code')).toHaveValue('21')
  await expect(drawer.getByLabel('Minimum Android version')).toHaveValue('Android 8.0+')
  await drawer.getByLabel('Release notes').fill('Demo build')
  await expectNoSidewaysScroll(page)

  await drawer.getByRole('button', { name: 'Upload and save' }).click()
  await expect(page.getByText(/is uploaded and is now the live download/)).toBeVisible()
  await expect(drawer).toBeHidden()
  await expect(page.getByTestId('release-stat-personal')).toContainText('v1.6.0')

  expect(puts).toHaveLength(1)
  expect(puts[0]?.headers()['authorization']).toBeUndefined()
  expect(puts[0]?.headers()['content-type']).toBe(
    'application/vnd.android.package-archive',
  )
  const body = commits
    .find((request) => !request.url().includes('/presign'))
    ?.postDataJSON() as Record<string, unknown>
  expect(body).toMatchObject({
    appType: 'PERSONAL',
    appName: 'CallsChat Demo',
    packageName: 'com.callschat.demo',
    versionName: '1.6.0',
    versionCode: 21,
    releaseNotes: 'Demo build',
    setAsLatest: true,
  })
  expect(String(body['sha256Checksum'])).toMatch(/^[0-9a-f]{64}$/)
})

test('a duplicate version fails on its field before any bytes move', async ({
  page,
}) => {
  const puts = capture(page, 'PUT', '/releases/')
  await open(page)
  const drawer = await openUpload(page)
  await drawer.getByLabel('APK file').setInputFiles(APK)
  await expect(drawer.getByLabel('Version code')).toHaveValue('21')
  await drawer.getByLabel('Version name').fill('1.3.0')
  await drawer.getByRole('button', { name: 'Upload and save' }).click()
  await expect(drawer.getByText('This version name is already used')).toBeVisible()
  expect(puts).toHaveLength(0)
})

test('warns when the code is not above the live build, or the package looks like the other app', async ({
  page,
}) => {
  await open(page)
  const drawer = await openUpload(page)
  await drawer.getByLabel('APK file').setInputFiles(APK)
  await expect(drawer.getByLabel('Version code')).toHaveValue('21')
  await drawer.getByLabel('Version code').fill('14')
  await expect(drawer.getByTestId('upload-warnings')).toContainText(
    'lower or equal code',
  )
  await drawer.getByRole('radio', { name: 'CallsChat Business' }).click()
  await expect(drawer.getByTestId('upload-warnings')).toContainText(
    'does not look like CallsChat Business',
  )
})

test('a failed save keeps the upload, and Retry saving does not upload again', async ({
  page,
}) => {
  const puts = capture(page, 'PUT', '/releases/')
  await open(page)
  const drawer = await openUpload(page)
  await drawer.getByLabel('APK file').setInputFiles(APK)
  await expect(drawer.getByLabel('Version code')).toHaveValue('21')
  await page.evaluate(() =>
    globalThis.__mockAppReleases?.rejectNext(
      'commit',
      'INTERNAL_ERROR',
      'Database unavailable.',
    ),
  )
  await drawer.getByRole('button', { name: 'Upload and save' }).click()
  await expect(drawer.getByText('Saved to storage, not yet released')).toBeVisible()
  await expect(drawer.getByLabel('Version name')).toBeDisabled()
  expect(puts).toHaveLength(1)

  await drawer.getByRole('button', { name: 'Retry saving' }).click()
  await expect(page.getByText(/v1\.6\.0 \(Code 21\) is uploaded/)).toBeVisible()
  expect(puts).toHaveLength(1)
})

test('APK_NOT_UPLOADED asks for a fresh upload', async ({ page }) => {
  await open(page)
  const drawer = await openUpload(page)
  await drawer.getByLabel('APK file').setInputFiles(APK)
  await expect(drawer.getByLabel('Version code')).toHaveValue('21')
  await page.evaluate(() =>
    globalThis.__mockAppReleases?.rejectNext('commit', 'APK_NOT_UPLOADED'),
  )
  await drawer.getByRole('button', { name: 'Upload and save' }).click()
  await expect(drawer.getByText(/upload didn't finish/)).toBeVisible()
  await expect(drawer.getByRole('button', { name: 'Upload and save' })).toBeVisible()
  await expect(drawer.getByLabel('Version name')).toBeEnabled()
})

test('Cancel stops the upload, and nothing is saved', async ({ page }) => {
  await open(page)
  const drawer = await openUpload(page)
  await drawer.getByLabel('APK file').setInputFiles(APK)
  await expect(drawer.getByLabel('Version code')).toHaveValue('21')
  await page.evaluate(() => globalThis.__mockAppReleases?.slowUploads(8000))
  await drawer.getByRole('button', { name: 'Upload and save' }).click()
  await expect(drawer.getByTestId('upload-progress')).toBeVisible()
  await drawer.getByRole('button', { name: 'Cancel upload' }).click()
  await expect(drawer.getByText('Upload cancelled. Nothing was saved.')).toBeVisible()
  /* Regression (AR2): the click must not land on the submit button that replaces it. */
  await expect(drawer.getByTestId('upload-progress')).toHaveCount(0)
  await expect(page.getByTestId('release-stat-personal')).toContainText('v1.3.0')
})

test('refuses a non-APK, and falls back to typing for an unreadable one', async ({
  page,
}) => {
  await open(page)
  const drawer = await openUpload(page)
  await drawer.getByLabel('APK file').setInputFiles('tests/e2e/files/notes.txt')
  await expect(drawer.getByText('Choose an .apk file.')).toBeVisible()

  /* 4 KB of 0x01: an .apk by name, not a zip inside. */
  await drawer.getByLabel('APK file').setInputFiles('tests/e2e/files/unreadable.apk')
  await expect(drawer.getByTestId('apk-preview')).toContainText('could not be read')
  await drawer.getByRole('button', { name: 'Upload and save' }).click()
  await expect(
    drawer.getByText('Enter the version name, for example 1.2.0.'),
  ).toBeVisible()
  await expect(
    drawer.getByText('Enter the version code, for example 12.'),
  ).toBeVisible()
})

/* ------------------------------------------------------------------ *
 * AR3 — row actions
 * ------------------------------------------------------------------ */

test('rolls back to an older build after a confirmation that names both versions', async ({
  page,
}) => {
  await open(page)
  await actions(page, 'CallsChat · v1.2.1 (Code 13)').click()
  await expect(page.getByRole('menuitem', { name: /Download APK/ })).toHaveAttribute(
    'href',
    /\/api\/v1\/app-releases\/download\/apk_seed_03$/,
  )
  await page.getByRole('menuitem', { name: 'Roll back to this build' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Roll back CallsChat to v1.2.1')).toBeVisible()
  await expect(dialog.getByText(/instead of v1\.3\.0 \(Code 14\)/)).toBeVisible()
  await expectNoSidewaysScroll(page)

  await dialog.getByRole('button', { name: 'Roll back' }).click()
  await expect(page.getByText(/is now the live download for CallsChat/)).toBeVisible()
  await expect(page.getByTestId('release-stat-personal')).toContainText('v1.2.1')
})

test('makes a newer draft live, and says it becomes Active', async ({ page }) => {
  await open(page)
  await actions(page, 'CallsChat · v1.4.0-beta.1 (Code 15)').click()
  /* Drafts are not served by the public route, so there is no download. */
  await expect(page.getByRole('menuitem', { name: /Download APK/ })).toHaveCount(0)
  await page.getByRole('menuitem', { name: 'Set as live download' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/becomes Active/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Make live' }).click()
  await expect(page.getByTestId('release-stat-personal')).toContainText('v1.4.0-beta.1')
})

test('a failed promote changes nothing and says why', async ({ page }) => {
  await open(page)
  await actions(page, 'CallsChat Business · v1.0.4 (Code 4)').click()
  await page.getByRole('menuitem', { name: 'Roll back to this build' }).click()
  await page.evaluate(() =>
    globalThis.__mockAppReleases?.rejectNext(
      'promote',
      'INTERNAL_ERROR',
      'Database unavailable.',
    ),
  )
  await page.getByRole('dialog').getByRole('button', { name: 'Roll back' }).click()
  await expect(page.getByText('Database unavailable.')).toBeVisible()
  await expect(page.getByTestId('release-stat-business')).toContainText('v1.1.0')
})

test('the live build’s status is locked, and an edit sends only what changed', async ({
  page,
}) => {
  const patches = capture(page, 'PATCH', '/admin/app-releases/')
  await open(page)
  await actions(page, 'CallsChat · v1.3.0 (Code 14)').click()
  await page.getByRole('menuitem', { name: 'Edit details and status' }).click()
  const drawer = page.getByRole('dialog', { name: /^Edit CallsChat/ })
  await expect(drawer.getByTestId('status-locked')).toBeVisible()
  await expect(drawer.getByRole('combobox')).toBeDisabled()
  await expect(
    drawer.getByText('Promote another version first before disabling this release.'),
  ).toBeVisible()
  await expect(drawer.getByRole('button', { name: 'Save changes' })).toBeDisabled()

  await drawer.getByLabel('Release notes').fill('Hotfix notes')
  await drawer.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText(/is updated\./)).toBeVisible()
  await expect(drawer).toBeHidden()
  expect(patches.map((request) => request.postDataJSON())).toEqual([
    { releaseNotes: 'Hotfix notes' },
  ])
})

test('re-enables a disabled build, and shows the server’s guard message', async ({
  page,
}) => {
  await open(page)
  await actions(page, 'CallsChat · v1.2.0 (Code 12)').click()
  await page.getByRole('menuitem', { name: 'Edit details and status' }).click()
  const drawer = page.getByRole('dialog', { name: /^Edit CallsChat/ })
  await drawer.getByRole('combobox').click()
  await page.getByRole('option', { name: 'Active' }).click()

  await page.evaluate(() =>
    globalThis.__mockAppReleases?.rejectNext('update', 'CANNOT_DISABLE_LATEST_RELEASE'),
  )
  await drawer.getByRole('button', { name: 'Save changes' }).click()
  await expect(drawer.getByRole('alert')).toContainText('This is the live build.')

  await drawer.getByRole('button', { name: 'Save changes' }).click()
  await expect(drawer).toBeHidden()
  await actions(page, 'CallsChat · v1.2.0 (Code 12)').click()
  await expect(page.getByRole('menuitem', { name: /Download APK/ })).toBeVisible()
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

test('axe finds nothing on the page, the upload drawer, the edit drawer or the dialog', async ({
  page,
}) => {
  await open(page)
  expect(await axeViolations(page)).toEqual([])

  const drawer = await openUpload(page)
  await drawer.getByLabel('APK file').setInputFiles(APK)
  await drawer.getByLabel('Version code').fill('14')
  await expect(drawer.getByTestId('upload-warnings')).toBeVisible()
  await expect(drawer).toHaveCSS('opacity', '1')
  expect(await axeViolations(page, '[role="dialog"]')).toEqual([])
  /* The form has input, so closing asks first. */
  page.once('dialog', (confirm) => void confirm.accept())
  await drawer.getByRole('button', { name: 'Close' }).last().click()
  await expect(drawer).toBeHidden()

  await actions(page, 'CallsChat · v1.3.0 (Code 14)').click()
  await page.getByRole('menuitem', { name: 'Edit details and status' }).click()
  const edit = page.getByRole('dialog', { name: /^Edit CallsChat/ })
  await expect(edit).toHaveCSS('opacity', '1')
  expect(await axeViolations(page, '[role="dialog"]')).toEqual([])
  await edit.getByRole('button', { name: 'Cancel' }).click()
  await expect(edit).toBeHidden()

  await actions(page, 'CallsChat · v1.2.1 (Code 13)').click()
  await page.getByRole('menuitem', { name: 'Roll back to this build' }).click()
  const confirm = page.getByRole('dialog')
  await expect(confirm).toHaveCSS('opacity', '1')
  expect(await axeViolations(page, '[role="dialog"]')).toEqual([])
})
