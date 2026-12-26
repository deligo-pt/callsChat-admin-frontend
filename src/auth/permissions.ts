/**
 * Action-based permission keys, denied by default (plan.md §8).
 *
 * These exist so navigation and controls can be filtered for clarity. They are
 * NOT a security boundary — the backend re-authorizes every request, and a
 * hidden button is not an access control.
 *
 * Phase 2 populates the acting admin's effective set from `GET /admin/me`.
 */
export const PERMISSIONS = {
  usersView: 'users.view',
  usersSuspend: 'users.suspend',
  usersBan: 'users.ban',
  usersRestrict: 'users.restrict',
  /** Create a new user account from the admin panel. */
  usersCreate: 'users.create',
  /** Edit a user's own profile details or email address. */
  usersEdit: 'users.edit',
  /**
   * Change a user's PLATFORM role, including promoting to ADMIN or
   * SUPER_ADMIN. This is privilege escalation, so it is deliberately its own
   * permission rather than folding into `users.suspend`.
   */
  usersChangeRole: 'users.change_role',
  sessionsRevoke: 'sessions.revoke',

  clubsView: 'clubs.view',
  clubsModerate: 'clubs.moderate',

  hostApplicationsView: 'host_applications.view',
  hostApplicationsApprove: 'host_applications.approve',
  hostApplicationsReject: 'host_applications.reject',

  walletsView: 'wallets.view',
  ledgerView: 'ledger.view',
  diamondsAdjust: 'diamonds.adjust',
  diamondPackagesConfigure: 'diamond_packages.configure',
  giftsConfigure: 'gifts.configure',

  paymentsView: 'payments.view',
  paymentsRefund: 'payments.refund',
  withdrawalsView: 'withdrawals.view',
  withdrawalsApprove: 'withdrawals.approve',
  withdrawalsReject: 'withdrawals.reject',
  withdrawalsSettle: 'withdrawals.settle',
  payoutRatesConfigure: 'payout_rates.configure',

  reportsView: 'reports.view',
  reportsResolve: 'reports.resolve',

  /**
   * Live stream management — `/admin/live/rooms/*` (plan.md L0, decision C).
   * The backend guard is `verifyAdmin` (ADMIN + SUPER_ADMIN), so view and
   * moderate match it. `live.listen` — silent listening, which plays room
   * audio — is Super Admin only by the user's decision A (2026-11-01), a
   * narrower gate than the server's.
   */
  liveView: 'live.view',
  liveModerate: 'live.moderate',
  liveListen: 'live.listen',

  analyticsView: 'analytics.view',
  /** Withdrawals CSV. User contact export has its own key below. */
  exportData: 'export_data',
  /**
   * `GET /admin/users/export` — full phone numbers and emails (plan.md Part 2,
   * E4). The server requires `USER_EXPORT`, which a Super Admin always has and
   * may grant to staff. **Super Admin only by role:** the panel can't see a
   * staff member's grants until `/admin/auth/me` returns them, and showing
   * every ADMIN a button the server refuses is the lie this file avoids.
   */
  usersExport: 'users.export',
  /**
   * Permanent account wipe (root plan.md, clean delete E2). The server guard is
   * `verifySuperAdmin`, so **Super Admin only** — it is absent from every
   * other role's list. Also hidden on your own account and on Super Admins.
   */
  usersCleanDelete: 'users.clean_delete',

  notificationsSend: 'notifications.send',
  notificationsBroadcast: 'notifications.broadcast',

  /**
   * Staff & Access Control — `/admin/staff/*` (staff_management_plan.md §4.3).
   *
   * Replaces the former `admin_users.manage`. `roles.manage` was removed
   * outright rather than renamed: it described a role builder, and the backend
   * has exactly two fixed staff roles and a flat list of eight module keys.
   * There is nothing for a roles screen to manage.
   *
   * Super Admin only, with no ambiguity to weigh — all eight routes are
   * `verifySuperAdmin`-guarded and an ADMIN receives `403 "Access Denied:
   * Requires SUPER_ADMIN privileges"` from every one of them, verified
   * 2026-09-03.
   */
  staffManage: 'staff.manage',

  /**
   * Feedback & support — `/admin/feedbacks/*`
   * (feedback_management_plan.md §4.3).
   *
   * One key, not a view/manage pair. The backend guards the reads and the
   * writes with the same `FEEDBACK_MANAGEMENT`, exactly as `SYSTEM_SETTINGS_EDIT`
   * gates `GET /admin/settings` despite its name. There is no read-only tier to
   * express, so a staff member either works the inbox or cannot see it.
   */
  feedbackManage: 'feedback.manage',

  /**
   * Verification & Compliance — `/admin/verifications/*` (plan.md §4.3).
   *
   * One key, like `feedbackManage`: the backend guards the queue, the detail,
   * the decrypted document stream and the decision with the same
   * `BUSINESS_VERIFY`, so there is no read-only tier to express. A compliance
   * officer either reviews identity documents or cannot see them.
   *
   * ⚠️ Unlike `feedbackManage`, this one **is grantable**. `BUSINESS_VERIFY` is
   * a member of the eight-value enum `POST /admin/staff` and
   * `PATCH /admin/staff/:id/permissions` validate against — confirmed live
   * 2026-09-29 by a differential probe whose only rejection named the
   * deliberately invalid password. It is the first module in this panel whose
   * permission the staff grid can actually hand to a colleague, which is why
   * the bridge in `features/staff/permissionMap.ts` has a real row for it.
   */
  verificationsReview: 'verifications.review',

  /**
   * Legal & policy CMS — `/admin/legal/documents/*` (plan.md D1, LG0).
   *
   * The backend guard is `verifyAdmin`, which per the guide also admits
   * MODERATOR — for every route, publish included (plan.md O7). The panel is
   * deliberately narrower, by the user's decision D1 (2026-11-08):
   * - `legal.view` + `legal.edit` (create, edit, delete drafts): ADMIN and up;
   * - `legal.publish`: SUPER_ADMIN only, because a publish is permanent and
   *   public, with no unpublish or delete afterwards;
   * - MODERATOR: none.
   */
  legalView: 'legal.view',
  legalEdit: 'legal.edit',
  legalPublish: 'legal.publish',

  /**
   * App Releases — `/admin/app-releases/*` (plan.md D2, AR0).
   *
   * The guide says the backend admits ADMIN, MODERATOR and SUPER_ADMIN on
   * every route. The panel is deliberately narrower (plan.md O1, unconfirmed):
   * - `releases.view` (the page, the table, test downloads): ADMIN and up;
   * - `releases.manage` (upload, edit, disable, promote/rollback): SUPER_ADMIN
   *   only, because a promote changes what every new user installs and a
   *   release can never be deleted;
   * - MODERATOR: none.
   */
  releasesView: 'releases.view',
  releasesManage: 'releases.manage',

  /**
   * Commission & fees — `/admin/economy/*` (plan.md D2, PF0).
   *
   * The guide guards reads with `FINANCE_MANAGE` (or SUPER_ADMIN) and every
   * write with `verifySuperAdmin`. The panel has no `FINANCE_MANAGE` key yet,
   * so (plan.md O2, unconfirmed):
   * - `economy.view` (the page and every read): ADMIN and up;
   * - `economy.manage` (publish a version, save fee rules, set or revert
   *   overrides): SUPER_ADMIN only, because each changes live money and a
   *   published version can never be deleted;
   * - `hosts.revenue_share` (the quick % on Live hosts, PF5): ADMIN and up,
   *   matching the guide's "Option B (ADMIN)";
   * - MODERATOR: none.
   */
  economyView: 'economy.view',
  economyManage: 'economy.manage',
  hostsRevenueShare: 'hosts.revenue_share',

  auditLogsView: 'audit_logs.view',

  configurationView: 'configuration.view',
  configurationConfigure: 'configuration.configure',

  /**
   * Database backup suite — `POST/GET /admin/settings/database/*`.
   *
   * Separate from `configuration.configure` because the backend guards these
   * with `verifySuperAdmin` while the six settings-write routes only need
   * `verifyAdmin` (system_settings_plan.md §2.1). Folding them together would
   * show an ADMIN a tab the API will always refuse.
   */
  settingsDatabase: 'settings.database',

  /** SMS gateway suite — `GET/PATCH /admin/settings/sms`, `POST …/sms/test`. Super Admin only. */
  settingsSms: 'settings.sms',

  /**
   * Email (SMTP) suite — `GET/PATCH /admin/settings/smtp`, `POST …/smtp/test`.
   * Super Admin only (root plan.md E1); absent from every other role's list.
   */
  settingsSmtp: 'settings.smtp',
} as const

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

