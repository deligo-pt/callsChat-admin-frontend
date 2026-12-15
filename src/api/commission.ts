import { z } from 'zod'

import { apiClient } from '@/api/client'
import type { ListParams } from '@/types/common'
import {
  ECONOMY_PAGE_MAX,
  deleteOverrideResponseSchema,
  economyConfigSchema,
  economyHistorySchema,
  economyOverridePageSchema,
  economyOverrideSchema,
  feeRuleSchema,
  feeRulesSchema,
  revenueReportSchema,
  type EconomyConfig,
  type EconomyHistory,
  type EconomyOverride,
  type EconomyOverridePage,
  type FeeRule,
  type FeeRuleRequest,
  type OverrideRequest,
  type PayoutMethod,
  type PublishConfigRequest,
  type RevenueReport,
  type RevenueReportQuery,
  type RevenueShareRequest,
} from '@/types/commission'

/**
 * Commission & fees — `/admin/economy/*` (plan.md PF0).
 *
 * ⚠️ Every route here answers **bare JSON**, so the schemas describe the body
 * itself, not `{ success, data }`. Reads measured on staging 2026-12-07;
 * writes from the guide only (plan.md O1), so their replies are parsed
 * loosely and callers refetch instead of trusting them (D5).
 */

const BASE = '/admin/economy'

function pageParams(query: ListParams): Record<string, number> {
  const params: Record<string, number> = {}
  if (query.page && Number.isInteger(query.page) && query.page > 1)
    params['page'] = query.page
  if (query.limit && Number.isInteger(query.limit) && query.limit > 0) {
    /* Measured: above 50 is a 400. */
    params['limit'] = Math.min(query.limit, ECONOMY_PAGE_MAX)
  }
  return params
}

const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {})

/* ------------------------------------------------------------------ *
 * Global config
 * ------------------------------------------------------------------ */

/** The current version — the only source of "current" (plan.md D6). */
export function fetchEconomyConfig(signal?: AbortSignal): Promise<EconomyConfig> {
  return apiClient.get<EconomyConfig>(`${BASE}/rates`, {
    schema: economyConfigSchema,
    resource: 'economy-config',
    ...withSignal(signal),
  })
}

/** Measured: unknown version → 404, non-integer → 400. */
export function fetchConfigVersion(
  version: number,
  signal?: AbortSignal,
): Promise<EconomyConfig> {
  return apiClient.get<EconomyConfig>(`${BASE}/rates/${version}`, {
    schema: economyConfigSchema,
    resource: 'economy-config-version',
    ...withSignal(signal),
  })
}

export function fetchConfigHistory(
  query: ListParams,
  signal?: AbortSignal,
): Promise<EconomyHistory> {
  return apiClient.get<EconomyHistory>(`${BASE}/rates/history`, {
    params: pageParams(query),
    schema: economyHistorySchema,
    resource: 'economy-history',
    ...withSignal(signal),
  })
}

/**
 * Publish a new version (SUPER_ADMIN). ⚠️ Permanent: versions can't be
 * deleted. The guide says `201` with the new version; parsed loosely.
 */
export function publishConfigVersion(payload: PublishConfigRequest): Promise<unknown> {
  return apiClient.post<unknown>(`${BASE}/rates`, {
    body: { ...payload, changeReason: payload.changeReason.trim() },
    schema: economyConfigSchema.partial().passthrough().or(z.unknown()),
    resource: 'economy-publish',
  })
}

/* ------------------------------------------------------------------ *
 * Fee rules
 * ------------------------------------------------------------------ */

export function fetchFeeRules(signal?: AbortSignal): Promise<readonly FeeRule[]> {
  return apiClient.get<FeeRule[]>(`${BASE}/fee-rules`, {
    schema: feeRulesSchema,
    resource: 'economy-fee-rules',
    ...withSignal(signal),
  })
}

/** Create or replace the rule for one method (SUPER_ADMIN). */
export function saveFeeRule(
  method: PayoutMethod,
  payload: FeeRuleRequest,
): Promise<unknown> {
  const description = payload.description?.trim()
  return apiClient.put<unknown>(`${BASE}/fee-rules/${method}`, {
    body: {
      flatMinor: payload.flatMinor,
      bps: payload.bps,
      isActive: payload.isActive,
      ...(description ? { description } : {}),
    },
    schema: feeRuleSchema.partial().passthrough().or(z.unknown()),
    resource: 'economy-fee-rule-save',
  })
}

/* ------------------------------------------------------------------ *
 * VIP host overrides
 * ------------------------------------------------------------------ */

export function fetchOverrides(
  query: ListParams,
  signal?: AbortSignal,
): Promise<EconomyOverridePage> {
  return apiClient.get<EconomyOverridePage>(`${BASE}/overrides`, {
    params: pageParams(query),
    schema: economyOverridePageSchema,
    resource: 'economy-overrides',
    ...withSignal(signal),
  })
}

/** ⚠️ `hostProfileId` is the Live host row's `id`, not its `userId`. */
export function saveOverride(
  hostProfileId: string,
  payload: OverrideRequest,
): Promise<EconomyOverride | unknown> {
  return apiClient.put<unknown>(
    `${BASE}/overrides/${encodeURIComponent(hostProfileId)}`,
    {
      body: { ...payload, reason: payload.reason.trim() },
      schema: economyOverrideSchema.or(z.unknown()),
      resource: 'economy-override-save',
    },
  )
}

/** Revert the host to the global rates. */
export function deleteOverride(hostProfileId: string): Promise<unknown> {
  return apiClient.delete<unknown>(
    `${BASE}/overrides/${encodeURIComponent(hostProfileId)}`,
    {
      schema: deleteOverrideResponseSchema,
      resource: 'economy-override-delete',
    },
  )
}

/* ------------------------------------------------------------------ *
 * Revenue report
 * ------------------------------------------------------------------ */

/**
 * Both dates are optional (none = all time). Send full ISO timestamps: plain
 * dates are a 400, and start after end answers all zeros (plan.md D8).
 */
export function fetchRevenueReport(
  query: RevenueReportQuery,
  signal?: AbortSignal,
): Promise<RevenueReport> {
  const params: Record<string, string> = {}
  if (query.startDate) params['startDate'] = query.startDate
  if (query.endDate) params['endDate'] = query.endDate
  return apiClient.get<RevenueReport>(`${BASE}/reports/revenue`, {
    params,
    schema: revenueReportSchema,
    resource: 'economy-revenue-report',
    ...withSignal(signal),
  })
}

/* ------------------------------------------------------------------ *
 * Quick revenue share (PF5) — uses the host's `userId`
 * ------------------------------------------------------------------ */

export function setHostRevenueShare(
  userId: string,
  payload: RevenueShareRequest,
): Promise<unknown> {
  return apiClient.patch<unknown>(
    `/admin/live/hosts/${encodeURIComponent(userId)}/revenue-share`,
    {
      body: {
        revenueSharePercent: payload.revenueSharePercent,
        reason: payload.reason.trim(),
      },
      schema: z.unknown(),
      resource: 'host-revenue-share',
    },
  )
}
