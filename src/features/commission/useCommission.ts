import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import {
  deleteOverride,
  fetchConfigHistory,
  fetchConfigVersion,
  fetchEconomyConfig,
  fetchFeeRules,
  fetchOverrides,
  fetchRevenueReport,
  publishConfigVersion,
  saveFeeRule,
  saveOverride,
} from '@/api/commission'
import { queryKeys } from '@/api/queryKeys'
import type {
  FeeRuleRequest,
  OverrideRequest,
  PayoutMethod,
  PublishConfigRequest,
  RevenueReportQuery,
} from '@/types/commission'
import type { ListParams } from '@/types/common'

/**
 * Reads and writes for Commission & fees (plan.md PF0).
 *
 * Writes never retry (a repeated publish is a second permanent version) and
 * always refetch rather than trust the reply, whose shape is unmeasured
 * (plan.md D5, O1).
 */

export function useEconomyConfig() {
  return useQuery({
    queryKey: queryKeys.economy.config(),
    queryFn: ({ signal }) => fetchEconomyConfig(signal),
  })
}

export function useConfigVersion(version: number | null) {
  return useQuery({
    queryKey: queryKeys.economy.version(version ?? 0),
    queryFn: ({ signal }) => fetchConfigVersion(version ?? 0, signal),
    enabled: version !== null && version > 0,
  })
}

export function useConfigHistory(params: ListParams) {
  return useQuery({
    queryKey: queryKeys.economy.history({ ...params }),
    queryFn: ({ signal }) => fetchConfigHistory(params, signal),
    placeholderData: keepPreviousData,
  })
}

export function useFeeRules() {
  return useQuery({
    queryKey: queryKeys.economy.feeRules(),
    queryFn: ({ signal }) => fetchFeeRules(signal),
  })
}

export function useOverrides(params: ListParams) {
  return useQuery({
    queryKey: queryKeys.economy.overrides({ ...params }),
    queryFn: ({ signal }) => fetchOverrides(params, signal),
    placeholderData: keepPreviousData,
  })
}

export function useRevenueReport(range: RevenueReportQuery) {
  return useQuery({
    queryKey: queryKeys.economy.report({ ...range }),
    queryFn: ({ signal }) => fetchRevenueReport(range, signal),
    placeholderData: keepPreviousData,
  })
}

/** Everything under `economy`, plus the dashboard's rates card. */
function useInvalidateEconomy() {
  const client = useQueryClient()
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: queryKeys.economy.all }),
      client.invalidateQueries({ queryKey: queryKeys.dashboard.economyRates() }),
    ])
}

export function usePublishConfigVersion() {
  const invalidate = useInvalidateEconomy()
  return useMutation({
    mutationFn: (payload: PublishConfigRequest) => publishConfigVersion(payload),
    retry: false,
    onSuccess: () => invalidate(),
  })
}

export function useSaveFeeRule() {
  const invalidate = useInvalidateEconomy()
  return useMutation({
    mutationFn: ({
      method,
      payload,
    }: {
      method: PayoutMethod
      payload: FeeRuleRequest
    }) => saveFeeRule(method, payload),
    retry: false,
    onSuccess: () => invalidate(),
  })
}

export function useSaveOverride() {
  const invalidate = useInvalidateEconomy()
  return useMutation({
    mutationFn: ({
      hostProfileId,
      payload,
    }: {
      hostProfileId: string
      payload: OverrideRequest
    }) => saveOverride(hostProfileId, payload),
    retry: false,
    onSuccess: () => invalidate(),
  })
}

export function useDeleteOverride() {
  const invalidate = useInvalidateEconomy()
  return useMutation({
    mutationFn: (hostProfileId: string) => deleteOverride(hostProfileId),
    retry: false,
    onSuccess: () => invalidate(),
  })
}
