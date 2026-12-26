import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { queryKeys } from '@/api/queryKeys'
import type { SmtpSettings, TestSmtpPayload, UpdateSmtpPayload } from '@/types/smtp'

import { fetchSmtpSettings, sendTestEmail, updateSmtpSettings } from '../api'

/**
 * `GET /admin/settings/smtp` (root plan.md M1).
 *
 * Always refetched on mount: another Super Admin may have saved or tested
 * since, and the diagnostics box must show the server's latest record.
 */
export function useSmtpSettingsQuery() {
  return useQuery({
    queryKey: queryKeys.configuration.smtp,
    queryFn: ({ signal }) => fetchSmtpSettings(signal),
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
  })
}

/**
 * `PATCH /admin/settings/smtp` (root plan.md M2).
 *
 * The response is the full record, so it goes straight into the cache before
 * the refetch — the page never shows the old values for a frame.
 */
export function useSmtpMutation(
  onSaved?: (settings: SmtpSettings, payload: UpdateSmtpPayload) => void,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['configuration', 'smtp', 'update'],
    mutationFn: (payload: UpdateSmtpPayload) => updateSmtpSettings(payload),
    retry: false,
    onSuccess: async ({ settings }, payload) => {
      queryClient.setQueryData(queryKeys.configuration.smtp, settings)
      onSaved?.(settings, payload)
      await queryClient.invalidateQueries({ queryKey: queryKeys.configuration.smtp })
    },
  })
}

/**
 * `POST /admin/settings/smtp/test` (root plan.md M3, E9).
 *
 * Success or failure, the server writes its diagnostics, so the settings are
 * refetched either way and the "Last test email" card shows its own record.
 */
export function useSendTestEmail() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['configuration', 'smtp', 'test'],
    mutationFn: (payload: TestSmtpPayload) => sendTestEmail(payload),
    retry: false,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.configuration.smtp }),
  })
}
