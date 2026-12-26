import { announcementHandlers } from './announcements'
import { appReleaseHandlers } from './appReleases'
import { authHandlers } from './auth'
import { bootstrapHandlers } from './bootstrap'
import { catalogHandlers } from './catalog'
import { cleanDeleteHandlers } from './cleanDelete'
import { commissionHandlers } from './commission'
import { feedbackHandlers } from './feedback'
import { hostHandlers } from './hosts'
import { dashboardHandlers } from './dashboard'
import { legalHandlers } from './legal'
import { liveRoomHandlers } from './liveRooms'
import { resourceHandlers } from './resources'
import { searchHandlers } from './search'
import { settingsHandlers } from './settings'
import { smtpHandlers } from './smtp'
import { staffHandlers } from './staff'
import { verificationHandlers } from './verifications'
import { walletHandlers } from './wallet'
import { walletTransactionHandlers } from './walletTransactions'
import { withdrawalHandlers } from './withdrawals'

export const handlers = [
  ...authHandlers,
  ...bootstrapHandlers,
  ...searchHandlers,
  ...settingsHandlers,
  /* Email (SMTP) settings — root plan.md M0. */
  ...smtpHandlers,
  /*
   * Before `resourceHandlers`, which carries a catch-all for the unbuilt
   * modules — a later generic handler would otherwise swallow `/admin/staff`.
   */
  ...staffHandlers,
  /* Clean delete (root plan.md D0) — before the generic `/admin/users/:id` routes. */
  ...cleanDeleteHandlers,
  ...feedbackHandlers,
  ...verificationHandlers,
  ...walletHandlers,
  ...walletTransactionHandlers,
  /*
   * App Releases (plan.md AR0, AR2) — before the catalog, whose catch-all PUT
   * on the media host would otherwise swallow the APK uploads this module
   * records for its `APK_NOT_UPLOADED` check.
   */
  ...appReleaseHandlers,
  ...catalogHandlers,
  /*
   * Also before `resourceHandlers`, and for a sharper reason than the others:
   * the catch-all there would answer `GET /admin/announcements/:id` with a
   * plausible record, hiding the fact that the route does not exist at all
   * (plan.md §3.2).
   */
  ...announcementHandlers,
  /*
   * Also before `resourceHandlers`, by the same convention. There is no
   * wildcard in that file today that would swallow `/admin/live/*` — checked —
   * but the four handlers this module replaces DID live there, on the wrong
   * route (`/admin/host-applications`), and registering here keeps the real
   * routes in front of anything generic that is added later.
   */
  ...hostHandlers,
  /* Commission & fees (plan.md PF0) — `/admin/economy/*`; `GET /rates` stays in the dashboard mock. */
  ...commissionHandlers,
  /* Live rooms (plan.md L0) — also under `/admin/live/*`, also before the generic handlers. */
  ...liveRoomHandlers,
  /* Host withdrawals (plan.md W0) — `/stats` and `/settings` before any `/:id`. */
  ...withdrawalHandlers,
  /* Legal CMS (plan.md LG0) — real routes in front of anything generic. */
  ...legalHandlers,
  /* Before `resourceHandlers` too: its catch-all would answer `/admin/analytics`. */
  ...dashboardHandlers,
  ...resourceHandlers,
]
