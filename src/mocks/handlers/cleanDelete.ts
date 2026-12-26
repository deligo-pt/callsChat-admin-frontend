import { http, HttpResponse } from 'msw'

import {
  CLEAN_DELETE_REASON_MAX,
  CLEAN_DELETE_REASON_MIN,
  type CleanDeleteGuardItem,
  type CleanDeletePreview,
} from '@/types/cleanDelete'

import { users, wallets } from '../seed'
import { currentMockAdmin } from './auth'
import { API_PREFIX, applyScenario, errorResponse } from './shared'

/**
 * Clean delete (root plan.md, D0), worded exactly as staging answered on
 * 26 Dec 2026. Counts are derived from the user's position, never from the
 * seed's random stream, so pinned demo values elsewhere don't shift.
 *
 * Demo cases:
 * - users with no wallet row (index ≥ 200) need no money override;
 * - `usr_000005` is blocked (permanent admin audit history), to show the
 *   blocked state;
 * - `usr_000007` deletes with one media file that fails to remove, to show
 *   the failed-files note.
 *
 * A delete really removes the user from the demo data until the page reloads.
 */

const BLOCKED_ID = 'usr_000005'
const FAILED_FILE_ID = 'usr_000007'

const indexOf = (id: string) => Number.parseInt(id.replace(/\D/g, ''), 10) || 0
/** A stable small number per user and field. */
const spread = (index: number, salt: number, max: number) =>
  (index * 7919 + salt * 104729) % (max + 1)

function previewFor(user: (typeof users)[number]): CleanDeletePreview {
  const index = indexOf(user.id)
  const admin = currentMockAdmin()
  const wallet = wallets.find((row) => row.ownerId === user.id)
  const walletDiamondBalance = wallet?.availableDiamonds ?? 0
  const hostPendingWithdrawalDiamonds = wallet?.lockedDiamonds ?? 0
  const hostWithdrawableDiamonds = user.isHost && wallet ? spread(index, 9, 5000) : 0
  const pendingOrApprovedWithdrawalsCount = hostPendingWithdrawalDiamonds > 0 ? 1 : 0
  const requiresFinancialOverride =
    walletDiamondBalance + hostWithdrawableDiamonds + hostPendingWithdrawalDiamonds >
      0 || pendingOrApprovedWithdrawalsCount > 0

  const directConversations1v1 = spread(index, 1, 4)
  const adminAuditLogsAsActor = user.id === BLOCKED_ID ? 12 : 0
  const counts: Record<string, number> = {
    directConversations1v1,
    directMessages: directConversations1v1 * spread(index, 2, 30),
    groupMessages: spread(index, 3, 40),
    channelMessages: spread(index, 4, 6),
    callLogs: spread(index, 5, 12),
    tickets: 0,
    internalNotes: 0,
    meetingsHosted: 0,
    activityLogs: 0,
    feedbackStatusHistories: 0,
    paymentDetails: user.isHost ? 1 : 0,
    withdrawalRequests: pendingOrApprovedWithdrawalsCount,
    pendingOrApprovedWithdrawals: pendingOrApprovedWithdrawalsCount,
    sessions: spread(index, 6, 3),
    contacts: spread(index, 7, 60),
    groupMemberships: spread(index, 8, 5),
    communityPosts: spread(index, 10, 9),
    communityComments: spread(index, 11, 20),
    communityMediaUploads: spread(index, 12, 8),
    liveRoomsHosted: user.isHost ? spread(index, 13, 30) : 0,
    /* One live host in the demo, to show the red "live right now" figure. */
    activeLiveRoomsHosted: user.isHost && index % 50 === 3 ? 1 : 0,
    diamondTransactions: wallet ? spread(index, 14, 25) : 0,
    giftTransactions: spread(index, 15, 10),
    verificationRequests: spread(index, 16, 1),
    workspaceFiles: 0,
    feedbacks: spread(index, 17, 2),
    adminAuditLogsAsActor,
    announcementsAuthored: 0,
    appReleasesUploaded: 0,
  }

  const blockers: CleanDeleteGuardItem[] = []
  if (admin && admin.id === user.id) {
    blockers.push({
      code: 'SELF_DELETE_FORBIDDEN',
      message: 'You cannot clean-delete your own Super Administrator account.',
    })
  }
  if (user.role === 'SUPER_ADMIN') {
    blockers.push({
      code: 'SUPER_ADMIN_PROTECTED',
      message: 'SUPER_ADMIN accounts are protected and cannot be hard-deleted.',
    })
  }
  if (adminAuditLogsAsActor > 0) {
    blockers.push({
      code: 'WORM_AUDIT_LOG_BLOCKER',
      message: `Account has ${adminAuditLogsAsActor} immutable WORM AdminAuditLog record(s) as an actor and cannot be hard-deleted.`,
    })
  }

  const warnings: CleanDeleteGuardItem[] = []
  if (requiresFinancialOverride) {
    warnings.push({
      code: 'FINANCIAL_RECORDS_EXIST',
      message: `User has active financial balances or pending/approved withdrawals (wallet: ${walletDiamondBalance} diamonds, withdrawable: ${hostWithdrawableDiamonds} diamonds, pending/approved withdrawals: ${pendingOrApprovedWithdrawalsCount}). Pass forceDeleteFinancialRecords=true to override.`,
    })
  }
  if (directConversations1v1 > 0) {
    warnings.push({
      code: 'DIRECT_CONVERSATIONS_WIPED',
      message: `${directConversations1v1} 1-on-1 DM conversation(s) will be completely deleted along with all messages and media in those threads.`,
    })
  }

  return {
    targetUser: {
      id: user.id,
      displayName: user.displayName,
      username: user.username,
      email: user.email,
      role: user.role,
      status: user.status,
      accountType: user.accountType,
      createdAt: user.createdAt,
      deletedAt: null,
    },
    canDelete: blockers.length === 0,
    blockers,
    warnings,
    financialSummary: {
      walletDiamondBalance,
      hostWithdrawableDiamonds,
      hostPendingWithdrawalDiamonds,
      pendingOrApprovedWithdrawalsCount,
      requiresFinancialOverride,
    },
    counts,
    estimatedMediaFiles: 1 + spread(index, 18, 40),
    estimatedVaultFiles: spread(index, 19, 2),
  }
}

