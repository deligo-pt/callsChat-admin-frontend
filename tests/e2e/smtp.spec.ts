import { expect, test, type Page } from '@playwright/test'

import { ACCOUNTS, expectNoSidewaysScroll, signIn } from './fixtures'

/**
 * Email (SMTP) settings — root plan.md M1+.
 *
 * Runs on the MSW mock, seeded like staging (ENV_FALLBACK). The other starting
 * states come from the `mock.smtp.seed` sessionStorage switch, set before the
 * app boots so the mock reads it on load.
 */

const PAGE = '/settings/email'

async function seedAs(page: Page, seed: 'DATABASE' | 'UNCONFIGURED') {
  await page.addInitScript((value) => {
    sessionStorage.setItem('mock.smtp.seed', value)
  }, seed)
}

async function openEmail(page: Page) {
  await page.goto(PAGE)
  await expect(page.getByTestId('smtp-badges')).toBeVisible()
}

test.describe('M1 — the read-only page', () => {
  test('a Super Admin sees where the settings come from and that email works', async ({
    page,
  }) => {
    await signIn(page)
    await openEmail(page)

    const badges = page.getByTestId('smtp-badges')
    await expect(badges).toContainText('Email on')
    await expect(badges).toContainText('Using server .env')
    await expect(page.getByTestId('smtp-ready')).toContainText('Ready to send')
    await expect(page.getByTestId('smtp-env')).toContainText(
      "Using the server's built-in settings",
    )

    await expect(page.getByLabel('Server (host)')).toHaveValue('smtp.gmail.com')
    await expect(page.locator('#port')).toHaveValue('587')
    await expect(
      page.getByRole('switch', { name: 'Use SSL/TLS (port 465)' }),
    ).not.toBeChecked()
    await expect(page.getByTestId('smtp-from-preview')).toHaveText(
      'CallsChat <no-reply@callschat.com>',
    )
    /* The password box starts empty; the .env password never reaches the page. */
    await expect(page.locator('#pass')).toHaveValue('')
    await expect(page.locator('body')).not.toContainText('envpassword')

    await expect(page.getByTestId('smtp-diagnostics')).toContainText(
      'No test email has been sent',
    )
    await expectNoSidewaysScroll(page)
  })

  test('saved settings show the last test result', async ({ page }) => {
    await seedAs(page, 'DATABASE')
    await signIn(page)
    await openEmail(page)

    await expect(page.getByTestId('smtp-badges')).toContainText('Saved in the panel')
    await expect(page.getByTestId('smtp-env')).toHaveCount(0)
    const diagnostics = page.getByTestId('smtp-diagnostics')
    await expect(diagnostics).toContainText('Delivered')
    await expect(diagnostics).toContainText(
      'Test email delivered to admin@callschat.com',
    )
  })

  test('nothing set up and email off says exactly what is missing', async ({
    page,
  }) => {
    await seedAs(page, 'UNCONFIGURED')
    await signIn(page)
    await openEmail(page)

    await expect(page.getByTestId('smtp-badges')).toContainText('Email off')
    await expect(page.getByTestId('smtp-badges')).toContainText('Not configured')
    const notReady = page.getByTestId('smtp-not-ready')
    await expect(notReady).toContainText('Email delivery is switched off.')
    await expect(notReady).toContainText('No mail server (host) is set.')
    await expect(notReady).toContainText('No password is saved.')
    await expect(page.getByTestId('smtp-off')).toContainText(
      'Recovery Email OTP and admin verification emails',
    )
    await expect(page.getByLabel('Server (host)')).toHaveValue('')
  })

  test('a failed load offers Try again and recovers', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('mock.smtp.failGet', '1'))
    await signIn(page)
    await page.goto(PAGE)
    await expect(page.getByText('Email settings could not be loaded')).toBeVisible()

    await page.evaluate(() => sessionStorage.removeItem('mock.smtp.failGet'))
    await page.getByRole('button', { name: /try again/i }).click()
    await expect(page.getByTestId('smtp-badges')).toBeVisible()
  })

  for (const [role, account] of [
    ['an Admin', ACCOUNTS.admin],
    ['a Moderator', ACCOUNTS.moderator],
  ] as const) {
    test(`${role} typing the URL gets the access-denied page and no settings`, async ({
      page,
    }) => {
      const requests: string[] = []
      page.on('request', (request) => {
        if (request.url().includes('/admin/settings/smtp')) requests.push(request.url())
      })
      await signIn(page, account)
      await page.goto(PAGE)
      await expect(page.getByText(/do not have access/i)).toBeVisible()
      await expect(page.getByLabel('Server (host)')).toHaveCount(0)
      expect(requests).toHaveLength(0)
    })
  }
})

