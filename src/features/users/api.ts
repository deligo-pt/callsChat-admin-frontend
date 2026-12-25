import { apiClient, downloadFile } from '@/api/client'
import { envelopeSchema, paginatedSchema, type Paginated } from '@/types/common'
import {
  userDetailSchema,
  userSummarySchema,
  type AccountType,
  type UserDetail,
  type UserRole,
  type UserSummary,
} from '@/types/identity'

import type { UserListParams } from './listParams'

const userListSchema = paginatedSchema(userSummarySchema)

/**
 * `GET /admin/users` (plan.md §10.3).
 *
 * The response is contract-validated. A user list is not finance data, but it
 * is the first surface built against the verified contract and a silent shape
 * change here would propagate into every module that copies this pattern —
 * an explicit failure is cheaper to diagnose than a table of blank cells.
 */
export async function fetchUsers(
  params: UserListParams,
  signal?: AbortSignal,
): Promise<Paginated<UserSummary>> {
  /*
   * Undefined entries are dropped rather than passed through. The client would
   * skip them anyway, but under `exactOptionalPropertyTypes` an explicit
   * `search: undefined` is a different type from an absent key — and dropping
   * them here also keeps the query string free of empty parameters.
   */
  const query: Record<string, string | number | boolean> = {}
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query[key] = value
  }

  return apiClient.get<Paginated<UserSummary>>('/admin/users', {
    params: query,
    schema: userListSchema,
    resource: 'users',
    ...(signal ? { signal } : {}),
  })
}

const userDetailEnvelope = envelopeSchema(userDetailSchema)

/**
 * `GET /admin/users/:id` (plan.md §10.3).
 *
 * The response is contract-validated. Its six groups map 1:1 onto the detail
 * tabs, so the screen binds straight to them with no client-side reshaping.
 */
export async function fetchUser(
  userId: string,
  signal?: AbortSignal,
): Promise<UserDetail> {
  const response = await apiClient.get<{ data: UserDetail }>(
    `/admin/users/${encodeURIComponent(userId)}`,
    {
      schema: userDetailEnvelope,
      resource: 'user',
      ...(signal ? { signal } : {}),
    },
  )
  return response.data
}

/** CSV for spreadsheets, JSON for tools (doc §5). */
export type UserExportFormat = 'csv' | 'json'

export interface UserExportResult {
  readonly filename: string
  /** Rows in the file, when the panel can tell (O2); `null` otherwise. */
  readonly rows: number | null
}

/** Today in Dhaka, `YYYY-MM-DD` — the date in the file name. */
export function dhakaToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** `personal_users_export_2026-12-22.csv`, the server's own pattern (doc §5). */
export function exportFilename(
  accountType: string | undefined,
  format: UserExportFormat,
  now: Date = new Date(),
): string {
  const scope =
    accountType === 'PERSONAL'
      ? 'personal'
      : accountType === 'BUSINESS'
        ? 'business'
        : 'all'
  return `${scope}_users_export_${dhakaToday(now)}.${format}`
}

/**
 * `GET /admin/users/export` — the contact list (plan.md Part 2, U4).
 *
 * Honours the SAME filters as the directory, tab included, so what downloads
 * is exactly what the operator is looking at. Needs `USER_EXPORT` (a Super
 * Admin always has it); the server logs every export as `user.pii_export`.
 *
 * ⚠️ The file holds **full phone numbers and emails** — the marketing list.
 *
 * Name and row count: staging's CORS exposes neither `Content-Disposition`
 * nor `X-Total-Exported` (O2), so the name is built here in the server's
 * pattern, and the count comes from JSON's `total` or, for CSV, the header
 * when it is readable.
 */
export async function exportUsers(
  params: UserListParams,
  format: UserExportFormat = 'csv',
): Promise<UserExportResult> {
  const query: Record<string, string | number | boolean> = { format }
  for (const [key, value] of Object.entries(params)) {
    // Paging is meaningless for an export — it returns the whole filtered set.
    // Sort is kept: the export takes `sortBy` / `sortOrder` too (doc §3).
    if (key === 'page' || key === 'limit') continue
    if (value !== undefined && value !== '') query[key] = value
  }

  const result = await downloadFile('/admin/users/export', {
    params: query,
    fallbackFilename: exportFilename(params.accountType, format),
  })

  let rows: number | null = null
  if (format === 'json') {
    try {
      const body = JSON.parse(await result.blob.text()) as { total?: unknown }
      if (typeof body.total === 'number') rows = body.total
    } catch {
      rows = null
    }
  } else {
    const header = Number.parseInt(result.headers.get('X-Total-Exported') ?? '', 10)
    if (Number.isFinite(header)) rows = header
  }
  return { filename: result.filename, rows }
}

/** `POST /admin/users` — provisioning. */
export interface CreateUserPayload {
  readonly displayName: string
  readonly phone: string
  readonly email?: string
  readonly password?: string
  readonly role?: UserRole
  readonly accountType?: AccountType
  /** Only these two are accepted at creation time. */
  readonly status?: 'ACTIVE' | 'PENDING_VERIFICATION'
}

export async function createUser(payload: CreateUserPayload): Promise<void> {
  await apiClient.post<unknown>('/admin/users', { body: payload })
}
