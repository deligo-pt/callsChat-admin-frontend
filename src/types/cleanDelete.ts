import { z } from 'zod'

/**
 * Super Admin account clean delete (root plan.md, D0).
 *
 * `GET /admin/users/:id/clean-delete/preview` and
 * `DELETE /admin/users/:id/clean-delete`. Measured on staging 26 Dec 2026:
 * the preview matches the doc field for field; the 200 result is not yet seen
 * (D4 deletes one throwaway test user to see it).
 *
 * Loose objects throughout: the backend adds count keys as it learns new
 * tables, and a new key must not take the Danger zone down.
 */

/** Trimmed, as the server trims before it counts (measured). */
export const CLEAN_DELETE_REASON_MIN = 5
export const CLEAN_DELETE_REASON_MAX = 500

export const cleanDeleteGuardItemSchema = z.looseObject({
  code: z.string(),
  message: z.string(),
})
export type CleanDeleteGuardItem = z.infer<typeof cleanDeleteGuardItemSchema>

export const cleanDeletePreviewSchema = z.looseObject({
  targetUser: z.looseObject({
    id: z.string(),
    displayName: z.string().nullable(),
    username: z.string().nullable(),
    email: z.string().nullable(),
    role: z.string(),
    status: z.string(),
    accountType: z.string(),
    createdAt: z.string(),
    deletedAt: z.string().nullable(),
  }),
  canDelete: z.boolean(),
  blockers: z.array(cleanDeleteGuardItemSchema),
  warnings: z.array(cleanDeleteGuardItemSchema),
  financialSummary: z.looseObject({
    walletDiamondBalance: z.number(),
    hostWithdrawableDiamonds: z.number(),
    hostPendingWithdrawalDiamonds: z.number(),
    pendingOrApprovedWithdrawalsCount: z.number(),
    requiresFinancialOverride: z.boolean(),
  }),
  counts: z.record(z.string(), z.number()),
  estimatedMediaFiles: z.number(),
  estimatedVaultFiles: z.number(),
})
export type CleanDeletePreview = z.infer<typeof cleanDeletePreviewSchema>

export const cleanDeletePreviewEnvelope = z.object({
  success: z.literal(true),
  data: cleanDeletePreviewSchema,
})

export interface CleanDeletePayload {
  /** Must equal the route id exactly, or the server answers 400. */
  readonly confirmUserId: string
  readonly reason: string
  /** Required `true` when `financialSummary.requiresFinancialOverride`, or 409. */
  readonly forceDeleteFinancialRecords?: boolean
}

const failedKeySchema = z.looseObject({ key: z.string(), error: z.string() })

export const cleanDeleteResultSchema = z.looseObject({
  deletedUserId: z.string(),
  targetSummary: z.looseObject({
    displayName: z.string().nullable(),
    username: z.string().nullable(),
    role: z.string(),
    accountType: z.string(),
  }),
  deletedDatabaseRecords: z.record(z.string(), z.union([z.number(), z.boolean()])),
  runtimeEviction: z.looseObject({
    redisSessionRevoked: z.boolean(),
    socketsDisconnected: z.boolean(),
    terminatedLiveKitRooms: z.array(z.string()),
  }),
  storageCleanup: z.looseObject({
    mediaKeysAttempted: z.number(),
    mediaKeysDeleted: z.number(),
    mediaKeysFailed: z.array(failedKeySchema),
    vaultKeysAttempted: z.number(),
    vaultKeysDeleted: z.number(),
    vaultKeysFailed: z.array(failedKeySchema),
  }),
  executedAt: z.string(),
})
export type CleanDeleteResult = z.infer<typeof cleanDeleteResultSchema>

export const cleanDeleteResultEnvelope = z.object({
  success: z.literal(true),
  message: z.string().optional(),
  data: cleanDeleteResultSchema,
})

/** Short titles for the codes seen on staging; the server's message is shown under them. */
export const GUARD_TITLES: Readonly<Record<string, string>> = {
  SELF_DELETE_FORBIDDEN: 'This is your own account',
  SUPER_ADMIN_PROTECTED: 'Super Admin accounts are protected',
  WORM_AUDIT_LOG_BLOCKER: 'Has permanent admin audit history',
  ANNOUNCEMENTS_AUTHORED_BLOCKER: 'Authored platform announcements',
  APP_RELEASES_UPLOADED_BLOCKER: 'Uploaded app releases',
  FINANCIAL_RECORDS_EXIST: 'Money is still on this account',
  DIRECT_CONVERSATIONS_WIPED: '1-on-1 chats will be deleted for both people',
}

/** An unknown code still gets a readable title. */
export function guardTitle(code: string): string {
  return (
    GUARD_TITLES[code] ??
    code
      .toLowerCase()
      .replace(/_/g, ' ')
      .replace(/^./, (first) => first.toUpperCase())
  )
}

/** Impact groups (doc §2.4). Keys missing from a response are simply skipped. */
export const IMPACT_GROUPS = [
  {
    title: 'Chats & calls',
    rows: [
      ['directConversations1v1', '1-on-1 chats'],
      ['directMessages', 'Direct messages'],
      ['groupMessages', 'Group messages'],
      ['channelMessages', 'Channel messages'],
      ['callLogs', 'Call records'],
    ],
  },
  {
    title: 'Community & live',
    rows: [
      ['communityPosts', 'Posts'],
      ['communityComments', 'Comments'],
      ['liveRoomsHosted', 'Live rooms hosted'],
      ['activeLiveRoomsHosted', 'Live right now'],
    ],
  },
  {
    title: 'Account',
    rows: [
      ['sessions', 'Signed-in devices'],
      ['contacts', 'Contacts'],
      ['groupMemberships', 'Group memberships'],
      ['verificationRequests', 'Verification requests'],
      ['feedbacks', 'Feedback tickets'],
    ],
  },
] as const satisfies ReadonlyArray<{
  title: string
  rows: ReadonlyArray<readonly [string, string]>
}>
