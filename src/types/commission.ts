import { z } from 'zod'

/**
 * Commission & fees — `/admin/economy/*` (plan.md PF0).
 *
 * **Measured on test-api 2026-12-07** for every GET (plan.md §2). Write
 * replies come from the guide alone and are parsed loosely (plan.md O1, D5).
 *
 * ⚠️ **Bare JSON.** These routes answer the object or array itself, never
 * `{ success, data }`. Errors still use the usual error envelope.
 *
 * Units on the wire are integers (guide §1):
 * - `…Bps`: basis points, 10000 = 100%;
 * - `…Minor`: poisha, 100 = 1 BDT;
 * - `payoutRateMinorPer100`: poisha paid per **100** diamonds.
 * `features/economy/units.ts` converts them; nothing else does.
 */

/* ------------------------------------------------------------------ *
 * Constants
 * ------------------------------------------------------------------ */

export const BPS_TOTAL = 10_000
/** Fee percentages, global and per method: 0–5000 bps (50%). */
export const FEE_BPS_MAX = 5_000
/** Measured: `limit` above 50 is a 400 on history and overrides. */
export const ECONOMY_PAGE_MAX = 50

export const PAYOUT_METHODS = ['BKASH', 'NAGAD', 'ROCKET', 'BANK'] as const
export type PayoutMethod = (typeof PAYOUT_METHODS)[number]

export const PAYOUT_METHOD_LABELS: Readonly<Record<PayoutMethod, string>> = {
  BKASH: 'bKash',
  NAGAD: 'Nagad',
  ROCKET: 'Rocket',
  BANK: 'Bank transfer',
}

export function isPayoutMethod(value: unknown): value is PayoutMethod {
  return (
    typeof value === 'string' && (PAYOUT_METHODS as readonly string[]).includes(value)
  )
}

/** Whose share an agency's cut is taken from (guide §2.1). */
export const AGENCY_SOURCES = ['PLATFORM', 'HOST'] as const
export type AgencySource = (typeof AGENCY_SOURCES)[number]

/* ------------------------------------------------------------------ *
 * Global config — GET /admin/economy/rates (alias /config)
 * ------------------------------------------------------------------ */

const money = z.number().int().nonnegative()

const createdByAdminSchema = z
  .object({
    id: z.string(),
    email: z.string().nullish(),
    profile: z.object({ displayName: z.string().nullish() }).nullish(),
  })
  .nullish()
  .catch(null)

/**
 * One version of the global config.
 *
 * ⚠️ `isActive` is **not** "the current version": version 1 still says
 * `true` on staging after version 2 replaced it (plan.md D6, O4). The current
 * one is whatever `GET /rates` returns.
 */
export const economyConfigSchema = z.object({
  id: z.string(),
  version: z.number().int().positive(),
  payoutRateMinorPer100: money,
  giftHostBps: money,
  giftPlatformBps: money,
  agencyCommissionSource: z.string(),
  minWithdrawDiamond: money,
  maxWithdrawDiamond: money,
  dailyWithdrawLimitDiamond: money,
  withdrawFeeFlatMinor: money,
  withdrawFeeBps: money,
  isActive: z.boolean().catch(false),
  effectiveFrom: z.string(),
  createdByAdminId: z.string().nullish(),
  changeReason: z.string().nullish(),
  createdAt: z.string(),
  /** History and single-version reads only; `null` for the system baseline. */
  createdByAdmin: createdByAdminSchema.optional(),
})

export type EconomyConfig = z.infer<typeof economyConfigSchema>

/** `{ items, total, totalPages }` — the shape history and overrides share. */
function itemsPageSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
  })
}

export const economyHistorySchema = itemsPageSchema(economyConfigSchema)
export type EconomyHistory = z.infer<typeof economyHistorySchema>

/** `POST /admin/economy/rates` body (guide §3.2). SUPER_ADMIN only. */
export interface PublishConfigRequest {
  readonly payoutRateMinorPer100: number
  readonly giftHostBps: number
  readonly giftPlatformBps: number
  readonly agencyCommissionSource: AgencySource
  readonly minWithdrawDiamond: number
  readonly maxWithdrawDiamond: number
  readonly dailyWithdrawLimitDiamond: number
  readonly withdrawFeeFlatMinor: number
  readonly withdrawFeeBps: number
  readonly changeReason: string
}

/* ------------------------------------------------------------------ *
 * Per-method fee rules — GET /admin/economy/fee-rules
 * ------------------------------------------------------------------ */