/** Predicate signature used by the shell and by feature action guards. */
export type PermissionCheck = (permission: Permission) => boolean

/** Phase 1 default — retained for the design gallery only. */
export const allowAll: PermissionCheck = () => true

/* -------------------------------------------------------------------------
 * INTERIM role -> permission mapping
 *
 * ⚠️ This block is a known deviation from
 * `doc/RBAC, Security, and Privacy.md:52` ("do not hard-code role names in
 * product authorization logic"), and it exists only because
 * `GET /admin/auth/me` returns `role` with no `permissions[]` (plan.md §10.1,
 * tracked as 3A′ #1).
 *
 * It is deliberately confined to this one file and one function so that the
 * day the backend returns a real permission list, `permissionsForRole` is
 * deleted and `AuthProvider` reads the array instead — a single-file change
 * touching no feature.
 *
 * It is not a security boundary either way: the backend re-authorizes every
 * request, and a hidden button has never been an access control.
 * ---------------------------------------------------------------------- */

const ALL_PERMISSIONS = Object.values(PERMISSIONS)

/** Read-only permissions every admin role holds. */
const MODERATOR_PERMISSIONS: readonly Permission[] = [
  PERMISSIONS.usersView,
  PERMISSIONS.usersRestrict,
  PERMISSIONS.sessionsRevoke,
  PERMISSIONS.clubsView,
  PERMISSIONS.clubsModerate,
  PERMISSIONS.reportsView,
  PERMISSIONS.reportsResolve,
]

