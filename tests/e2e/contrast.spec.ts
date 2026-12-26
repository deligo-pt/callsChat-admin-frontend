import { expect, test, type Locator, type Page } from '@playwright/test'
import axe from 'axe-core'

import {
  ACCOUNTS,
  seedHostFixtures,
  seedLedgerHistory,
  seedLiveFixtures,
  seedWalletFixtures,
  signIn,
} from './fixtures'

/**
 * Colour contrast, checked in a real browser.
 *
 * The component-level a11y tests disable axe's `color-contrast` rule because
 * jsdom has no canvas and cannot compute it (see `tests/a11y.ts`). That left
 * contrast unverified everywhere — and a `tailwind-merge` misconfiguration
 * then stripped the text colour off every small button, rendering the primary
 * action near-black on a blue fill at roughly 3.3:1. Nothing failed.
 *
 * This closes that gap for the shipped surfaces.
 */

/**
 * Colour-contrast violations, optionally scoped to one subtree.
 *
 * ⚠️ **Pass a `selector` whenever the subject is a dialog.** Without one axe
 * scans the whole document, which for an open dialog means scanning the page
 * *behind* it as well — and that page is full of the known `foreground-subtle`
 * debt below. The `KNOWN_*` filters exist to tolerate that, but they match on a
 * colour resolved from `target[0]`, and for some nodes that resolves to the
 * wrong element, so the exclusion leaks and the dialog gets blamed for prose it
 * does not own. B5 hit exactly that: the announcement editor failed at
 * wide-1920 and nowhere else, on three nodes that turned out to be queue rows
 * showing through.
 *
 * Scoping is also simply more honest — a test named for the editor should fail
 * only for the editor.
 */
async function contrastViolations(page: Page, selector?: string) {
  // `axe.source` is the library as a string — no filesystem access needed.
  await page.addScriptTag({ content: axe.source })
  return page.evaluate(async (scope) => {
    const results = await (
      window as unknown as {
        axe: {
          run: (
            ctx: Document | Element,
            opts: unknown,
          ) => Promise<{
            violations: Array<{
              id: string
              nodes: Array<{ html: string; target: unknown[] }>
            }>
          }>
        }
      }
    ).axe.run((scope ? document.querySelector(scope) : document) ?? document, {
      runOnly: { type: 'rule', values: ['color-contrast'] },
      resultTypes: ['violations'],
    })
    return results.violations.flatMap((v) =>
      v.nodes.map((n) => {
        const el = document.querySelector(n.target[0] as string)
        return {
          html: n.html,
          color: el ? getComputedStyle(el).color : 'unknown',
        }
      }),
    )
  }, selector)
}

/*
 * `--color-foreground-subtle` (#91949d) resolves to 3.07:1 on white, below the
 * 4.5:1 AA floor for normal text. It is pre-existing design-system debt, not
 * part of the button fix, and changing it repaints every muted label in the
 * app — so it is excluded here BY COMPUTED COLOUR and reported rather than
 * silently corrected. Any violation in a different colour still fails.
 */
const KNOWN_SUBTLE_TOKEN = 'rgb(145, 148, 157)'

/*
 * `--color-danger` (red-500, #fe4b18) used as TEXT resolves to 3.35:1 on the
 * page ground — below the 4.5:1 AA floor. Found by the V5 pass, on the shared
 * `ConfirmActionDialog`'s validation message: *"A reason of at least 10
 * characters is required."*
 *
 * ⚠️ **Pre-existing, app-wide, and not this module's to fix.** The same
 * `text-danger` prose appears on the login form's two field errors, the account
 * security page, four settings editors, the user create/edit forms and every
 * required-field asterisk in the panel — roughly fifteen surfaces. `tokens.css`
 * already documents red-500 as unfit behind white text and deliberately keeps
 * `--color-danger` for dots, borders and icons, which is why B5 introduced
 * `--color-danger-strong` for button fills rather than darkening the base. Prose
 * needs the same treatment with `--color-danger-foreground` (red-800, 6.07:1),
 * and doing it repaints every validation message in the product.
 *
 * So it is excluded here BY COMPUTED COLOUR and reported (plan.md O16), exactly
 * as the subtle token above is. Any violation in a different colour still fails.
 */
const KNOWN_DANGER_TEXT_TOKEN = 'rgb(254, 75, 24)'

test('the user directory has no contrast violations beyond known token debt', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/users')
  await expect(page.getByRole('button', { name: 'Add user' })).toBeVisible()

  await settled(page)
  const unexpected = (await contrastViolations(page)).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('the primary action reads as white on the brand fill', async ({ page }) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/users')

  const button = page.getByRole('button', { name: 'Add user' })
  await button.waitFor()

  /*
   * Asserted as computed colour rather than a class name: the bug was that the
   * class was silently dropped during merging, so only what the browser
   * actually resolved proves anything.
   */
  const style = await button.evaluate((el) => {
    const cs = getComputedStyle(el)
    return { color: cs.color, background: cs.backgroundColor }
  })
  expect(style.color).toBe('rgb(255, 255, 255)')
  expect(style.background).toBe('rgb(37, 99, 235)')
})

