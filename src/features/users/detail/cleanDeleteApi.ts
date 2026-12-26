import { apiClient } from '@/api/client'
import {
  cleanDeletePreviewEnvelope,
  cleanDeleteResultEnvelope,
  type CleanDeletePayload,
  type CleanDeletePreview,
  type CleanDeleteResult,
} from '@/types/cleanDelete'

const path = (userId: string) =>
  `/admin/users/${encodeURIComponent(userId)}/clean-delete`

/**
 * `GET /admin/users/:id/clean-delete/preview` — a dry run; changes nothing.
 * Postman: CallsChat - Super Admin Account Clean Delete > 3. Clean Delete Preview (Dry Run).
 */
export async function fetchCleanDeletePreview(
  userId: string,
  signal?: AbortSignal,
): Promise<CleanDeletePreview> {
  const response = await apiClient.get<{ data: CleanDeletePreview }>(
    `${path(userId)}/preview`,
    { schema: cleanDeletePreviewEnvelope, ...(signal ? { signal } : {}) },
  )
  return response.data
}

/**
 * `DELETE /admin/users/:id/clean-delete` — **permanent**.
 * Postman: same collection > 4. Execute Clean Delete (Standard - Guarded
 * Financial Check) / 5. Execute Clean Delete (With Financial Override).
 */
export async function cleanDeleteUser(
  userId: string,
  payload: CleanDeletePayload,
): Promise<CleanDeleteResult> {
  const response = await apiClient.delete<{ data: CleanDeleteResult }>(path(userId), {
    body: {
      confirmUserId: payload.confirmUserId,
      reason: payload.reason.trim(),
      forceDeleteFinancialRecords: payload.forceDeleteFinancialRecords ?? false,
    },
    schema: cleanDeleteResultEnvelope,
  })
  return response.data
}