/* ------------------------------------------------------------------ *
 * M2 — edit and save
 * ------------------------------------------------------------------ */

function patches(page: Page) {
  const seen: Record<string, unknown>[] = []
  page.on('request', (request) => {
    if (
      request.method() === 'PATCH' &&
      request.url().endsWith('/admin/settings/smtp')
    ) {
      seen.push(request.postDataJSON() as Record<string, unknown>)
    }
  })
  return seen
}

/**
 * The sidebar. Below 1024px it is a sheet behind the top bar's "Toggle
 * Sidebar" button (the redesign replaced the old "Open navigation" drawer).
 */
async function sideNav(page: Page) {
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByRole('button', { name: 'Toggle Sidebar' }).first().click()
    const sheet = page.getByRole('dialog')
    await expect(sheet).toBeVisible()
    return sheet
  }
  return page.locator('[data-slot="sidebar"]').first()
}

const passwordBox = (page: Page) => page.locator('#pass')
const save = (page: Page) => page.getByRole('button', { name: 'Save changes' }).click()
const saved = (page: Page) =>
  expect(page.getByText('Saved. The server is using these settings now.')).toBeVisible()

test.describe('M2 — edit and save', () => {
  test('the section is in the System Settings menu for a Super Admin', async ({
    page,
  }) => {
    await signIn(page)
    await page.goto('/settings/general')
    const nav = await sideNav(page)
    await nav.getByRole('link', { name: 'Email (SMTP)' }).click()
    await expect(page).toHaveURL(/\/settings\/email$/)
    await expect(
      page.getByRole('heading', { name: 'Email (SMTP)', level: 1 }),
    ).toBeVisible()
  })

  test('an Admin has no Email (SMTP) entry in the menu', async ({ page }) => {
    await signIn(page, ACCOUNTS.admin)
    await page.goto('/settings/general')
    await expect(page.getByRole('heading', { name: 'General', level: 1 })).toBeVisible()
    const nav = await sideNav(page)
    await expect(nav.getByRole('link', { name: 'General' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Database' })).toHaveCount(0)
    await expect(nav.getByRole('link', { name: 'Email (SMTP)' })).toHaveCount(0)
  })

  test('the first save from .env needs the password, then sends every field', async ({
    page,
  }) => {
    const sent = patches(page)
    await signIn(page)
    await openEmail(page)

    await page.getByLabel('Sender name').fill('CallsChat Security')
    await save(page)
    await expect(page.getByText(/The first save from the panel needs it/)).toBeVisible()
    await expect(passwordBox(page)).toHaveAttribute('aria-invalid', 'true')
    expect(sent).toHaveLength(0)

    await passwordBox(page).fill('abcdefghijklmnop')
    await save(page)
    await saved(page)
    expect(sent).toEqual([
      {
        isEnabled: true,
        host: 'smtp.gmail.com',
        port: 587,
        secure: false,
        user: 'no-reply@callschat.com',
        fromName: 'CallsChat Security',
        fromEmail: 'no-reply@callschat.com',
        pass: 'abcdefghijklmnop',
      },
    ])
    await expect(page.getByTestId('smtp-badges')).toContainText('Saved in the panel')
    await expect(passwordBox(page)).toHaveValue('')
    await expect(passwordBox(page)).toHaveAttribute('placeholder', /^•+mnop$/)
  })

  test('after that, only changed fields are sent, and the password only when typed', async ({
    page,
  }) => {
    await seedAs(page, 'DATABASE')
    const sent = patches(page)
    await signIn(page)
    await openEmail(page)

    await page.locator('#port').fill('465')
    await page.getByRole('switch', { name: 'Use SSL/TLS (port 465)' }).click()
    await save(page)
    await saved(page)
    expect(sent).toEqual([{ port: 465, secure: true }])

    await passwordBox(page).fill('  new-app-password  ')
    await save(page)
    await expect.poll(() => sent.length).toBe(2)
    expect(sent[1]).toEqual({ pass: 'new-app-password' })
  })

  test('clearing a text field sends null, and Discard puts everything back', async ({
    page,
  }) => {
    await seedAs(page, 'DATABASE')
    const sent = patches(page)
    await signIn(page)
    await openEmail(page)

    await page.getByLabel('Sender name').fill('')
    await expect(page.getByTestId('smtp-from-preview')).toHaveText(
      'no-reply@callschat.com',
    )
    await page.getByRole('button', { name: 'Discard' }).click()
    await expect(page.getByLabel('Sender name')).toHaveValue('CallsChat')
    expect(sent).toHaveLength(0)

    await page.getByLabel('Sender name').fill('')
    await save(page)
    await saved(page)
    expect(sent).toEqual([{ fromName: null }])
  })

  test('the form checks the rules before sending anything', async ({ page }) => {
    await seedAs(page, 'DATABASE')
    const sent = patches(page)
    await signIn(page)
    await openEmail(page)

    await page.getByLabel('Server (host)').fill('')
    await page.locator('#port').fill('70000')
    await page.getByLabel('Username').fill('')
    await page.getByLabel('Sender email').fill('not-an-email')
    await save(page)

    await expect(
      page.getByText('Enter the mail server, e.g. smtp.gmail.com.'),
    ).toBeVisible()
    await expect(page.getByText('Use a whole number from 1 to 65535.')).toBeVisible()
    await expect(
      page.getByText('Enter the username for the mail server.'),
    ).toBeVisible()
    await expect(page.getByText(/Enter a valid email address/)).toBeVisible()
    expect(sent).toHaveLength(0)

    /* The App Password rule applies to a Gmail server. */
    await page.getByLabel('Server (host)').fill('smtp.gmail.com')
    await passwordBox(page).fill('abcd efgh ijkl mnop')
    await save(page)
    await expect(
      page.getByText(/Google shows App Passwords in groups of four/),
    ).toBeVisible()
    expect(sent).toHaveLength(0)
  })

  test('a server 400 lands on its field', async ({ page }) => {
    await seedAs(page, 'DATABASE')
    await signIn(page)
    await openEmail(page)
    await page.evaluate(() => sessionStorage.setItem('mock.smtp.serverFieldError', '1'))

    await page.getByLabel('Sender name').fill('Anything')
    await save(page)
    await expect(page.getByText('The server rejected this host.')).toBeVisible()
    await expect(page.getByLabel('Server (host)')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
  })

  test('presets fill the form, and nothing is saved until Save', async ({ page }) => {
    await seedAs(page, 'DATABASE')
    const sent = patches(page)
    await signIn(page)
    await openEmail(page)

    await page.getByRole('button', { name: 'SendGrid' }).click()
    await expect(page.getByLabel('Server (host)')).toHaveValue('smtp.sendgrid.net')
    await expect(page.getByLabel('Username')).toHaveValue('apikey')
    await expect(page.getByTestId('smtp-preset-note')).toContainText('apikey')

    await page.getByRole('button', { name: 'Amazon SES' }).click()
    await page.getByLabel('AWS region').fill('eu-west-1')
    await expect(page.getByLabel('Server (host)')).toHaveValue(
      'email-smtp.eu-west-1.amazonaws.com',
    )

    await page.getByRole('button', { name: 'Custom SMTP' }).click()
    await page.locator('#port').fill('465')
    await expect(page.getByTestId('smtp-port-hint')).toContainText(
      'Port 465 normally uses SSL/TLS on',
    )
    await page.getByRole('switch', { name: 'Use SSL/TLS (port 465)' }).click()
    await expect(page.getByTestId('smtp-port-hint')).toHaveCount(0)
    expect(sent).toHaveLength(0)
  })

  test('turning email off asks first; Cancel sends nothing', async ({ page }) => {
    await seedAs(page, 'DATABASE')
    const sent = patches(page)
    await signIn(page)
    await openEmail(page)

    await page.getByRole('switch', { name: 'Send emails' }).click()
    await save(page)
    const dialog = page.getByRole('dialog', { name: 'Turn email off?' })
    await expect(dialog).toContainText('Disabling SMTP will block Recovery Email OTP')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toHaveCount(0)
    expect(sent).toHaveLength(0)

    await save(page)
    await page
      .getByRole('dialog', { name: 'Turn email off?' })
      .getByRole('button', { name: 'Turn email off' })
      .click()
    await saved(page)
    expect(sent).toEqual([{ isEnabled: false }])
    await expect(page.getByTestId('smtp-badges')).toContainText('Email off')
  })

  test('removing the saved password asks first and sends pass: null', async ({
    page,
  }) => {
    await seedAs(page, 'DATABASE')
    const sent = patches(page)
    await signIn(page)
    await openEmail(page)

    await page.getByRole('button', { name: 'Remove saved password' }).click()
    await page
      .getByRole('dialog', { name: 'Remove the saved password?' })
      .getByRole('button', { name: 'Remove password' })
      .click()
    await expect(page.getByText('Saved password removed.')).toBeVisible()
    expect(sent).toEqual([{ pass: null }])
    await expect(page.getByTestId('smtp-not-ready')).toContainText(
      'No password is saved.',
    )
    await expect(
      page.getByRole('button', { name: 'Remove saved password' }),
    ).toHaveCount(0)
  })

  test('there is no Remove password button while on .env', async ({ page }) => {
    await signIn(page)
    await openEmail(page)
    await expect(
      page.getByRole('button', { name: 'Remove saved password' }),
    ).toHaveCount(0)
  })

  test('leaving with unsaved edits asks first, and staying keeps them', async ({
    page,
  }) => {
    await seedAs(page, 'DATABASE')
    await signIn(page)
    await openEmail(page)
    await page.getByLabel('Sender name').fill('Changed')

    page.once('dialog', (dialog) => {
      expect(dialog.message()).toMatch(/unsaved changes/i)
      void dialog.dismiss()
    })
    await page.getByRole('link', { name: 'System settings', exact: true }).click()
    await expect(page).toHaveURL(/\/settings\/email$/)
    await expect(page.getByLabel('Sender name')).toHaveValue('Changed')
  })
})

/* ------------------------------------------------------------------ *
 * M3 — send a test email (run in M4: e2e only at the end)
 * ------------------------------------------------------------------ */

function tests(page: Page) {
  const seen: Record<string, unknown>[] = []
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      request.url().endsWith('/admin/settings/smtp/test')
    ) {
      seen.push(request.postDataJSON() as Record<string, unknown>)
    }
  })
  return seen
}

const sendTest = (page: Page) =>
  page.getByRole('button', { name: 'Send test email' }).click()

test.describe('M3 — send a test email', () => {
  test('a test goes to your own address by default and shows the delivery', async ({
    page,
  }) => {
    const sent = tests(page)
    await signIn(page)
    await openEmail(page)

    await expect(page.locator('#toEmail')).toHaveValue(ACCOUNTS.superAdmin)
    await page.getByLabel('Note (optional)').fill('Hello from QA')
    await expect(page.getByText('13 / 500')).toBeVisible()
    await sendTest(page)

    const delivered = page.getByTestId('smtp-test-delivered')
    await expect(delivered).toContainText(
      `Test email delivered to ${ACCOUNTS.superAdmin}`,
    )
    await expect(delivered).toContainText('smtp.gmail.com:587')
    await expect(delivered).toContainText('CallsChat <no-reply@callschat.com>')
    expect(sent).toEqual([{ toEmail: ACCOUNTS.superAdmin, message: 'Hello from QA' }])

    /* The server's own record, reloaded after the send. */
    const diagnostics = page.getByTestId('smtp-diagnostics')
    await expect(diagnostics).toContainText('Delivered')
    await expect(diagnostics).toContainText(
      `Test email delivered to ${ACCOUNTS.superAdmin}`,
    )
    await expectNoSidewaysScroll(page)
  })

  test('the address is checked before anything is sent', async ({ page }) => {
    const sent = tests(page)
    await signIn(page)
    await openEmail(page)

    await page.locator('#toEmail').fill('')
    await sendTest(page)
    await expect(
      page.getByText('Enter the email address to send the test to.'),
    ).toBeVisible()
    await page.locator('#toEmail').fill('not-an-email')
    await sendTest(page)
    await expect(page.getByText('Enter a valid email address.')).toBeVisible()
    await expect(page.locator('#toEmail')).toHaveAttribute('aria-invalid', 'true')
    expect(sent).toHaveLength(0)
  })

  test('a failed test shows the server reason, and the record turns red', async ({
    page,
  }) => {
    await signIn(page)
    await openEmail(page)

    await page.locator('#toEmail').fill('qa@fail.example.com')
    await sendTest(page)
    const failed = page.getByTestId('smtp-test-failed')
    await expect(failed).toContainText('The test email was not delivered')
    await expect(failed).toContainText('535-5.7.8 Username and Password not accepted')
    await expect(page.getByTestId('smtp-test-delivered')).toHaveCount(0)

    const diagnostics = page.getByTestId('smtp-diagnostics')
    await expect(diagnostics).toContainText('Not delivered')
    await expect(diagnostics.locator('p.bg-danger-soft')).toContainText('535-5.7.8')
  })

  test('unsaved edits block the test, and say why', async ({ page }) => {
    const sent = tests(page)
    await signIn(page)
    await openEmail(page)

    await page.getByLabel('Sender name').fill('Not saved yet')
    await sendTest(page)
    await expect(page.getByTestId('smtp-test-blocked')).toContainText(
      'Save or discard your changes first',
    )
    expect(sent).toHaveLength(0)

    await page.getByRole('button', { name: 'Discard' }).click()
    await sendTest(page)
    await expect(page.getByTestId('smtp-test-blocked')).toHaveCount(0)
    await expect(page.getByTestId('smtp-test-delivered')).toBeVisible()
    expect(sent).toHaveLength(1)
  })

  test('with email off or nothing set up, the test is blocked', async ({ page }) => {
    await seedAs(page, 'UNCONFIGURED')
    const sent = tests(page)
    await signIn(page)
    await openEmail(page)

    await sendTest(page)
    await expect(page.getByTestId('smtp-test-blocked')).toContainText(
      'Email is switched off. Turn it on and save before sending a test.',
    )
    expect(sent).toHaveLength(0)
  })

  test('with email on but no saved password, the test is blocked', async ({ page }) => {
    await seedAs(page, 'DATABASE')
    const sent = tests(page)
    await signIn(page)
    await openEmail(page)

    await page.getByRole('button', { name: 'Remove saved password' }).click()
    await page
      .getByRole('dialog', { name: 'Remove the saved password?' })
      .getByRole('button', { name: 'Remove password' })
      .click()
    await expect(page.getByText('Saved password removed.')).toBeVisible()
    await sendTest(page)
    await expect(page.getByTestId('smtp-test-blocked')).toContainText(
      "The mail server isn't fully set up yet",
    )
    expect(sent).toHaveLength(0)
  })
})

/* ------------------------------------------------------------------ *
 * M4 — keyboard only
 * ------------------------------------------------------------------ */

test.describe('M4 — keyboard only', () => {
  test('a change can be saved and a test sent without a mouse', async ({ page }) => {
    await seedAs(page, 'DATABASE')
    const saves = patches(page)
    const sent = tests(page)
    await signIn(page)
    await openEmail(page)

    await page.getByLabel('Sender name').focus()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('CallsChat Alerts')
    /* Tab forward to Save changes and press it. */
    const saveButton = page.getByRole('button', { name: 'Save changes' })
    for (
      let i = 0;
      i < 15 && !(await saveButton.evaluate((el) => el === document.activeElement));
      i++
    ) {
      await page.keyboard.press('Tab')
    }
    await expect(saveButton).toBeFocused()
    await page.keyboard.press('Enter')
    await saved(page)
    expect(saves).toEqual([{ fromName: 'CallsChat Alerts' }])

    /* Enter in the address box submits the test form. */
    await page.locator('#toEmail').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('smtp-test-delivered')).toBeVisible()
    expect(sent).toHaveLength(1)
  })

  test('the turn-off dialog works from the keyboard, Escape cancels', async ({
    page,
  }) => {
    await seedAs(page, 'DATABASE')
    const saves = patches(page)
    await signIn(page)
    await openEmail(page)

    await page.getByRole('switch', { name: 'Send emails' }).focus()
    await page.keyboard.press('Space')
    await expect(page.getByRole('switch', { name: 'Send emails' })).not.toBeChecked()
    await page.getByRole('button', { name: 'Save changes' }).focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Turn email off?' })
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(saves).toHaveLength(0)
  })
})
