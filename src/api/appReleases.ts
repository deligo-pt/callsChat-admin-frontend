import type { z } from 'zod'

import { apiClient } from '@/api/client'
import { uploadToStorage, type UploadOptions } from '@/api/storageUpload'
import { API_URL } from '@/env'
import type { Pagination } from '@/types/common'
import {
  APK_CONTENT_TYPE,
  appReleaseEnvelopeSchema,
  appReleaseListSchema,
  appReleaseStatsEnvelopeSchema,
  isAppPlatform,
  isAppReleaseStatus,
  isAppType,
  MAX_RELEASE_LIMIT,
  presignEnvelopeSchema,
  type AppRelease,
  type AppReleaseStats,
  type CreateAppReleaseRequest,
  type PresignRequest,
  type PresignResponse,
  type UpdateAppReleaseRequest,
} from '@/types/appReleases'

/**
 * App Releases — admin side (plan.md AR0).
 *
 * Every query value is checked on the way out: an unknown `appType`, `status`
 * or `platform`, or `limit` over 100, is a 400 for the whole request (measured
 * 2026-11-29). "All" means leaving the filter out.
 *
 * ⚠️ There is no `GET /admin/app-releases/:id` (measured: `ROUTE_NOT_FOUND`).
 * The list is the only read of a row, so every write invalidates it.
 */

const BASE = '/admin/app-releases'
const one = (id: string) => `${BASE}/${encodeURIComponent(id)}`

export interface AppReleaseQuery {
  readonly appType?: string | undefined
  readonly platform?: string | undefined
  readonly status?: string | undefined
  readonly search?: string | undefined
  readonly page?: number | undefined
  readonly limit?: number | undefined
}

export function appReleaseParams(
  query: AppReleaseQuery,
): Record<string, string | number> {
  const params: Record<string, string | number> = {}
  if (isAppType(query.appType)) params['appType'] = query.appType
  if (isAppPlatform(query.platform)) params['platform'] = query.platform
  if (isAppReleaseStatus(query.status)) params['status'] = query.status
  const search = query.search?.trim()
  if (search) params['search'] = search
  if (query.page && Number.isInteger(query.page) && query.page > 1)
    params['page'] = query.page
  if (query.limit && Number.isInteger(query.limit) && query.limit > 0) {
    params['limit'] = Math.min(query.limit, MAX_RELEASE_LIMIT)
  }
  return params
}

export interface AppReleasePage {
  readonly data: readonly AppRelease[]
  readonly pagination: Pagination
}

export async function fetchAppReleases(
  query: AppReleaseQuery,
  signal?: AbortSignal,
): Promise<AppReleasePage> {
  const response = await apiClient.get<z.infer<typeof appReleaseListSchema>>(BASE, {
    params: appReleaseParams(query),
    schema: appReleaseListSchema,
    resource: 'app-releases',
    ...(signal ? { signal } : {}),
  })
  return { data: response.data, pagination: response.pagination }
}

export async function fetchAppReleaseStats(
  signal?: AbortSignal,
): Promise<AppReleaseStats> {
  const response = await apiClient.get<z.infer<typeof appReleaseStatsEnvelopeSchema>>(
    `${BASE}/stats`,
    {
      schema: appReleaseStatsEnvelopeSchema,
      resource: 'app-release-stats',
      ...(signal ? { signal } : {}),
    },
  )
  return response.data
}

/**
 * Step 1: check the version is free and get a 15-minute pre-signed PUT.
 * Guide: `409 DUPLICATE_VERSION_NAME` / `DUPLICATE_VERSION_CODE` (not measured).
 */
export async function presignAppRelease(
  payload: PresignRequest,
): Promise<PresignResponse> {
  const response = await apiClient.post<z.infer<typeof presignEnvelopeSchema>>(
    `${BASE}/presign`,
    {
      body: { platform: 'ANDROID', ...payload },
      schema: presignEnvelopeSchema,
      resource: 'app-release-presign',
    },
  )
  return response.data
}

/** Step 2: the bytes go straight to storage, never through our API. */
export function uploadApk(
  uploadUrl: string,
  file: File,
  contentType: string = APK_CONTENT_TYPE,
  onProgress?: (percent: number, loadedBytes: number, totalBytes: number) => void,
  options: UploadOptions = {},
): Promise<void> {
  return uploadToStorage(uploadUrl, file, onProgress, contentType, options)
}

/**
 * Step 3: record the uploaded file. Guide: `201`, `400 APK_NOT_UPLOADED` when
 * storage has no object at `storageKey`, `409 DUPLICATE_RELEASE` on a race.
 */
export async function commitAppRelease(
  payload: CreateAppReleaseRequest,
): Promise<AppRelease> {
  const response = await apiClient.post<z.infer<typeof appReleaseEnvelopeSchema>>(
    BASE,
    {
      body: { platform: 'ANDROID', ...payload },
      schema: appReleaseEnvelopeSchema,
      resource: 'app-release-create',
    },
  )
  return response.data
}

/** Guide: `400 CANNOT_DISABLE_LATEST_RELEASE` for DISABLED/DRAFT on the live build. */
export async function updateAppRelease(
  id: string,
  payload: UpdateAppReleaseRequest,
): Promise<AppRelease> {
  const response = await apiClient.patch<z.infer<typeof appReleaseEnvelopeSchema>>(
    one(id),
    {
      body: { ...payload },
      schema: appReleaseEnvelopeSchema,
      resource: 'app-release-update',
    },
  )
  return response.data
}

/** Makes `id` the live download for its app; the previous live build is kept. */
export async function promoteAppRelease(id: string): Promise<AppRelease> {
  const response = await apiClient.post<z.infer<typeof appReleaseEnvelopeSchema>>(
    `${one(id)}/promote`,
    {
      schema: appReleaseEnvelopeSchema,
      resource: 'app-release-promote',
    },
  )
  return response.data
}

/**
 * The public download of one build (`302` to storage). No login needed.
 * ⚠️ Every open counts as a download (plan.md D11, O6).
 */
export function appReleaseDownloadUrl(id: string): string {
  return `${API_URL}/app-releases/download/${encodeURIComponent(id)}`
}