test('the staff surfaces have no contrast violations beyond known token debt', async ({
  page,
}) => {
  /*
   * Phase A5. The staff module introduced a status vocabulary of its own —
   * `locked` for a deleted account is a tone no other screen uses — plus a
   * permission grid of small muted prose. Neither was covered by the user
   * directory's pass.
   *
   * `hideDeleted=false`, so the `locked` badge is actually on screen: it is the
   * one tone this check exists for and it is hidden by default.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/staff?hideDeleted=false')
  /*
   * Waits on a ROW, not on the word "Deleted" — that substring-matches the
   * "Hide deleted" checkbox label in the filter bar, which is on screen before
   * the list has loaded, so the check would have run against an empty table.
   */
  await expect(page.getByText('Probe Temp', { exact: true })).toBeVisible()

  await settled(page)
  const unexpected = (await contrastViolations(page)).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('the staff record and its permission grid have no contrast violations', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/staff/stf_sarah')
  await expect(
    page.getByRole('heading', { name: 'Sarah Connor', level: 1 }),
  ).toBeVisible()

  await settled(page)
  const unexpected = (await contrastViolations(page)).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('every staff status badge is legible on its own background', async ({ page }) => {
  /*
   * Measured on the badge's own computed colours rather than through axe,
   * because axe reports a violation per node and these four tones are the
   * thing being checked — a regression in one of them should name which.
   *
   * Contrast is computed here rather than asserted against fixed strings: the
   * tokens may legitimately be retuned, and what must not change is that the
   * result stays readable.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/staff?hideDeleted=false')
  /* A row, not the word "Deleted" — see the note above. */
  await expect(page.getByText('Probe Temp', { exact: true })).toBeVisible()

  const measured = await page.evaluate(() => {
    function parse(value: string): [number, number, number] {
      const [r = 0, g = 0, b = 0] = value.match(/\d+(\.\d+)?/g)!.map(Number)
      return [r, g, b]
    }
    function luminance([r, g, b]: [number, number, number]) {
      const channel = (raw: number) => {
        const c = raw / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    }
    /** The nearest ancestor that actually paints, so the ratio is real. */
    function background(element: Element): [number, number, number] {
      for (let node: Element | null = element; node; node = node.parentElement) {
        const value = getComputedStyle(node).backgroundColor
        const alpha = value.match(/[\d.]+/g)?.[3]
        if (value !== 'transparent' && alpha !== '0') return parse(value)
      }
      return [255, 255, 255]
    }

    /*
     * A plain loop over the live NodeList. Spreading it into an array and
     * calling `.find` returned nothing here — the evaluated function is
     * transpiled before it reaches the page, and the spread does not survive
     * that intact.
     */
    function findBadge(label: string): Element | null {
      for (const element of document.querySelectorAll('span, div')) {
        if (element.children.length > 0) continue
        if (element.textContent?.trim() === label) return element
      }
      return null
    }

    const results: Array<{ label: string; ratio: number }> = []
    for (const label of ['Active', 'Suspended', 'Banned', 'Deleted']) {
      const badge = findBadge(label)
      if (!badge) {
        results.push({ label, ratio: -1 })
        continue
      }
      const foreground = luminance(parse(getComputedStyle(badge).color))
      const behind = luminance(background(badge))
      const [lighter, darker] =
        foreground > behind ? [foreground, behind] : [behind, foreground]
      results.push({ label, ratio: (lighter! + 0.05) / (darker! + 0.05) })
    }
    return results
  })

  expect(measured.map((entry) => entry.label)).toEqual([
    'Active',
    'Suspended',
    'Banned',
    'Deleted',
  ])
  for (const { label, ratio } of measured) {
    // AA for normal text. Badge text is small, so the 3:1 large-text floor does not apply.
    expect(ratio, `${label} badge contrast`).toBeGreaterThanOrEqual(4.5)
  }
})

test('the feedback surfaces have no contrast violations beyond known token debt', async ({
  page,
}) => {
  /*
   * Phase F5. This module adds **two** badge domains no other screen uses —
   * `feedback` (six tones, including `primary` for IN_PROGRESS and `danger`
   * for REOPENED) and `feedbackPriority` (four) — plus the stats strip's
   * numbers on a `primary-soft` fill when pressed, and the attachment rows'
   * `text-danger` warning on `surface-muted`. None of that was covered by the
   * user or staff passes.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/feedback')
  await expect(page.getByText('Audio cuts out during group call')).toBeVisible()

  await settled(page)
  const unexpected = (await contrastViolations(page)).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('the hostile ticket has no contrast violations', async ({ page }) => {
  /*
   * `fb_hostile` is the worst content the module renders, and the only place
   * `text-danger` prose appears — the "unsafe link, not opened" line on three
   * attachment rows.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/feedback/fb_hostile')
  await expect(
    page.getByRole('heading', { level: 1, name: /Payment failed/ }),
  ).toBeVisible()

  await settled(page)
  const unexpected = (await contrastViolations(page)).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('every feedback status and priority badge is legible on its own background', async ({
  page,
}) => {
  /*
   * Measured per badge rather than through axe, because these ten tones are
   * the thing being checked — a regression in one of them should name which,
   * not report "a violation on the page".
   *
   * All six statuses are on screen at once via the stats strip; the four
   * priorities need the queue's rows, which carry a spread of them.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/feedback')
  await expect(page.getByText('Audio cuts out during group call')).toBeVisible()

  const ratios = await page.evaluate(() => {
    function luminance(rgb: string): number {
      const [r, g, b] = (rgb.match(/\d+/g) ?? ['0', '0', '0']).map(Number) as [
        number,
        number,
        number,
      ]
      const channel = (value: number) => {
        const c = value / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    }

    /* Walk up for the nearest ancestor that actually paints a background. */
    function painted(el: Element): string {
      let node: Element | null = el
      while (node) {
        const bg = getComputedStyle(node).backgroundColor
        if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg
        node = node.parentElement
      }
      return 'rgb(255, 255, 255)'
    }

    /*
     * A badge is an uppercase overline that paints **its own** background.
     * Selecting on the typography alone also matched the date picker's "Filed
     * (UTC)" label — muted text on the page ground, which is the known
     * `foreground-subtle` token debt and not a badge at all.
     */
    const badges = Array.from(
      document.querySelectorAll('span.text-overline.uppercase'),
    ).filter((el) => {
      const own = getComputedStyle(el).backgroundColor
      const painted = own && own !== 'rgba(0, 0, 0, 0)' && own !== 'transparent'
      return painted && (el.textContent ?? '').trim().length > 0
    })

    return badges.map((el) => {
      const fg = luminance(getComputedStyle(el).color)
      const bg = luminance(painted(el))
      const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)
      return { label: (el.textContent ?? '').trim(), ratio }
    })
  })

  expect(ratios.length).toBeGreaterThan(0)
  for (const badge of ratios) {
    /* 4.5:1 — these are small uppercase text, so the AA floor for normal text. */
    expect(
      badge.ratio,
      `${badge.label} at ${badge.ratio.toFixed(2)}:1`,
    ).toBeGreaterThan(4.5)
  }
})

/**
 * Wait until nothing on the page is still changing colour.
 *
 * ⚠️ **A contrast scan is only meaningful on a settled page**, and every test
 * in this file used to scan the moment some text became visible. Two things
 * move after that on a settings screen:
 *
 * 1. Every editable control is disabled until `AuthProvider` resolves
 *    `GET /admin/auth/me`, which lands *after* the record query — and a
 *    disabled control is painted in different colours than an enabled one.
 * 2. The platform and app switches carry `transition-colors`. A scan landing
 *    mid-transition reads an **interpolated** background belonging to neither
 *    state, and axe computes a ratio against a colour the design system never
 *    defines.
 *
 * `getAnimations()` covers CSS transitions as well as animations, so waiting
 * for all of them to stop is the precise condition rather than a sleep.
 *
 * ⚠️ Added 2026-10-08 after this test failed **once** at mobile-360 in a
 * three-spec, three-viewport run, and then refused to reproduce — it passes
 * alone, and a rerun of the identical command came back 244/244. So this is a
 * **precaution against a real raciness**, not a verified fix for that failure:
 * I could not capture the violation body, and the cause is unproven. What is
 * certain is that scanning an unsettled page is wrong, and that `AppTypeSwitch`
 * made it likelier by introducing the largest colour jump on the screen
 * (transparent to `bg-primary`) next to the toggle that was already there.
 */
async function settled(page: Page, gatedControl?: Locator): Promise<void> {
  /*
   * ⚠️ `gatedControl` is opt-in, and deliberately not a built-in lookup.
   *
   * My first version always waited for a "Save changes" button. That is the
   * right signal on a settings screen — `SettingsCard` only renders the save
   * row once `canEdit` is true — but those buttons do not exist on the
   * verification queue, the announcements editor, or the feedback surfaces this
   * helper is now called from, so an unconditional wait fails everywhere else.
   * An `if (count())` guard would be worse than useless: a control that has not
   * rendered yet counts zero, so the wait would skip exactly when it is needed.
   *
   * So callers that know their screen is auth-gated pass the control; the rest
   * get the animation wait, which is universal.
   */
  if (gatedControl) await expect(gatedControl).toBeVisible()

  /*
   * A looping animation never finishes — the dashboard's "Live" pulse runs for
   * as long as the page is open — so only animations that end are waited for.
   */
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== 'running' ||
          animation.effect?.getTiming().iterations === Infinity,
      ),
  )
}

test('the bootstrap screen has no contrast violations beyond known token debt', async ({
  page,
}) => {
  /*
   * Phase B5. This module adds two danger-toned surfaces nothing had measured:
   * the **unsafe-URL warning** under a field — `text-danger-foreground` prose
   * on the card ground — and the flagged **version tag**, which is
   * `warning`-toned text on `warning-soft`. The F5 pass caught a real 2.9:1
   * failure in exactly this shape, so it is checked here rather than assumed.
   *
   * The seeded Android record carries both: a `javascript:` store URL and a
   * non-SemVer blocked version.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/settings/bootstrap')
  await expect(page.getByText('Release policy')).toBeVisible()
  await settled(page, page.getByRole('button', { name: 'Save changes' }).first())

  const unexpected = (await contrastViolations(page)).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('the LIVE NOW banner is legible when the product is down', async ({ page }) => {
  /*
   * The one surface an operator reads during an incident, and the only place
   * this module paints a `destructive` alert.
   *
   * Driven through the UI rather than by calling the API and reloading: the
   * mock's bootstrap records are in-memory, so a reload re-seeds them and the
   * banner never appears. Turning the switch on the way an operator would is
   * also the only path that proves the banner follows the switch.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/settings/bootstrap')
  await expect(page.getByText('Release policy')).toBeVisible()

  await page.getByLabel('Maintenance mode').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/reason/i).fill('Contrast check, restored immediately.')
  await dialog.getByRole('button', { name: /Turn on maintenance mode/ }).click()

  await expect(page.getByText(/clients are affected right now/)).toBeVisible()

  await settled(page)
  const unexpected = (await contrastViolations(page)).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])

  /* Off again — one click, no dialog — so the next test inherits a healthy product. */
  await page.getByLabel('Maintenance mode').click()
  await expect(page.getByText(/clients are affected right now/)).toHaveCount(0)
})

