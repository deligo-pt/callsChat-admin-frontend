import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'

import type { AppReleaseQuery } from '@/api/appReleases'
import { DEFAULT_PAGE_SIZE } from '@/components/data'
import {
  isAppReleaseStatus,
  isAppType,
  MAX_RELEASE_LIMIT,
  type AppReleaseStatus,
  type AppType,
} from '@/types/appReleases'

/**
 * The version history's filters, kept in the URL so a refresh or a shared link
 * shows the same view (plan.md AR1). Unknown values fall back to "all" rather
 * than reaching the API, where they would be a 400 for the whole request.
 */

export const ALL = 'ALL' as const
export type AppFilter = AppType | typeof ALL
export type StatusFilter = AppReleaseStatus | typeof ALL

function readInt(params: URLSearchParams, key: string, fallback: number): number {
  const parsed = Number.parseInt(params.get(key) ?? '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export function useAppReleaseParams() {
  const [params, setParams] = useSearchParams()

  const rawApp = params.get('app')
  const app: AppFilter = isAppType(rawApp) ? rawApp : ALL
  const rawStatus = params.get('status')
  const status: StatusFilter = isAppReleaseStatus(rawStatus) ? rawStatus : ALL
  const search = params.get('search')?.trim() || undefined
  const page = readInt(params, 'page', 1)
  const limit = Math.min(readInt(params, 'limit', DEFAULT_PAGE_SIZE), MAX_RELEASE_LIMIT)

  const query = useMemo<AppReleaseQuery>(
    () => ({
      page,
      limit,
      ...(app !== ALL ? { appType: app } : {}),
      ...(status !== ALL ? { status } : {}),
      ...(search ? { search } : {}),
    }),
    [page, limit, app, status, search],
  )

  const update = useCallback(
    (mutate: (next: URLSearchParams) => void, resetPage = true) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          mutate(next)
          if (resetPage) next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  const set = useCallback(
    (key: string, value: string | undefined) =>
      update((next) => {
        if (!value || value === ALL) next.delete(key)
        else next.set(key, value)
      }),
    [update],
  )

  return {
    query,
    app,
    status,
    search,
    page,
    limit,
    filtered: status !== ALL || Boolean(search),
    setApp: (value: string) => set('app', value),
    setStatus: (value: string) => set('status', value),
    setSearch: (value: string | undefined) => set('search', value),
    setPage: (value: number) =>
      update((next) => {
        if (value <= 1) next.delete('page')
        else next.set('page', String(value))
      }, false),
    setLimit: (value: number) =>
      set('limit', value === DEFAULT_PAGE_SIZE ? undefined : String(value)),
    clearFilters: () =>
      update((next) => {
        next.delete('status')
        next.delete('search')
      }),
  }
}