export const feeRuleSchema = z.object({
  id: z.string(),
  /** Kept as a string: an unknown method is shown, not dropped. */
  method: z.string(),
  flatMinor: money,
  bps: money,
  isActive: z.boolean(),
  description: z.string().nullish(),
  updatedAt: z.string().nullish(),
  updatedBy: z.string().nullish(),
})

export type FeeRule = z.infer<typeof feeRuleSchema>

export const feeRulesSchema = z.array(feeRuleSchema)

/** `PUT /admin/economy/fee-rules/:method` body (guide §4.2). */
export interface FeeRuleRequest {
  readonly flatMinor: number
  readonly bps: number
  readonly isActive: boolean
  readonly description?: string
}

/* ------------------------------------------------------------------ *
 * VIP host overrides — GET /admin/economy/overrides
 * ------------------------------------------------------------------ */

/**
 * ⚠️ **Never seen with data**: staging had no overrides on 2026-12-07, so
 * this follows the guide (§5.1) and is permissive. Every rate field is
 * optional because an override sets only what it changes.
 */
export const economyOverrideSchema = z
  .object({
    id: z.string().nullish(),
    hostProfileId: z.string().nullish(),
    giftHostBps: z.number().int().nullish(),
    payoutRateMinorPer100: z.number().int().nullish(),
    minWithdrawDiamond: z.number().int().nullish(),
    maxWithdrawDiamond: z.number().int().nullish(),
    dailyWithdrawLimitDiamond: z.number().int().nullish(),
    reason: z.string().nullish(),
    createdAt: z.string().nullish(),
    updatedAt: z.string().nullish(),
    host: z
      .object({
        id: z.string().nullish(),
        userId: z.string().nullish(),
        user: z
          .object({
            profile: z
              .object({
                displayName: z.string().nullish(),
                username: z.string().nullish(),
              })
              .nullish(),
          })
          .nullish(),
      })
      .nullish()
      .catch(null),
  })
  .passthrough()

export type EconomyOverride = z.infer<typeof economyOverrideSchema>

export const economyOverridePageSchema = itemsPageSchema(economyOverrideSchema)
export type EconomyOverridePage = z.infer<typeof economyOverridePageSchema>

/** `PUT /admin/economy/overrides/:hostProfileId` body (guide §5.1). */
export interface OverrideRequest {
  readonly giftHostBps?: number
  readonly payoutRateMinorPer100?: number
  readonly minWithdrawDiamond?: number
  readonly maxWithdrawDiamond?: number
  readonly dailyWithdrawLimitDiamond?: number
  readonly reason: string
}

/** `DELETE` answers `{ success: true }` per the guide; anything 2xx is fine. */
export const deleteOverrideResponseSchema = z.unknown()

/* ------------------------------------------------------------------ *
 * Revenue report — GET /admin/economy/reports/revenue
 * ------------------------------------------------------------------ */

/**
 * ⚠️ The parts don't add up to the volume on staging (plan.md O3): show each
 * figure as returned and never compute a "difference" (D7).
 */
export const revenueReportSchema = z.object({
  totalGiftVolumeDiamonds: money,
  totalHostEarningsDiamonds: money,
  totalPlatformEarningsDiamonds: money,
  totalAgencyEarningsDiamonds: money,
  transactionCount: money,
})

export type RevenueReport = z.infer<typeof revenueReportSchema>

export interface RevenueReportQuery {
  /** Full ISO timestamps; plain dates are a 400 (plan.md D8). */
  readonly startDate?: string
  readonly endDate?: string
}

/* ------------------------------------------------------------------ *
 * Public config — GET /economy/public-config (no auth)
 * ------------------------------------------------------------------ */

/** What the apps receive. ⚠️ No platform share: it is not public. */
export const publicEconomyConfigSchema = z.object({
  version: z.number().int(),
  payoutRateMinorPer100: money,
  effectiveRatePerDiamondBdt: z.number(),
  giftHostBps: money,
  minWithdrawDiamond: money,
  maxWithdrawDiamond: money,
  dailyWithdrawLimitDiamond: money,
  defaultWithdrawFeeFlatMinor: money,
  defaultWithdrawFeeBps: money,
  methods: z.array(
    z.object({
      method: z.string(),
      flatMinor: money,
      bps: money,
      isActive: z.boolean(),
    }),
  ),
  hasCustomOverride: z.boolean(),
})

export type PublicEconomyConfig = z.infer<typeof publicEconomyConfigSchema>

/* ------------------------------------------------------------------ *
 * Quick revenue share — PATCH /admin/live/hosts/:userId/revenue-share (PF5)
 * ------------------------------------------------------------------ */

/** `null` resets the host to the global split (guide §5.2). */
export interface RevenueShareRequest {
  readonly revenueSharePercent: number | null
  readonly reason: string
}
