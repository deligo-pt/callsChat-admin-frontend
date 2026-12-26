import { PERMISSIONS, type Permission } from '@/auth/permissions'

import { ROUTES } from './routes'

/**
 * The System Settings sections, in the order they appear.
 *
 * Lives in `app/` beside the route table because two layers need it and they
 * are not allowed to import each other: `layouts/navigation.ts`, which renders
 * them as a sub-menu in the sidebar, and `features/settings/SettingsPage.tsx`,
 * which names the current one in the breadcrumb. Lint forbids a layout from
 * importing a feature, and one list is the only way the sidebar and the page
 * can never disagree about what exists.
 */
export interface SettingsSection {
  readonly value: string
  readonly label: string
  readonly to: string
  /**
   * One line under the page title, describing what this section controls.
   *
   * Per-section rather than one line for the whole area: with the heading now
   * naming the section, a generic "configuration that applies to every client"
   * beneath it described something the operator was not looking at.
   */
  readonly description: string
  /** Omitted where every admin who can see the page can see the section. */
  readonly permission?: Permission
  /**
   * Whether the section has actually been built.
   *
   * Same rule as the modules in `navigation.ts`: an entry that navigates to
   * nothing looks like a broken product rather than an unfinished one, and
   * gives an operator no way to tell the two apart. **Each phase flips its own
   * flag when it ships** — S3 chat and platform, S5 database, S6 SMS — never
   * before.
   */
  readonly shipped: boolean
  /**
   * Render at the full page width instead of the `max-w-3xl` reading column.
   *
   * Forms read better narrow; a six-column table does not — at 768px the last
   * columns are simply cut off.
   */
  readonly wide?: boolean
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  {
    value: 'general',
    label: 'General',
    to: ROUTES.settingsGeneral,
    description: 'Brand name and the support contacts every CallsChat client displays.',
    shipped: true,
  },
  {
    value: 'branding',
    label: 'Branding',
    to: ROUTES.settingsBranding,
    description: 'The logo shown on the sign-in screen and in the mobile app.',
    shipped: true,
  },
  {
    value: 'maintenance',
    label: 'Maintenance',
    to: ROUTES.settingsMaintenance,
    description: 'Take the product offline for users while work is in progress.',
    shipped: true,
  },
  {
    value: 'chat',
    label: 'Chat & media',
    to: ROUTES.settingsChat,
    description: 'Attachment size limit and the file types users may send.',
    shipped: true,
  },
  {
    value: 'platform',
    label: 'Platform',
    to: ROUTES.settingsPlatform,
    description: 'Languages, store links and the payment placeholder flags.',
    shipped: true,
  },
  /*
   * Added 2026-10-27 in W7, with `shipped: true` from the start: the two
   * fields save on arrival, so there is no read-only stage to hide.
   */
  {
    value: 'economy',
    label: 'Diamond economy',
    to: ROUTES.settingsEconomy,
    description:
      'The signup bonus and the floor on a creator moving earnings into their spending wallet.',
    shipped: true,
  },
  /* Added 2026-12-02 in HA1 (Host Approval Toggle). */
  {
    value: 'host-approval',
    label: 'Host approval',
    to: ROUTES.settingsHostApproval,
    description:
      'Whether users must be approved as hosts before going live, and the shortest a live session can be.',
    shipped: true,
  },
  /*
   * Added 2026-11-25 in RL0 with `shipped: false`, flipped in RL1 when the
   * two cards could save.
   */
  {
    value: 'rate-limiting',
    label: 'Rate limiting & OTP',
    to: ROUTES.settingsRateLimiting,
    description:
      'How hard the backend throttles one-time codes, sign-in attempts and API traffic.',
    shipped: true,
    /*
     * Full width so the two cards can sit side by side from `lg` — the page
     * fits a desktop screen with little or no scrolling.
     */
    wide: true,
  },
  {
    value: 'bootstrap',
    label: 'Mobile bootstrap',
    to: ROUTES.settingsBootstrap,
    description:
      'What the mobile app reads before it starts — maintenance, update policy and feature flags.',
    /*
     * ⚠️ Flipped to `true` in B2, when the cards became editable. It shipped
     * `false` through B1 on the rule every section follows: an operator who
     * found it in the sidebar would expect to edit it, and a read-only page
     * reads as broken rather than unfinished.
     *
     * The three switches that can stop the product are still read-only and
     * land in B3 — but the four safe cards save, which is what an operator
     * arriving from the sidebar can now actually do.
     */
    shipped: true,
    /*
     * Full width, unlike the other form sections.
     *
     * `form-column` is right for a single stack of fields, and this section is
     * several cards — one of the longest pages in the panel. At full width they
     * become two columns (`BootstrapTab`), which shortens the page.
     *
     * ⚠️ The original reason named the client preview card sitting beside the
     * release policy it reported on. That card was removed on 2026-09-30, so
     * the remaining reason is simply the length.
     *
     * ⚠️ Since 2026-10-06 this is also the **only** release-policy editor in
     * the panel: the Releases section was removed, because it wrote to a
     * record no mobile client reads.
     */
    wide: true,
  },
  {
    value: 'database',
    label: 'Database',
    to: ROUTES.settingsDatabase,
    description: 'Trigger a database backup and download previous ones.',
    permission: PERMISSIONS.settingsDatabase,
    shipped: true,
    wide: true,
  },
  /*
   * Root plan.md M0: added hidden; flipped in M2 when the page could save.
   */
  {
    value: 'email',
    label: 'Email (SMTP)',
    to: ROUTES.settingsEmail,
    description:
      'The mail server that sends recovery codes and admin verification emails.',
    permission: PERMISSIONS.settingsSmtp,
    shipped: true,
  },
  {
    value: 'sms',
    label: 'SMS gateway',
    to: ROUTES.settingsSms,
    description: 'The provider that delivers one-time codes to users.',
    permission: PERMISSIONS.settingsSms,
    shipped: false,
  },
]

/** The sections a given admin can actually reach today. */
export function visibleSettingsSections(
  can: (permission: Permission) => boolean,
): readonly SettingsSection[] {
  return SETTINGS_SECTIONS.filter(
    (section) => section.shipped && (!section.permission || can(section.permission)),
  )
}