test('the confirmation dialog for a dangerous switch is legible', async ({ page }) => {
  /*
   * A portal, so no page-level sweep has ever measured it — the same gap F5
   * found on the feedback module's status dialog.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/settings/bootstrap')
  await expect(page.getByText('Release policy')).toBeVisible()

  await page.getByLabel('Maintenance mode').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  /*
   * ⚠️ Wait for the open animation to finish before measuring.
   *
   * The dialog fades and scales in, and axe blends a partially transparent
   * element with whatever is behind it — which produced three failures that
   * all vanished once it settled. A contrast suite that reports phantom
   * defects is worse than one that reports none, because the next person
   * learns to disbelieve it.
   */
  await expect(dialog).toHaveCSS('opacity', '1')

  await settled(page)
  const unexpected = (await contrastViolations(page)).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('the verification queue has no contrast violations beyond known token debt', async ({
  page,
}) => {
  /*
   * Phase V5. This module adds the `verification` badge domain — five values
   * across three tones — plus two surfaces nothing had measured: the
   * **zero-document warning badge** in the Documents column, which is
   * `warning`-toned text on `warning-soft`, and the **filter notice** strip,
   * which is muted prose on `surface-muted` with emphasised spans inside it.
   *
   * Opened at `?status=ALL` so every tone is painted at once; the default view
   * shows only the pending ones.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/verifications?status=ALL')
  await expect(page.getByText('DeliGo').first()).toBeVisible()

  await settled(page)
  const unexpected = (await contrastViolations(page)).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('the application, with every warning painted, has no contrast violations', async ({
  page,
}) => {
  /*
   * The rejected identity record is the worst case this module renders: the
   * §3.6 "no explanation was recorded" warning, a reason code, the
   * zero-evidence notice and an audit disclosure, all `warning`- or
   * `danger`-toned on soft fills. The F5 pass caught a real 2.9:1 failure in
   * exactly this shape, so it is measured rather than assumed.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/verifications/cmulfjl62000301r33hha40xj')
  await expect(page.getByText(/No explanation was recorded/)).toBeVisible()

  await settled(page)
  const unexpected = (await contrastViolations(page)).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('the open document viewer has no contrast violations', async ({ page }) => {
  /*
   * The viewer's own chrome — the header's audit line and the size/type caption
   * over `surface-sunken`, a fill no other dialog in the panel sits on.
   *
   * ⚠️ Opening a document is an audited act even here: the mock records the
   * view, and against the live service this would write a `VIEWED_DOCUMENT` row.
   * That is why the panel states it, and why this test opens exactly one.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/verifications/cmulfjl62000201r33hha40xi')
  await page.getByRole('button', { name: /^View/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()

  await settled(page)
  const unexpected = (await contrastViolations(page)).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('the reject dialog has no contrast violations, including its error state', async ({
  page,
}) => {
  /*
   * The richest form in the module, and the only place `text-danger` marks a
   * required field beside a `danger`-variant confirm button.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/verifications/cmu04s71l003701oi3wvzvbdp')
  await page.getByRole('button', { name: /^Reject/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()

  /* Confirm with nothing filled in, to paint the validation message. */
  await page.getByRole('button', { name: 'Reject', exact: true }).last().click()
  await expect(page.getByRole('alert')).toBeVisible()

  await settled(page)
  const unexpected = (await contrastViolations(page)).filter(
    (node) =>
      node.color !== KNOWN_SUBTLE_TOKEN && node.color !== KNOWN_DANGER_TEXT_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('every verification status tone is legible on its own background', async ({
  page,
}) => {
  /*
   * Measured per badge rather than through axe, so a regression names which tone
   * broke instead of reporting "a violation on the page".
   *
   * ⚠️ **Three of the five values are on screen, which covers all three tones.**
   * The live service holds no `REVOKED` or `PENDING_REVIEW` row, and the mock
   * deliberately mirrors the live distribution (plan.md §7, V2) rather than
   * inventing rows to make a test look thorough. Contrast is a property of the
   * tone, not the label: `PENDING` is the `warning` tone that `PENDING_REVIEW`
   * shares, and `REJECTED` is the `danger` tone that `REVOKED` shares. So every
   * colour pair this domain can paint IS measured here — but if a future value
   * introduces a fourth tone, this test will not know about it.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/verifications?status=ALL')
  await expect(page.getByText('DeliGo').first()).toBeVisible()

  const ratios = await page.evaluate(() => {
    function luminance(rgb: string): number {
      const [r, g, b] = (rgb.match(/\d+/g) ?? ['0', '0', '0']).map(Number) as [
        number,
        number,
        number,
      ]
      const channel = (value: number) => {
        const c = value / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    }

    function painted(el: Element): string {
      let node: Element | null = el
      while (node) {
        const bg = getComputedStyle(node).backgroundColor
        if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg
        node = node.parentElement
      }
      return 'rgb(255, 255, 255)'
    }

    const badges = Array.from(
      document.querySelectorAll('span.text-overline.uppercase'),
    ).filter((el) => {
      const own = getComputedStyle(el).backgroundColor
      const isPainted = own && own !== 'rgba(0, 0, 0, 0)' && own !== 'transparent'
      return isPainted && (el.textContent ?? '').trim().length > 0
    })

    return badges.map((el) => {
      const fg = luminance(getComputedStyle(el).color)
      const bg = luminance(painted(el))
      const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)
      return { label: (el.textContent ?? '').trim(), ratio }
    })
  })

  expect(ratios.length).toBeGreaterThan(0)

  /* All three tones must actually be present, or this measured nothing. */
  const labels = ratios.map((badge) => badge.label.toLowerCase())
  expect(labels.some((label) => label.includes('pending'))).toBe(true)
  expect(labels.some((label) => label.includes('approved'))).toBe(true)
  expect(labels.some((label) => label.includes('rejected'))).toBe(true)

  for (const badge of ratios) {
    expect(
      badge.ratio,
      `${badge.label} at ${badge.ratio.toFixed(2)}:1`,
    ).toBeGreaterThan(4.5)
  }
})

test('the announcements queue has no contrast violations beyond known token debt', async ({
  page,
}) => {
  /*
   * Phase B5. This module introduced **two new tone maps at once** —
   * `announcement` (where `DRAFT` is the only `neutral` lifecycle state in the
   * panel, and `ARCHIVED` borrows `locked`) and `announcementPriority` (four
   * tones chosen to match what `broadcast.md` §5.2 renders on the phone). The
   * stats strip also uses `primary` for Pinned, which is not a status tone and
   * appears nowhere else as a tile.
   *
   * Nothing in the user, staff or verification passes covered any of that.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/announcements')
  await expect(page.getByRole('button', { name: /new announcement/i })).toBeVisible()
  /* A row, so the badges are actually painted rather than skeletons. */
  await expect(page.getByText('Important Security Update')).toBeVisible()

  await settled(page)
  const unexpected = (await contrastViolations(page)).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('the announcement editor has no contrast violations beyond known token debt', async ({
  page,
}) => {
  /*
   * The richest form in the module: two text fields with live character counts,
   * two selects, two optional CTA inputs with their own hints, a file control
   * and a switch — all muted prose, which is where contrast debt hides.
   *
   * ⚠️ `KNOWN_DANGER_TEXT_TOKEN` is permitted here and nowhere else in this
   * file so far. The editor renders `FormField` errors in `text-danger`, which
   * is the same app-wide prose debt documented above (plan.md O16) — roughly
   * fifteen surfaces, `tokens.css` already flags the token, and fixing it
   * repaints every validation message in the product. Excluded by computed
   * colour, so a violation in any other colour still fails.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/announcements')
  await page.getByRole('button', { name: /new announcement/i }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel(/headline/i)).toBeVisible()

  const unexpected = (
    await contrastViolations(page, '[data-slot="dialog-content"]')
  ).filter(
    (node) =>
      node.color !== KNOWN_SUBTLE_TOKEN && node.color !== KNOWN_DANGER_TEXT_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('the publish confirmation is legible, since it is the last thing read before a broadcast', async ({
  page,
}) => {
  /*
   * ⚠️ Measured directly rather than through axe, because this one sentence is
   * the entire guard between an operator and an irreversible broadcast to every
   * user on the platform. If it is the one thing on screen that is hard to
   * read, the confirmation is theatre.
   *
   * The contrast ratio is computed rather than compared against a fixed string:
   * the tone may legitimately be retuned, and what must not change is that it
   * stays readable.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/announcements')
  await page.getByRole('button', { name: /new announcement/i }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/headline/i).fill('A perfectly ordinary headline')
  await dialog.getByLabel(/^body/i).fill('Ordinary body copy.')
  await dialog.getByRole('button', { name: /publish now/i }).click()

  const warning = dialog.getByText(/publish to every matching user now/i)
  await expect(warning).toBeVisible()

  const ratio = await warning.evaluate((node) => {
    function parse(value: string): [number, number, number] {
      const [r = 0, g = 0, b = 0] = value.match(/\d+(\.\d+)?/g)!.map(Number)
      return [r, g, b]
    }
    function luminance([r, g, b]: [number, number, number]) {
      const channel = (raw: number) => {
        const c = raw / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    }
    /** The nearest ancestor that actually paints, so the ratio is real. */
    function background(element: Element): [number, number, number] {
      for (let n: Element | null = element; n; n = n.parentElement) {
        const value = getComputedStyle(n).backgroundColor
        const alpha = value.match(/[\d.]+/g)?.[3]
        if (value !== 'transparent' && alpha !== '0') return parse(value)
      }
      return [255, 255, 255]
    }

    const element = node as HTMLElement
    const fg = luminance(parse(getComputedStyle(element).color))
    const bg = luminance(background(element))
    const [light, dark] = fg > bg ? [fg, bg] : [bg, fg]
    return (light! + 0.05) / (dark! + 0.05)
  })

  /* AA for normal-size text. */
  expect(ratio).toBeGreaterThanOrEqual(4.5)
})

/* ------------------------------------------------------------------ *
 * Host applications and the live-host roster — phase H7
 * ------------------------------------------------------------------ */

test('the host queue has no contrast violations beyond known token debt', async ({
  page,
}) => {
  /*
   * ⚠️ Scanned **seeded**, although the live queue is empty on every
   * environment. An empty state is four greys and an illustration; the six-tile
   * stats strip, the status badges and the table are where contrast can
   * actually fail, and none of them render without rows.
   */
  await seedHostFixtures(page)
  await signIn(page)
  await page.goto('/host-applications')
  await expect(page.getByText('Alice Johnson')).toBeVisible()

  await settled(page)
  const violations = await contrastViolations(page)
  expect(
    violations.filter(
      (v) => v.color !== KNOWN_SUBTLE_TOKEN && v.color !== KNOWN_DANGER_TEXT_TOKEN,
    ),
  ).toEqual([])
})

test('the application drawer is legible on the hostile record', async ({ page }) => {
  await seedHostFixtures(page)
  await signIn(page)
  await page.goto('/host-applications')
  await page.getByText('No display name').click()

  const drawer = page.getByRole('dialog')
  await expect(
    drawer.getByRole('heading', { name: 'Application', exact: true }),
  ).toBeVisible()

  await settled(page)
  /* Scoped — see the note on `contrastViolations`; the queue shows through. */
  const violations = await contrastViolations(page, '[role="dialog"]')
  expect(
    violations.filter(
      (v) => v.color !== KNOWN_SUBTLE_TOKEN && v.color !== KNOWN_DANGER_TEXT_TOKEN,
    ),
  ).toEqual([])
})

test('the approve confirmation is legible, since it is irreversible', async ({
  page,
}) => {
  /*
   * The last thing an operator reads before creating a live host profile that
   * this panel cannot undo. Its `severity="critical"` styling is the one place
   * in this module that paints danger colours on a filled surface.
   */
  await seedHostFixtures(page)
  await signIn(page)
  await page.goto('/host-applications')
  await page.getByText('Alice Johnson').click()
  await page.getByRole('button', { name: 'Approve' }).click()

  const dialog = page.getByRole('dialog', { name: 'Approve this application' })
  await expect(dialog.getByText(/no way to un-approve/)).toBeVisible()

  await settled(page)
  const violations = await contrastViolations(page, '[role="dialog"]')
  expect(
    violations.filter(
      (v) => v.color !== KNOWN_SUBTLE_TOKEN && v.color !== KNOWN_DANGER_TEXT_TOKEN,
    ),
  ).toEqual([])
})

test('the roster has no contrast violations, suspension reason included', async ({
  page,
}) => {
  await seedHostFixtures(page)
  await signIn(page)
  await page.goto('/hosts')
  await expect(page.getByText('Alex Rivers')).toBeVisible()
  await expect(page.getByText(/Repeated copyright infringement/)).toBeVisible()

  await settled(page)
  const violations = await contrastViolations(page)
  expect(
    violations.filter(
      (v) => v.color !== KNOWN_SUBTLE_TOKEN && v.color !== KNOWN_DANGER_TEXT_TOKEN,
    ),
  ).toEqual([])
})

test('every host status badge is legible on its own background', async ({ page }) => {
  /*
   * ⚠️ Measured per badge rather than through axe, exactly as the feedback and
   * verification tones are: a badge painting its own tinted fill is the case
   * axe resolves against the wrong ancestor, and ACTIVE / SUSPENDED are the
   * two states an operator scans a roster for.
   *
   * Both are on screen at once — the seed holds one active host and one
   * suspended one, which is the minimum that makes this test mean anything.
   */
  await seedHostFixtures(page)
  await signIn(page)
  await page.goto('/hosts')
  await expect(page.getByText('Alex Rivers')).toBeVisible()
  await settled(page)

  const ratios = await page.evaluate(() => {
    function luminance(rgb: string): number {
      const [r, g, b] = (rgb.match(/\d+/g) ?? ['0', '0', '0']).map(Number) as [
        number,
        number,
        number,
      ]
      const channel = (value: number) => {
        const c = value / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    }

    function painted(el: Element): string {
      let node: Element | null = el
      while (node) {
        const bg = getComputedStyle(node).backgroundColor
        if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg
        node = node.parentElement
      }
      return 'rgb(255, 255, 255)'
    }

    const badges = Array.from(
      document.querySelectorAll('span.text-overline.uppercase'),
    ).filter((el) => {
      const own = getComputedStyle(el).backgroundColor
      const fills = own && own !== 'rgba(0, 0, 0, 0)' && own !== 'transparent'
      return fills && (el.textContent ?? '').trim().length > 0
    })

    return badges.map((el) => {
      const fg = luminance(getComputedStyle(el).color)
      const bg = luminance(painted(el))
      return {
        label: (el.textContent ?? '').trim(),
        ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
      }
    })
  })

  expect(ratios.length).toBeGreaterThan(0)
  for (const badge of ratios) {
    expect(
      badge.ratio,
      `${badge.label} at ${badge.ratio.toFixed(2)}:1`,
    ).toBeGreaterThan(4.5)
  }
})

/* ------------------------------------------------------------------ *
 * Diamond Wallet & Creator Economy — phase W8
 * ------------------------------------------------------------------ */

const DEBT = (v: { color: string }) =>
  v.color !== KNOWN_SUBTLE_TOKEN && v.color !== KNOWN_DANGER_TEXT_TOKEN

test('the top-up queue has no contrast violations beyond known token debt', async ({
  page,
}) => {
  /*
   * ⚠️ Scanned **seeded**, although the live queue is empty. An empty state is
   * four greys and an illustration; the method badges, the status tones and
   * the money figures are where contrast can actually fail, and none of them
   * render without rows.
   */
  await seedWalletFixtures(page)
  await signIn(page)
  await page.goto('/diamonds/top-ups')
  await expect(page.getByText('Rakibul Khan')).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page)).filter(DEBT)).toEqual([])
})

test('the payment drawer is legible on the hostile record', async ({ page }) => {
  await seedWalletFixtures(page)
  await signIn(page)
  await page.goto('/diamonds/top-ups')
  await page.getByText('No account details').click()

  const drawer = page.getByRole('dialog')
  await expect(
    drawer.getByRole('heading', { name: 'Payment', exact: true }),
  ).toBeVisible()

  await settled(page)
  /* Scoped — the queue shows through; see the note on `contrastViolations`. */
  expect((await contrastViolations(page, '[role="dialog"]')).filter(DEBT)).toEqual([])
})

test('the approve confirmation is legible, since it moves money', async ({ page }) => {
  await seedWalletFixtures(page)
  await signIn(page)
  await page.goto('/diamonds/top-ups')
  await page.getByText('Rakibul Khan').click()
  await page.getByRole('button', { name: 'Approve' }).click()

  const dialog = page.getByRole('dialog', { name: /approve this payment/i })
  await expect(dialog.getByText(/no way to un-approve/)).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page, '[role="dialog"]')).filter(DEBT)).toEqual([])
})