/** `verifySuperAdmin` runs before anything else, as on staging. */
function superAdminGuard(): Response | null {
  const admin = currentMockAdmin()
  if (!admin) {
    return errorResponse(
      401,
      'UNAUTHORIZED',
      'Missing or malformed Authorization token',
    )
  }
  if (admin.role !== 'SUPER_ADMIN') {
    return errorResponse(
      403,
      'FORBIDDEN',
      'Access Denied: Requires SUPER_ADMIN privileges',
    )
  }
  return null
}

const PATH = `${API_PREFIX}/admin/users/:id/clean-delete`

/**
 * Fail every preview while this flag is set, for the retry test: the global
 * `error` scenario would also fail the record behind it.
 * `sessionStorage.setItem('mock.cleanDelete.failPreview', '1')`, then remove it.
 */
const FAIL_PREVIEW_KEY = 'mock.cleanDelete.failPreview'
const flag = (key: string) =>
  typeof sessionStorage !== 'undefined' && sessionStorage.getItem(key) === '1'
const previewShouldFail = () => flag(FAIL_PREVIEW_KEY)
/** Money arrives after the preview: the next delete without override is a 409. */
const MONEY_APPEARED_KEY = 'mock.cleanDelete.moneyAppeared'
/** The server disagrees with a correctly typed id: a 400 mismatch. */
const FORCE_MISMATCH_KEY = 'mock.cleanDelete.forceMismatch'