/**
 * Operations tier. Excludes the high-risk finance permissions, which
 * `doc/RBAC, Security, and Privacy.md:52` reserves for Super Admin:
 * `diamonds.adjust`, `diamond_packages.configure`, `payout_rates.configure`,
 * `withdrawals.approve`, `payments.refund`, and configuration writes.
 */
const ADMIN_PERMISSIONS: readonly Permission[] = [
  ...MODERATOR_PERMISSIONS,
  PERMISSIONS.usersSuspend,
  PERMISSIONS.usersBan,
  /*
   * Creating and editing accounts is operations work, not privilege
   * escalation — unlike `usersChangeRole` below, which stays Super Admin only.
   */
  PERMISSIONS.usersCreate,
  PERMISSIONS.usersEdit,
  /*
   * `usersChangeRole` is deliberately ABSENT here and granted only to
   * SUPER_ADMIN via ALL_PERMISSIONS. Promoting an account to ADMIN is
   * privilege escalation, and `doc/RBAC, Security, and Privacy.md:52` reserves
   * that class of action for Super Admin.
   */
  PERMISSIONS.hostApplicationsView,
  PERMISSIONS.hostApplicationsApprove,
  PERMISSIONS.hostApplicationsReject,
  PERMISSIONS.liveView,
  PERMISSIONS.liveModerate,
  PERMISSIONS.walletsView,
  PERMISSIONS.ledgerView,
  PERMISSIONS.paymentsView,
  PERMISSIONS.withdrawalsView,
  PERMISSIONS.analyticsView,
  PERMISSIONS.exportData,
  PERMISSIONS.notificationsSend,
  /*
   * Official Announcements — `/admin/announcements/*` (plan.md §3.6, phase B4).
   *
   * **Granted to ADMIN, and the grant is the correction.** B2 shipped the
   * module gated on this key while the key was Super-Admin-only, which meant an
   * ADMIN saw no nav entry and got a 403 page for a route the API would have
   * served. That is the same lie about capability this file removed once
   * before, in the opposite direction, for `configurationConfigure` — and the
   * rule it follows either way is: match the backend.
   *
   * The backend here is role-guarded, not grant-guarded. There is **no
   * announcement key in the staff module enum** — verified live 2026-10-04 by
   * a validation probe against `PATCH /admin/staff/:id/permissions`, whose
   * rejection listed all eight and named none of them announcements:
   *
   *     'DASHBOARD_VIEW' | 'USER_VIEW' | 'USER_MODERATE' | 'BUSINESS_VERIFY' |
   *     'SYSTEM_SETTINGS_EDIT' | 'DEPLOYMENT_EDIT' | 'DATABASE_BACKUP' |
   *     'SMS_GATEWAY_EDIT'
   *
   * So unlike `verificationsReview` there is nothing for
   * `features/staff/permissionMap.ts` to bridge, and no per-account grant to
   * wait for: the role is the whole story, and `broadcast.md` §4 says that role
   * is `ADMIN` or `SUPER_ADMIN`.
   *
   * ⚠️ **This is the one grant in this file taken from a document rather than
   * from a measurement, and it is not for want of trying** (plan.md O3). It
   * needs an ADMIN bearer token to confirm, and none exists: the only live
   * `ADMIN` staff account is `INACTIVE` with no credentials to hand, and
   * resetting its password would be a write to an account nobody here owns.
   *
   * If the route turns out to be `verifySuperAdmin`-guarded after all, the
   * failure mode flips — an ADMIN would see the entry and get a 403 on the
   * queue's first request — and the fix is to delete this one line. Which way
   * to be wrong was a real choice: showing a capable operator nothing is a
   * silent loss, while showing an incapable one a 403 is loud, self-explaining
   * and survives a single-line revert.
   *
   * `notificationsSend` above is untouched. It describes targeted sends to
   * named recipients, which this API cannot do at all, and nothing consumes it.
   */
  PERMISSIONS.notificationsBroadcast,
  /* Drafts only; `legalPublish` stays Super Admin (plan.md D1). */
  PERMISSIONS.legalView,
  PERMISSIONS.legalEdit,
  /* View only; `releasesManage` stays Super Admin (plan.md D2). */
  PERMISSIONS.releasesView,
  /* Commission & fees: read only; `economyManage` stays Super Admin (plan.md D2). */
  PERMISSIONS.economyView,
  PERMISSIONS.hostsRevenueShare,
  PERMISSIONS.auditLogsView,
  PERMISSIONS.configurationView,
  /*
   * `configurationConfigure` was granted here on 2026-09-01 and **removed on
   * 2026-09-03**. That divergence, logged as system_settings_plan.md §8 O1, is
   * now retired: the route guards tightened exactly as that note anticipated.
   *
   * The reasoning then was sound and is worth keeping, because it is the rule
   * this file follows: the six settings-write routes were guarded with
   * `verifyAdmin`, so withholding the permission would have shown an ADMIN a
   * page of disabled controls the API would in fact have accepted — a lie
   * about capability.
   *
   * The backend has since moved to per-module permissions. `GET /admin/settings`
   * now answers `403 "Access Denied: Missing required module permission
   * 'SYSTEM_SETTINGS_EDIT'"` for an ADMIN that has not been granted the key —
   * verified live 2026-09-03 against a real account. Note it gates the *read*
   * as well as the writes despite its `_EDIT` name; there is no separate view
   * permission.
   *
   * So the grant would now be the lie in the other direction, and it comes
   * out. Which ADMINs may configure settings is no longer a property of the
   * role at all — it is a per-account grant made in Staff, and it will be read
   * from `adminPermissions` once `GET /admin/auth/me` returns it
   * (staff_management_plan.md §3.2, phase A5).
   *
   * The two SUPER_ADMIN-only suites — `settingsDatabase` and `settingsSms` —
   * remain absent, matching their `verifySuperAdmin` guards. `staffManage` is
   * absent for the same reason.
   */
  /*
   * `feedbackManage` is absent too, and for a different and stranger reason
   * than the four above (feedback_management_plan.md §3.1).
   *
   * `/admin/feedbacks/*` is guarded by `requirePermission('FEEDBACK_MANAGEMENT')`,
   * which an ADMIN is perfectly entitled to hold — except that the key is **not
   * in the staff permission enum**. `POST /admin/staff` and
   * `PATCH /admin/staff/:id/permissions` both reject it:
   *
   *   body/permissions/0 Invalid enum value. Expected 'DASHBOARD_VIEW' |
   *   'USER_VIEW' | 'USER_MODERATE' | 'BUSINESS_VERIFY' | 'SYSTEM_SETTINGS_EDIT' |
   *   'DEPLOYMENT_EDIT' | 'DATABASE_BACKUP' | 'SMS_GATEWAY_EDIT', received
   *   'FEEDBACK_MANAGEMENT'
   *
   * — verified live 2026-09-06 with a control request that produced a
   * byte-identical rejection for a made-up key. So no ADMIN or MODERATOR can
   * be granted it, no matter what a Super Admin does in `/staff`, and the
   * module is reachable only through the `SUPER_ADMIN` wildcard bypass.
   *
   * Granting it here would put a full inbox in an ADMIN's sidebar that 403s on
   * its first request — the same lie `configurationConfigure` told, in the same
   * direction. It comes back the day backend ask #1 lands, and by then it will
   * arrive through `adminPermissions` rather than through this role list.
   */
  /*
   * `verificationsReview` is absent too, and this is the case the file's own
   * rule decides rather than a judgement call (plan.md §4.3).
   *
   * `/admin/verifications/*` is guarded by `BUSINESS_VERIFY`, a per-account
   * module grant. An ADMIN who has not been granted it gets the same
   * `403 Missing required module permission` that retired the
   * `configurationConfigure` grant above. Granting it by role would put a vault
   * of identity documents in an ADMIN's sidebar that 403s on its first request
   * — the identical lie, about a more sensitive screen.
   *
   * ⚠️ plan.md §4.3 as originally written said to grant this to ADMIN by role,
   * on the strength of the doc's "role: ADMIN" requirement. That reading was
   * wrong: the doc requires the role AND the module permission, and it is the
   * permission that is per-account. The plan was corrected in V0 rather than
   * the code bent to match it.
   *
   * Unlike `feedbackManage`, this permission has somewhere real to come from:
   * `BUSINESS_VERIFY` → `verificationsReview` is a live row in
   * `features/staff/permissionMap.ts`, so the day `GET /admin/auth/me` returns
   * `adminPermissions`, a granted ADMIN gets the module with no change here.
   */
]

const ROLE_PERMISSIONS: Readonly<Record<string, readonly Permission[]>> = {
  SUPER_ADMIN: ALL_PERMISSIONS,
  ADMIN: ADMIN_PERMISSIONS,
  MODERATOR: MODERATOR_PERMISSIONS,
}

/**
 * Effective permissions for a role.
 *
 * An unrecognised role gets the empty set — denied by default (plan.md §8).
 * A new backend role must be granted explicitly here rather than inheriting
 * anything by accident.
 */
export function permissionsForRole(role: string): readonly Permission[] {
  return ROLE_PERMISSIONS[role] ?? []
}