test('the price list and its editor have no contrast violations', async ({ page }) => {
  await seedWalletFixtures(page)
  await signIn(page)
  await page.goto('/diamonds/packages')
  await expect(page.getByText('Starter Pack')).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page)).filter(DEBT)).toEqual([])

  await page.getByRole('button', { name: 'Edit Starter Pack' }).click()
  const dialog = page.getByRole('dialog', { name: /edit package/i })
  await expect(dialog.getByLabel(/Sort order/)).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page, '[role="dialog"]')).filter(DEBT)).toEqual([])
})

test('the creator earnings group on the roster is legible', async ({ page }) => {
  /*
   * ⚠️ Three money figures, a percentage and a live badge were added to a row
   * that already carried four columns (phase W6). The "in flight" warning tone
   * and the "Live now" danger badge are the two new colours.
   */
  await seedHostFixtures(page)
  await signIn(page)
  await page.goto('/hosts')
  await expect(page.getByText('Alex Rivers')).toBeVisible()
  await expect(page.getByText('4,000 diamonds waiting for payout')).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page)).filter(DEBT)).toEqual([])
})

test('every top-up status and method badge is legible on its own background', async ({
  page,
}) => {
  /*
   * ⚠️ Measured per badge rather than through axe, as the feedback, host and
   * verification tones are: a badge painting its own tinted fill is the case
   * axe resolves against the wrong ancestor. The seed carries PENDING,
   * APPROVED and REJECTED, plus a manual and a gateway method.
   */
  await seedWalletFixtures(page)
  await signIn(page)
  await page.goto('/diamonds/top-ups')
  await expect(page.getByText('Rakibul Khan')).toBeVisible()
  await settled(page)

  const ratios = await page.evaluate(() => {
    function luminance(rgb: string): number {
      const [r, g, b] = (rgb.match(/\d+/g) ?? ['0', '0', '0']).map(Number) as [
        number,
        number,
        number,
      ]
      const channel = (value: number) => {
        const c = value / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    }

    function painted(el: Element): string {
      let node: Element | null = el
      while (node) {
        const bg = getComputedStyle(node).backgroundColor
        if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg
        node = node.parentElement
      }
      return 'rgb(255, 255, 255)'
    }

    const badges = Array.from(
      document.querySelectorAll('span.text-overline.uppercase'),
    ).filter((el) => {
      const own = getComputedStyle(el).backgroundColor
      const fills = own && own !== 'rgba(0, 0, 0, 0)' && own !== 'transparent'
      return fills && (el.textContent ?? '').trim().length > 0
    })

    return badges.map((el) => {
      const fg = luminance(getComputedStyle(el).color)
      const bg = luminance(painted(el))
      return {
        label: (el.textContent ?? '').trim(),
        ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
      }
    })
  })

  expect(ratios.length).toBeGreaterThan(0)
  for (const badge of ratios) {
    expect(
      badge.ratio,
      `${badge.label} at ${badge.ratio.toFixed(2)}:1`,
    ).toBeGreaterThan(4.5)
  }
})

/*
 * Phase G6 — the gift & emoji catalog and the gift ledger.
 *
 * ⚠️ In local mock mode every catalog thumbnail renders the "Unsafe asset URL"
 * warning (the API base is not `https:`), so that warning's tone is measured
 * on every row here — it is what an operator sees whenever an asset is
 * refused, not only in development.
 */

test('the gift catalog and its editor have no contrast violations', async ({
  page,
}) => {
  await signIn(page)
  await page.goto('/gift-catalog')
  await expect(page.getByRole('heading', { name: 'Popular Gifts' })).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page)).filter(DEBT)).toEqual([])

  /* The editor carries the free-gift price warning, the one new tone in G3. */
  await page.getByRole('button', { name: 'Actions for Heart Icon' }).click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  await expect(page.getByRole('dialog', { name: 'Edit gift' })).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page, '[role="dialog"]')).filter(DEBT)).toEqual([])
})