export const cleanDeleteHandlers = [
  http.get(`${PATH}/preview`, async ({ params }) => {
    const scenario = await applyScenario()
    if (scenario) return scenario
    const denied = superAdminGuard()
    if (denied) return denied
    if (previewShouldFail()) {
      return errorResponse(
        500,
        'INTERNAL_ERROR',
        'The mock backend returned a failure.',
      )
    }

    const user = users.find((row) => row.id === params['id'])
    if (!user) return errorResponse(404, 'NOT_FOUND', 'User not found')
    return HttpResponse.json({ success: true, data: previewFor(user) })
  }),

  http.delete(PATH, async ({ params, request }) => {
    const scenario = await applyScenario()
    if (scenario) return scenario
    const denied = superAdminGuard()
    if (denied) return denied

    /* Body validation first, in the server's words (measured). */
    const raw = await request.text()
    let body: unknown
    try {
      body = raw.trim() ? JSON.parse(raw) : null
    } catch {
      body = null
    }
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      return errorResponse(
        400,
        'FST_ERR_VALIDATION',
        'body/ Expected object, received null',
      )
    }
    const { confirmUserId, reason, forceDeleteFinancialRecords } = body as Record<
      string,
      unknown
    >
    const missing: string[] = []
    if (typeof confirmUserId !== 'string') missing.push('body/confirmUserId Required')
    if (typeof reason !== 'string') missing.push('body/reason Required')
    if (missing.length > 0) {
      return errorResponse(400, 'FST_ERR_VALIDATION', missing.join(', '))
    }
    const trimmed = (reason as string).trim()
    if (trimmed.length < CLEAN_DELETE_REASON_MIN) {
      return errorResponse(
        400,
        'FST_ERR_VALIDATION',
        'body/reason An audit reason of at least 5 characters is required',
      )
    }
    if (trimmed.length > CLEAN_DELETE_REASON_MAX) {
      return errorResponse(
        400,
        'FST_ERR_VALIDATION',
        'body/reason Audit reason cannot exceed 500 characters',
      )
    }
    if (
      forceDeleteFinancialRecords !== undefined &&
      typeof forceDeleteFinancialRecords !== 'boolean'
    ) {
      return errorResponse(
        400,
        'FST_ERR_VALIDATION',
        'body/forceDeleteFinancialRecords Expected boolean, received string',
      )
    }
    if (confirmUserId !== params['id'] || flag(FORCE_MISMATCH_KEY)) {
      return errorResponse(
        400,
        'BAD_REQUEST',
        'Confirmation mismatch: confirmUserId must exactly match the target user ID.',
      )
    }

    const position = users.findIndex((row) => row.id === params['id'])
    const user = users[position]
    if (!user) return errorResponse(404, 'NOT_FOUND', 'User not found')

    const preview = previewFor(user)
    if (preview.blockers[0]) {
      return errorResponse(409, 'CONFLICT', preview.blockers[0].message)
    }
    if (flag(MONEY_APPEARED_KEY) && forceDeleteFinancialRecords !== true) {
      return errorResponse(
        409,
        'CONFLICT',
        'Clean delete blocked: target user has non-zero diamond balances (wallet: 500, withdrawable: 0) or 0 pending/approved withdrawal(s). Set forceDeleteFinancialRecords=true to explicitly override and wipe financial records.',
      )
    }
    if (
      preview.financialSummary.requiresFinancialOverride &&
      forceDeleteFinancialRecords !== true
    ) {
      const money = preview.financialSummary
      /* Staging's 409 wording, measured 26 Dec 2026 — not the preview's. */
      return errorResponse(
        409,
        'CONFLICT',
        `Clean delete blocked: target user has non-zero diamond balances (wallet: ${money.walletDiamondBalance}, withdrawable: ${money.hostWithdrawableDiamonds}) or ${money.pendingOrApprovedWithdrawalsCount} pending/approved withdrawal(s). Set forceDeleteFinancialRecords=true to explicitly override and wipe financial records.`,
      )
    }

    users.splice(position, 1)
    const media = preview.estimatedMediaFiles
    const failed =
      user.id === FAILED_FILE_ID
        ? [
            {
              key: `media/avatars/${user.id}/original.jpg`,
              error: 'Timed out talking to storage',
            },
          ]
        : []
    const c = preview.counts
    return HttpResponse.json({
      success: true,
      message:
        'User account and all associated database records and media have been permanently deleted.',
      data: {
        deletedUserId: user.id,
        targetSummary: {
          displayName: user.displayName,
          username: user.username,
          role: user.role,
          accountType: user.accountType,
        },
        deletedDatabaseRecords: {
          e2eeRetryRequests: 0,
          withdrawalRequests: c['withdrawalRequests'] ?? 0,
          paymentDetails: c['paymentDetails'] ?? 0,
          feedbackStatusHistories: 0,
          activityLogs: 0,
          meetingsHosted: 0,
          internalNotes: 0,
          tickets: 0,
          channelMessages: c['channelMessages'] ?? 0,
          groupMessages: c['groupMessages'] ?? 0,
          directConversations1v1: c['directConversations1v1'] ?? 0,
          directMessages: c['directMessages'] ?? 0,
          callLogs: c['callLogs'] ?? 0,
          userDeleted: true,
        },
        runtimeEviction: {
          redisSessionRevoked: true,
          socketsDisconnected: true,
          terminatedLiveKitRooms: c['activeLiveRoomsHosted'] ? [`live_${user.id}`] : [],
        },
        storageCleanup: {
          mediaKeysAttempted: media,
          mediaKeysDeleted: media - failed.length,
          mediaKeysFailed: failed,
          vaultKeysAttempted: preview.estimatedVaultFiles,
          vaultKeysDeleted: preview.estimatedVaultFiles,
          vaultKeysFailed: [],
        },
        executedAt: new Date().toISOString(),
      },
    })
  }),
]