test('emoji packs and the bulk dialog have no contrast violations', async ({
  page,
}) => {
  await signIn(page)
  await page.goto('/emoji-packs')
  await expect(page.getByRole('heading', { name: 'Official Emojis' })).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page)).filter(DEBT)).toEqual([])

  await page.getByRole('button', { name: 'Actions for Official Emojis' }).click()
  await page.getByRole('menuitem', { name: 'Add several' }).click()
  await page
    .getByRole('dialog', { name: 'Add several emojis' })
    .getByLabel('Emoji files')
    .setInputFiles(['tests/e2e/files/party_face.json', 'tests/e2e/files/sleepy.json'])
  await expect(page.getByLabel('Shortcode for sleepy.json')).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page, '[role="dialog"]')).filter(DEBT)).toEqual([])
})

test('the gift ledger has no contrast violations, filter chip included', async ({
  page,
}) => {
  await signIn(page)
  await page.goto('/diamonds/transactions?contextId=cmvph9tft00kp01p68mid7a91')
  await expect(page.getByText('Room:')).toBeVisible()
  await expect(page.getByText('Chocolate Box (as sent)').first()).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page)).filter(DEBT)).toEqual([])
})

/*
 * The wallet transaction history (plan.md T6): the ledger with its chips,
 * one entry, the Finance tab history, and the drawer note for an approved
 * payment.
 */
test('the wallet ledger, filter chips included, has no contrast violations', async ({
  page,
}) => {
  await seedLedgerHistory(page)
  await signIn(page)
  await page.goto(
    '/diamonds/wallet-transactions?userId=usr_000001&type=ADMIN_ADJUSTMENT',
  )
  await expect(page.getByRole('button', { name: 'Remove Type filter' })).toBeVisible()
  await expect(page.getByText(/Goodwill credit/).first()).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page)).filter(DEBT)).toEqual([])
})

test('a wallet entry has no contrast violations', async ({ page }) => {
  await seedLedgerHistory(page)
  await signIn(page)
  await page.goto('/diamonds/wallet-transactions/cmvtx_hist_12')
  await expect(
    page.getByRole('heading', { name: 'Adjustment', level: 1 }),
  ).toBeVisible()
  await expect(page.getByText('Technical details')).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page)).filter(DEBT)).toEqual([])
})

test('the Finance tab wallet history and its pager have no contrast violations', async ({
  page,
}) => {
  await seedLedgerHistory(page)
  await signIn(page)
  await page.goto('/users/usr_000001?tab=finance&walletPage=2')
  const history = page.getByRole('region', { name: 'Wallet history' })
  await expect(history.getByText('Showing 6–10 of 12')).toBeVisible()

  await settled(page)
  expect(
    (
      await contrastViolations(
        page,
        'section[aria-labelledby="wallet-history-heading"]',
      )
    ).filter(DEBT),
  ).toEqual([])
})

test('the user row menu has no contrast violations', async ({ page }) => {
  await signIn(page)
  await page.goto('/users')
  await page
    .getByRole('button', { name: /^More for / })
    .first()
    .click()
  await expect(page.getByRole('menuitem', { name: 'Wallet history' })).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page, '[role="menu"]')).filter(DEBT)).toEqual([])
})

test('an approved payment’s wallet note is legible', async ({ page }) => {
  await seedWalletFixtures(page)
  await signIn(page)
  await page.goto('/diamonds/top-ups?status=APPROVED')
  await page.getByText('Nabila').first().click()
  const drawer = page.getByRole('dialog').filter({ hasText: 'How it was paid' })
  await expect(
    drawer.getByText('No wallet entry was found for this payment.'),
  ).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page, '[role="dialog"]')).filter(DEBT)).toEqual([])
})

/*
 * Live stream management (plan.md Live L7). The on-air badges pulse forever,
 * which `settled` would wait on indefinitely, so these run with reduced motion
 * — the badges carry `motion-reduce:animate-none` for exactly this.
 */
async function openLive(page: Page, path: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await seedLiveFixtures(page)
  await signIn(page)
  await page.goto(path)
}

test('the Live now list and its counters have no contrast violations', async ({
  page,
}) => {
  await openLive(page, '/live-streams')
  await expect(page.getByText('Friday Night Acoustic Stage').first()).toBeVisible()
  await expect(page.getByText('Platform-wide · today')).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page)).filter(DEBT)).toEqual([])
})

test('Past streams, with filter chips, have no contrast violations', async ({
  page,
}) => {
  await openLive(page, '/live-streams?tab=past&fromDate=2026-11-01&toDate=2026-11-01')
  await expect(page.getByText('7 past streams found.')).toBeAttached()

  await settled(page)
  expect((await contrastViolations(page)).filter(DEBT)).toEqual([])
})

test('a live room — stage, audience, money, log, Listen — is legible', async ({
  page,
}) => {
  await openLive(page, '/live-streams/lr_live_stage')
  await expect(page.getByRole('region', { name: 'Listen silently' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Moderation log' })).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page, 'main')).filter(DEBT)).toEqual([])
})

test('an ended room and its moderation log are legible', async ({ page }) => {
  await openLive(page, '/live-streams/cmvph9tft00kp01p68mid7a91')
  await expect(page.getByText(/This stream has ended/)).toBeVisible()

  await settled(page)
  expect((await contrastViolations(page, 'main')).filter(DEBT)).toEqual([])
})

test('every live moderation dialog is legible, terminate included', async ({
  page,
}) => {
  await openLive(page, '/live-streams/lr_live_stage')
  const actions = page.getByRole('group', { name: 'Moderation actions' })
  for (const [button, title] of [
    ['Warn', 'Warn the host'],
    ['Lockdown', 'Lock down the room'],
    ['Purge chat', 'Purge the chat'],
    ['Terminate', 'Terminate the stream'],
  ] as const) {
    await actions.getByRole('button', { name: button }).click()
    await expect(
      page.getByRole('dialog').getByRole('heading', { name: title }),
    ).toBeVisible()
    await settled(page)
    expect(
      (await contrastViolations(page, '[role="dialog"]')).filter(DEBT),
      title,
    ).toEqual([])
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
})

test('the seat menu and the stale-sweep dialog are legible', async ({ page }) => {
  await openLive(page, '/live-streams/lr_live_stage')
  await page
    .getByRole('region', { name: 'Stage', exact: true })
    .getByRole('button', { name: /^Actions for / })
    .first()
    .click()
  await expect(page.getByRole('menuitem', { name: 'Block' })).toBeVisible()
  await settled(page)
  expect((await contrastViolations(page, '[role="menu"]')).filter(DEBT)).toEqual([])
  await page.keyboard.press('Escape')

  await page.goto('/live-streams')
  await page.getByRole('button', { name: 'Run stale-stream sweep' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('0')
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
  await settled(page)
  expect((await contrastViolations(page, '[role="dialog"]')).filter(DEBT)).toEqual([])
})

test('the Listen confirmation and its error state are legible', async ({ page }) => {
  await openLive(page, '/live-streams/lr_live_stage')
  const panel = page.getByRole('region', { name: 'Listen silently' })
  await panel.getByRole('button', { name: 'Listen' }).click()
  await expect(page.getByRole('dialog')).toContainText('Nothing is recorded')
  await settled(page)
  expect((await contrastViolations(page, '[role="dialog"]')).filter(DEBT)).toEqual([])

  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Start listening' })
    .click()
  await expect(panel.getByRole('alert')).toBeVisible({ timeout: 20_000 })
  await settled(page)
  expect(
    (await contrastViolations(page, 'section[aria-label="Listen silently"]')).filter(
      DEBT,
    ),
  ).toEqual([])
})

/*
 * Host withdrawals (withdrawals plan W5/W6). The seed carries every status,
 * the name-mismatch and changed-account warnings (DJ Tanvir), and a pending
 * queue, so the urgent tile and the warning tone both paint.
 */

test('the withdrawals list, every status in view, has no contrast violations', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/withdrawals?status=ALL')
  await expect(page.getByRole('main').getByText('7 requests found.')).toBeAttached()
  await settled(page)
  expect((await contrastViolations(page)).filter(DEBT)).toEqual([])
})

test('a withdrawal with both payout warnings is legible', async ({ page }) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/withdrawals/cmwtanvirapproved000000001')
  await expect(page.getByText(/does not look like the host’s name/)).toBeVisible()
  await settled(page)
  expect((await contrastViolations(page)).filter(DEBT)).toEqual([])
})

test('the mark-as-paid and reject dialogs are legible, error states included', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/withdrawals/cmwtanvirapproved000000001')
  const main = page.getByRole('main')

  await main.getByRole('button', { name: 'Mark as paid' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('textbox', { name: /Transaction ID/ })).toBeVisible()
  await settled(page)
  expect((await contrastViolations(page, '[role="dialog"]')).filter(DEBT)).toEqual([])
  await dialog.getByRole('button', { name: 'Mark as paid' }).click()
  await expect(dialog).toBeVisible()
  await settled(page)
  expect((await contrastViolations(page, '[role="dialog"]')).filter(DEBT)).toEqual([])
  await page.keyboard.press('Escape')

  await main.getByRole('button', { name: 'Reject' }).click()
  await dialog.getByRole('button', { name: 'Reject and refund' }).click()
  await expect(dialog).toBeVisible()
  await settled(page)
  expect((await contrastViolations(page, '[role="dialog"]')).filter(DEBT)).toEqual([])
})

test('withdrawal settings and the switch-off confirmation are legible', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/withdrawals/settings')
  const main = page.getByRole('main')
  await expect(main.getByRole('textbox', { name: 'Minimum withdrawal' })).toHaveValue(
    '500',
  )
  await settled(page)
  expect((await contrastViolations(page)).filter(DEBT)).toEqual([])

  await main.getByRole('switch').click()
  await main.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('dialog')).toContainText('No host will be able')
  await settled(page)
  expect((await contrastViolations(page, '[role="dialog"]')).filter(DEBT)).toEqual([])
})

/**
 * Contrast of every text leaf inside a tinted fill (`*-soft`, the muted
 * surface), measured per element against the colour actually painted behind
 * it. axe misreads tinted fills, so badges, chips and tiles are checked this
 * way. Text in the known subtle token is left to the token-debt allowance.
 */
async function tintedTextRatios(
  page: Page,
): Promise<{ label: string; ratio: number }[]> {
  return page.evaluate(() => {
    function luminance(rgb: string): number {
      const [r, g, b] = (rgb.match(/\d+/g) ?? ['0', '0', '0']).map(Number) as [
        number,
        number,
        number,
      ]
      const channel = (value: number) => {
        const c = value / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    }
    function painted(el: Element): string {
      let node: Element | null = el
      while (node) {
        const bg = getComputedStyle(node).backgroundColor
        if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg
        node = node.parentElement
      }
      return 'rgb(255, 255, 255)'
    }
    const subtle = 'rgb(145, 148, 157)'
    /* Every leaf text span inside a tinted badge or KPI tile. */
    const fills = Array.from(
      document.querySelectorAll(
        'main [class*="-soft"], main [class*="bg-surface-muted"]',
      ),
    )
    const leaves = fills.flatMap((fill) =>
      Array.from(fill.querySelectorAll('span, p')).concat(
        fill.children.length ? [] : [fill],
      ),
    )
    return leaves
      .filter((el) => {
        const own = Array.from(el.childNodes).some(
          (n) => n.nodeType === 3 && (n.textContent ?? '').trim().length > 0,
        )
        return own && getComputedStyle(el).color !== subtle
      })
      .map((el) => {
        const fg = luminance(getComputedStyle(el).color)
        const bg = luminance(painted(el))
        return {
          label: (el.textContent ?? '').trim().slice(0, 40),
          ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
        }
      })
  })
}

test('every withdrawal badge and tile is legible on its own background', async ({
  page,
}) => {
  /* Measured per element, as the other tones are: axe misreads tinted fills. */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/withdrawals?status=ALL')
  await expect(page.getByRole('main').getByText('7 requests found.')).toBeAttached()
  await settled(page)

  const ratios = await tintedTextRatios(page)

  expect(ratios.length).toBeGreaterThan(0)
  for (const item of ratios) {
    expect(item.ratio, `${item.label} at ${item.ratio.toFixed(2)}:1`).toBeGreaterThan(
      4.5,
    )
  }
})

/* ------------------------------------------------------------------ *
 * Dashboard (DB6)
 *
 * New here: KPI cards with soft icon badges and change chips (success,
 * danger, neutral), the queue's count badges (warning-soft, neutral-soft), the
 * muted "no access" note, the economy and live split bars, and the chart's
 * axis labels. Replaces the old withdrawals-card check, whose card is gone.
 * ------------------------------------------------------------------ */

async function openDashboard(page: Page, busy: boolean): Promise<void> {
  if (busy) {
    await page.addInitScript(() => {
      sessionStorage.setItem('callschat.mocks.dashboard.seeded', '1')
      sessionStorage.setItem('callschat.mocks.live.seeded', '1')
    })
  }
  await signIn(page, ACCOUNTS.superAdmin)
  await expect(page.getByRole('region', { name: 'All time' })).toContainText(
    'Messages sent',
  )
  await expect(page.getByText('Waiting for review').first()).toBeVisible()
  await settled(page)
}

for (const busy of [false, true]) {
  const label = busy ? 'busy' : 'quiet'

  test(`the dashboard has no contrast violations beyond known token debt (${label})`, async ({
    page,
  }) => {
    await openDashboard(page, busy)
    expect((await contrastViolations(page, 'main')).filter(DEBT)).toEqual([])
  })

  test(`every dashboard chip, badge and tile is legible on its own fill (${label})`, async ({
    page,
  }) => {
    await openDashboard(page, busy)
    const ratios = await tintedTextRatios(page)
    expect(ratios.length).toBeGreaterThan(0)
    for (const item of ratios) {
      expect(item.ratio, `${item.label} at ${item.ratio.toFixed(2)}:1`).toBeGreaterThan(
        4.5,
      )
    }
  })
}

test('the dashboard’s “no access” and error notes are legible', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'callschat.mocks.dashboard.failing',
      JSON.stringify([
        ['rates', 403],
        ['trends', 500],
      ]),
    )
  })
  await signIn(page, ACCOUNTS.superAdmin)
  await expect(
    page.getByRole('region', { name: 'Activity' }).getByRole('alert'),
  ).toBeVisible({
    timeout: 15_000,
  })
  await expect(
    page.getByRole('region', { name: 'Economy' }).getByRole('status'),
  ).toBeVisible()
  await settled(page)
  expect((await contrastViolations(page, 'main')).filter(DEBT)).toEqual([])
  const ratios = await tintedTextRatios(page)
  for (const item of ratios) {
    expect(item.ratio, `${item.label} at ${item.ratio.toFixed(2)}:1`).toBeGreaterThan(
      4.5,
    )
  }
})

/* ------------------------------------------------------------------ *
 * Legal & policies (LG6)
 *
 * New on these screens: the `legal` status tones (DRAFT neutral, PUBLISHED as
 * "Active" in success, ARCHIVED locked), the amber "Upcoming" chip on a policy
 * card, the "things to check" chip, the Split / Write / Preview switch, and the
 * preview's own header band, with a primary-soft "Legal" chip on a muted
 * ground. Muted prose is everywhere, so the subtle-token debt is tolerated
 * exactly as above, and nothing else.
 * ------------------------------------------------------------------ */

const LEGAL_DRAFT_EDIT = '/legal/cmwlegalprivacy110000000001/edit'

test('the legal list has no contrast violations beyond known token debt', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/legal')
  await expect(page.getByText('Upcoming')).toBeVisible()
  await settled(page)
  const drafts = (await contrastViolations(page, 'main')).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(drafts).toEqual([])

  await page.getByRole('tab', { name: /^History/ }).click()
  await expect(page.getByText('Archived').first()).toBeVisible()
  await settled(page)
  const history = (await contrastViolations(page, 'main')).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(history).toEqual([])
})

test('the legal editor and its preview have no contrast violations beyond known token debt', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto(LEGAL_DRAFT_EDIT)
  const text = page.getByRole('textbox', { name: /Policy text/ })
  /* A duplicate heading, so the amber "things to check" chip is painted. */
  await text.fill('Intro.\n\n## Same\nOne.\n\n## Same\nTwo.')
  await expect(page.getByRole('button', { name: /thing to check/ })).toBeVisible()
  if ((page.viewportSize()?.width ?? 0) < 1280)
    await page.getByRole('button', { name: 'Preview', exact: true }).click()
  await expect(page.getByRole('article', { name: /^Preview of/ })).toBeVisible()
  await settled(page)
  const unexpected = (await contrastViolations(page, 'main')).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('the legal publish confirmation has no contrast violations', async ({ page }) => {
  /* The last thing read before an irreversible publish. */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto(LEGAL_DRAFT_EDIT)
  await page
    .getByRole('main')
    .getByRole('button', { name: /Publish/ })
    .click()
  await expect(page.getByRole('dialog')).toContainText('v1.1.0 (new)')
  await settled(page)
  const unexpected = (
    await contrastViolations(page, '[data-slot="dialog-content"]')
  ).filter((node) => node.color !== KNOWN_SUBTLE_TOKEN)
  expect(unexpected).toEqual([])
})

test('the legal new-version setup and a published version have no contrast violations beyond known token debt', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/legal/new?type=PRIVACY_POLICY&from=cmwlegalprivacy100000000001')
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible()
  await settled(page)
  const setup = (await contrastViolations(page, 'main')).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(setup).toEqual([])

  await page.goto('/legal/cmwlegalprivacy100000000001')
  await expect(page.getByText('Changes since v0.9.0')).toBeVisible()
  await settled(page)
  const published = (await contrastViolations(page, 'main')).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(published).toEqual([])
})

/* ------------------------------------------------------------------ *
 * Rate limiting & OTP (plan.md RL3)
 * ------------------------------------------------------------------ */

test('the rate-limit page, with every warning painted, has no contrast violations', async ({
  page,
}) => {
  /*
   * The warnings are `warning-foreground` on `warning-soft`, the shape the F5
   * pass caught at 2.9:1 elsewhere — so they are painted, then measured.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/settings/rate-limiting')
  await page.getByLabel('Resend cooldown').fill('600')
  await page.getByLabel('Codes per phone').fill('11')
  await page.getByLabel('General API limit').fill('30')
  await page.getByLabel('Sign-in limit', { exact: true }).fill('3')
  await expect(page.getByText(/can never be reached/)).toBeVisible()
  await expect(page.getByText(/raises SMS cost exposure/)).toBeVisible()
  await settled(page)

  const unexpected = (await contrastViolations(page)).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('the lockout confirmation is legible, since it can lock admins out', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/settings/rate-limiting')
  await page.getByLabel('General API limit').fill('30')
  await page
    .locator('form')
    .filter({ has: page.getByRole('heading', { name: 'API traffic limits' }) })
    .getByRole('button', { name: 'Save changes' })
    .click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Tighten API traffic limits')).toBeVisible()
  /* Measured once the fade-in ends, or axe blends it with the page behind. */
  await expect(dialog).toHaveCSS('opacity', '1')
  await settled(page)

  const unexpected = (await contrastViolations(page, '[role="dialog"]')).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

/* ------------------------------------------------------------------ *
 * App Releases (plan.md AR4)
 * ------------------------------------------------------------------ */

test('the App Releases page, with its LIVE pills and status badges, has no contrast violations', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/app-releases')
  await expect(page.getByTestId('release-stat-personal')).toContainText('v1.3.0')
  await settled(page)

  const unexpected = (await contrastViolations(page)).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('the upload drawer, with its warnings painted, is legible', async ({ page }) => {
  /*
   * The warnings are `warning-foreground` on `warning-soft` — the shape the F5
   * pass caught at 2.9:1 elsewhere — so they are painted, then measured.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/app-releases')
  await page.getByRole('button', { name: 'Upload new APK' }).click()
  const drawer = page.getByRole('dialog', { name: 'Upload new APK' })
  await drawer
    .getByLabel('APK file')
    .setInputFiles('tests/e2e/files/CallsChat-demo-v1.6.0.apk')
  await expect(drawer.getByLabel('Version code')).toHaveValue('21')
  await drawer.getByLabel('Version code').fill('14')
  await drawer.getByRole('radio', { name: 'CallsChat Business' }).click()
  await expect(drawer.getByTestId('upload-warnings')).toBeVisible()
  await expect(drawer).toHaveCSS('opacity', '1')
  await settled(page)

  const unexpected = (await contrastViolations(page, '[role="dialog"]')).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

test('the rollback confirmation is legible, since it changes what every user installs', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/app-releases')
  await page
    .getByRole('button', { name: 'Actions for CallsChat · v1.2.1 (Code 13)' })
    .first()
    .click()
  await page.getByRole('menuitem', { name: 'Roll back to this build' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Roll back CallsChat to v1.2.1')).toBeVisible()
  /* Measured once the fade-in ends, or axe blends it with the page behind. */
  await expect(dialog).toHaveCSS('opacity', '1')
  await settled(page)

  const unexpected = (await contrastViolations(page, '[role="dialog"]')).filter(
    (node) => node.color !== KNOWN_SUBTLE_TOKEN,
  )
  expect(unexpected).toEqual([])
})

/* ------------------------------------------------------------------ *
 * Host approval (plan.md HA3)
 * ------------------------------------------------------------------ */

async function hostApprovalPage(page: Page) {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/settings/host-approval')
  await expect(
    page.getByRole('switch', { name: 'Require host application & approval' }),
  ).toBeVisible()
}

test('the Host approval section has no contrast violations, in both states', async ({
  page,
}) => {
  await hostApprovalPage(page)
  await settled(page)
  expect(
    (await contrastViolations(page)).filter(
      (node) => node.color !== KNOWN_SUBTLE_TOKEN,
    ),
  ).toEqual([])

  await page.evaluate(() =>
    globalThis.__mockLiveStream?.set({ requireHostApproval: false }),
  )
  await page.reload()
  await expect(page.getByTestId('host-approval-state')).toContainText('Open Live Mode')
  await settled(page)
  expect(
    (await contrastViolations(page)).filter(
      (node) => node.color !== KNOWN_SUBTLE_TOKEN,
    ),
  ).toEqual([])
})

test('both host approval confirmations are legible', async ({ page }) => {
  await hostApprovalPage(page)
  const toggle = page.getByRole('switch', {
    name: 'Require host application & approval',
  })

  for (const confirm of ['Turn off approval', 'Require approval']) {
    await toggle.click()
    const dialog = page.getByRole('dialog')
    /* Measured once the fade-in ends, or axe blends it with the page behind. */
    await expect(dialog).toHaveCSS('opacity', '1')
    await settled(page)
    expect(
      (await contrastViolations(page, '[role="dialog"]')).filter(
        (node) => node.color !== KNOWN_SUBTLE_TOKEN,
      ),
    ).toEqual([])
    await dialog.getByRole('button', { name: confirm }).click()
    await expect(dialog).toBeHidden()
  }
})

test('the Open Live Mode banner and the Auto-provisioned badge are legible', async ({
  page,
}) => {
  await hostApprovalPage(page)
  await page.evaluate(() => {
    globalThis.__mockHosts?.seed()
    globalThis.__mockLiveStream?.set({ requireHostApproval: false })
  })

  await page.goto('/host-applications')
  await expect(page.getByTestId('open-live-mode-banner')).toBeVisible()
  await settled(page)
  expect(
    (await contrastViolations(page, '[data-testid="open-live-mode-banner"]')).filter(
      (node) => node.color !== KNOWN_SUBTLE_TOKEN,
    ),
  ).toEqual([])

  await page.goto('/hosts')
  await expect(page.getByTestId('auto-provisioned-badge')).toHaveCount(1)
  await settled(page)
  expect(
    await contrastViolations(page, '[data-testid="auto-provisioned-badge"]'),
  ).toEqual([])
})

/* ------------------------------------------------------------------ *
 * Commission & fees (plan.md PF6)
 *
 * New here: the Current badge (success-soft), the split bar, the fee cards'
 * No rule / Active / Off badges, the override table's muted "Global" cells,
 * the revenue tiles' icon badges and the critical publish confirmation.
 * ------------------------------------------------------------------ */

const COMMISSION_TABS = [
  { tab: '', ready: 'current-rates' },
  { tab: '?tab=fees', ready: 'fee-rules' },
  { tab: '?tab=overrides', ready: 'overrides' },
  { tab: '?tab=history', ready: 'version-history' },
] as const

async function commissionPage(page: Page) {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/commission-fees?tab=overrides')
  await expect(page.getByTestId('overrides')).toBeVisible()
  await page.evaluate(() => {
    globalThis.__mockHosts?.seed()
    globalThis.__mockEconomy?.seedOverrides()
  })
}

test('every Commission & fees tab has no contrast violations beyond known token debt', async ({
  page,
}) => {
  await commissionPage(page)
  for (const { tab, ready } of COMMISSION_TABS) {
    await page.goto(`/commission-fees${tab}`)
    await expect(page.getByTestId(ready)).toBeVisible()
    await expect(page.getByRole('main').getByText('Loading')).toHaveCount(0)
    await settled(page)
    expect(
      (await contrastViolations(page, 'main')).filter(
        (node) => node.color !== KNOWN_SUBTLE_TOKEN,
      ),
      tab || 'rates',
    ).toEqual([])
  }
})

test('every Commission & fees badge and tile is legible on its own fill', async ({
  page,
}) => {
  /* axe misreads tinted fills, so they are measured per element. */
  await commissionPage(page)
  for (const { tab, ready } of COMMISSION_TABS) {
    await page.goto(`/commission-fees${tab}`)
    await expect(page.getByTestId(ready)).toBeVisible()
    await settled(page)
    for (const item of await tintedTextRatios(page)) {
      expect(
        item.ratio,
        `${tab || 'rates'}: ${item.label} at ${item.ratio.toFixed(2)}:1`,
      ).toBeGreaterThan(4.5)
    }
  }
})

test('the publish drawer and its critical confirmation are legible, errors included', async ({
  page,
}) => {
  /*
   * The field and reason errors are the shared `FormField` / confirm-dialog
   * `text-danger` prose, the app-wide debt above (plan.md O16).
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/commission-fees')
  await page.getByRole('button', { name: 'Publish new version' }).click()
  const drawer = page.getByRole('dialog', { name: 'New rates (version 3)' })
  await drawer.getByLabel('Host share').fill('80.555')
  await drawer.getByRole('button', { name: 'Review and publish' }).click()
  await expect(drawer.getByText('Use a number with at most 2 decimals.')).toBeVisible()
  await expect(drawer).toHaveCSS('opacity', '1')
  await settled(page)
  expect(
    (await contrastViolations(page, '[role="dialog"]')).filter(
      (node) =>
        node.color !== KNOWN_SUBTLE_TOKEN && node.color !== KNOWN_DANGER_TEXT_TOKEN,
    ),
  ).toEqual([])

  await drawer.getByLabel('Host share').fill('65')
  await drawer.getByRole('button', { name: 'Review and publish' }).click()
  const confirm = page.getByRole('dialog', { name: 'Publish version 3' })
  await confirm.getByLabel('Reason').fill('short')
  await confirm.getByRole('button', { name: 'Publish version 3' }).click()
  /* Measured once the fade-in ends, or axe blends it with the page behind. */
  await expect(confirm).toHaveCSS('opacity', '1')
  await settled(page)
  const confirmId = await confirm.getAttribute('id')
  expect(
    (
      await contrastViolations(page, confirmId ? `[id="${confirmId}"]` : undefined)
    ).filter(
      (node) =>
        node.color !== KNOWN_SUBTLE_TOKEN && node.color !== KNOWN_DANGER_TEXT_TOKEN,
    ),
  ).toEqual([])
})

/* ------------------------------------------------------------------ *
 * Users split (plan.md Part 2, U5)
 * ------------------------------------------------------------------ */

const usersDebt = (node: { color: string }) =>
  node.color !== KNOWN_SUBTLE_TOKEN && node.color !== KNOWN_DANGER_TEXT_TOKEN

test('the users tabs, full phone numbers and the Unverified chip are legible', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.superAdmin)
  /* Unverified phones only, so every row paints the warning chip. */
  await page.goto('/users?type=business&phoneVerified=false')
  await expect(page.getByText(/Showing 1–/)).toBeVisible()
  await expect(page.getByText('Unverified').first()).toBeVisible()
  await settled(page)
  expect((await contrastViolations(page, 'main')).filter(usersDebt)).toEqual([])

  await page.goto('/users?type=personal')
  await expect(page.getByText(/Showing 1–/)).toBeVisible()
  await settled(page)
  expect((await contrastViolations(page, 'main')).filter(usersDebt)).toEqual([])
})

test('a business record, its header phone and Business panel, is legible', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/users')
  await expect(page.getByText(/Showing 1–/)).toBeVisible()
  const id = await page.evaluate(async () => {
    /* A verified business, so the panel paints its Verified badge. */
    const response = await fetch('/api/v1/admin/users?accountType=BUSINESS&limit=100')
    const rows = (
      (await response.json()) as {
        data: { id: string; businessInfo?: { isVerified?: boolean } | null }[]
      }
    ).data
    return (rows.find((row) => row.businessInfo?.isVerified) ?? rows[0])!.id
  })
  await page.goto(`/users/${id}`)
  await expect(
    page.getByRole('heading', { name: 'Business', exact: true }),
  ).toBeVisible()
  await settled(page)
  expect((await contrastViolations(page, 'main')).filter(usersDebt)).toEqual([])
})

test('the users export confirmation is legible, since it warns about personal data', async ({
  page,
}) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/users?type=personal')
  await expect(page.getByText(/Showing 1–/)).toBeVisible()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Export personal users' })
  /* Measured once the fade-in ends, or axe blends it with the page behind. */
  await expect(dialog).toHaveCSS('opacity', '1')
  await settled(page)
  expect((await contrastViolations(page, '[role="dialog"]')).filter(usersDebt)).toEqual(
    [],
  )
})

/* ------------------------------------------------------------------ *
 * Clean delete (root plan.md D4)
 * ------------------------------------------------------------------ */

const cleanDeleteDebt = (node: { color: string }) =>
  node.color !== KNOWN_SUBTLE_TOKEN && node.color !== KNOWN_DANGER_TEXT_TOKEN

test('the Danger zone is legible, blocked and with warnings', async ({ page }) => {
  await signIn(page, ACCOUNTS.superAdmin)
  /* Blocked, with both warnings: every tone the tab can paint. */
  await page.goto('/users/usr_000005?tab=danger')
  await expect(page.getByText('Has permanent admin audit history')).toBeVisible()
  await settled(page)
  expect((await contrastViolations(page, 'main')).filter(cleanDeleteDebt)).toEqual([])

  await page.goto('/users/usr_000010?tab=danger')
  await expect(
    page.getByRole('button', { name: 'Delete account permanently' }),
  ).toBeVisible()
  await settled(page)
  expect((await contrastViolations(page, 'main')).filter(cleanDeleteDebt)).toEqual([])
})

test('the delete dialog is legible, errors and money box showing', async ({ page }) => {
  /*
   * `FormField`'s red error text is the app-wide `text-danger` debt (O16),
   * filtered as everywhere else.
   */
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/users/usr_000010?tab=danger')
  await page.getByRole('button', { name: 'Delete account permanently' }).click()
  const dialog = page.getByRole('dialog', { name: 'Permanently delete this account' })
  await dialog.getByRole('button', { name: 'Permanently delete' }).click()
  await expect(dialog.getByText('Write at least 5 characters.')).toBeVisible()
  await expect(dialog).toHaveCSS('opacity', '1')
  await settled(page)
  expect(
    (await contrastViolations(page, '[role="dialog"]')).filter(cleanDeleteDebt),
  ).toEqual([])
})

test('the clean delete summary is legible, failed files listed', async ({ page }) => {
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/users/usr_000007?tab=danger')
  await page.getByRole('button', { name: 'Delete account permanently' }).click()
  const dialog = page.getByRole('dialog', { name: 'Permanently delete this account' })
  await dialog.getByLabel('Reason').fill('QA cleanup of a test account')
  const box = dialog.getByLabel(/I understand this account still has diamonds/)
  if (await box.count()) await box.check()
  await dialog.getByLabel('Type the user ID to confirm').fill('usr_000007')
  await dialog.getByRole('button', { name: 'Permanently delete' }).click()
  const summary = page.getByRole('dialog', { name: 'Account deleted' })
  await expect(summary.getByText('Copy failed file keys')).toBeVisible()
  await expect(summary).toHaveCSS('opacity', '1')
  await settled(page)
  expect(
    (await contrastViolations(page, '[role="dialog"]')).filter(cleanDeleteDebt),
  ).toEqual([])
})

/* ------------------------------------------------------------------ *
 * Email (SMTP) settings (root plan.md M4)
 * ------------------------------------------------------------------ */

const smtpDebt = (node: { color: string }) =>
  node.color !== KNOWN_SUBTLE_TOKEN && node.color !== KNOWN_DANGER_TEXT_TOKEN

async function smtpPage(page: Page, seed?: 'DATABASE' | 'UNCONFIGURED') {
  if (seed) {
    await page.addInitScript((value) => {
      sessionStorage.setItem('mock.smtp.seed', value)
    }, seed)
  }
  await signIn(page, ACCOUNTS.superAdmin)
  await page.goto('/settings/email')
  await expect(page.getByTestId('smtp-badges')).toBeVisible()
}

test('the email page is legible in every starting state', async ({ page }) => {
  for (const seed of [undefined, 'DATABASE', 'UNCONFIGURED'] as const) {
    await smtpPage(page, seed)
    await settled(page)
    expect((await contrastViolations(page, 'main')).filter(smtpDebt)).toEqual([])
    await page.evaluate(() => {
      localStorage.removeItem('callschat.mock.smtp')
      sessionStorage.removeItem('mock.smtp.seed')
    })
  }
})

test('the test email results and the blocked reason are legible', async ({ page }) => {
  await smtpPage(page)
  const send = page.getByRole('button', { name: 'Send test email' })

  await send.click()
  await expect(page.getByTestId('smtp-test-delivered')).toBeVisible()
  await settled(page)
  expect((await contrastViolations(page, 'main')).filter(smtpDebt)).toEqual([])

  await page.locator('#toEmail').fill('qa@fail.example.com')
  await send.click()
  await expect(page.getByTestId('smtp-test-failed')).toBeVisible()
  await expect(page.getByTestId('smtp-diagnostics')).toContainText('Not delivered')
  await settled(page)
  expect((await contrastViolations(page, 'main')).filter(smtpDebt)).toEqual([])

  await page.getByLabel('Sender name').fill('Unsaved')
  await send.click()
  await expect(page.getByTestId('smtp-test-blocked')).toBeVisible()
  await settled(page)
  expect((await contrastViolations(page, 'main')).filter(smtpDebt)).toEqual([])
})

test('the email confirmation dialogs are legible', async ({ page }) => {
  await smtpPage(page, 'DATABASE')
  await page.getByRole('button', { name: 'Remove saved password' }).click()
  let dialog = page.getByRole('dialog', { name: 'Remove the saved password?' })
  await expect(dialog).toHaveCSS('opacity', '1')
  await settled(page)
  expect((await contrastViolations(page, '[role="dialog"]')).filter(smtpDebt)).toEqual(
    [],
  )
  await dialog.getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('switch', { name: 'Send emails' }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
  dialog = page.getByRole('dialog', { name: 'Turn email off?' })
  await expect(dialog).toHaveCSS('opacity', '1')
  await settled(page)
  expect((await contrastViolations(page, '[role="dialog"]')).filter(smtpDebt)).toEqual(
    [],
  )
})

test('the email page has no axe violations beyond contrast debt', async ({ page }) => {
  await smtpPage(page, 'DATABASE')
  await settled(page)
  await page.addScriptTag({ content: axe.source })
  const ids = await page.evaluate(async () => {
    const results = await (
      window as unknown as {
        axe: {
          run: (
            ctx: Element,
            opts: unknown,
          ) => Promise<{ violations: Array<{ id: string; nodes: unknown[] }> }>
        }
      }
    ).axe.run(document.querySelector('main')!, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
      rules: { 'color-contrast': { enabled: false } },
    })
    return results.violations.map((v) => `${v.id} (${v.nodes.length})`)
  })
  expect(ids).toEqual([])
})
