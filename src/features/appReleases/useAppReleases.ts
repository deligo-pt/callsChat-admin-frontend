import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import {
  commitAppRelease,
  fetchAppReleaseStats,
  fetchAppReleases,
  presignAppRelease,
  promoteAppRelease,
  updateAppRelease,
  type AppReleaseQuery,
} from '@/api/appReleases'
import { queryKeys } from '@/api/queryKeys'
import type {
  CreateAppReleaseRequest,
  PresignRequest,
  UpdateAppReleaseRequest,
} from '@/types/appReleases'

/**
 * Reads and writes for App Releases (plan.md AR0).
 *
 * Every write invalidates everything under `app-releases`: a promote moves the
 * LIVE badge between two rows and changes both apps' stats, and there is no
 * single-release GET to refresh just one row with. Writes never retry — a
 * repeated commit or promote is not harmless.
 */
export function useAppReleases(query: AppReleaseQuery) {
  return useQuery({
    queryKey: queryKeys.appReleases.list({ ...query }),
    queryFn: ({ signal }) => fetchAppReleases(query, signal),
    placeholderData: keepPreviousData,
  })
}

export function useAppReleaseStats() {
  return useQuery({
    queryKey: queryKeys.appReleases.stats(),
    queryFn: ({ signal }) => fetchAppReleaseStats(signal),
  })
}

function useInvalidateAll() {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: queryKeys.appReleases.all })
}

/** Step 1 only. Touches no cache: nothing exists until the commit. */
export function usePresignAppRelease() {
  return useMutation({
    mutationFn: (payload: PresignRequest) => presignAppRelease(payload),
    retry: false,
  })
}

export function useCommitAppRelease() {
  const invalidate = useInvalidateAll()
  return useMutation({
    mutationFn: (payload: CreateAppReleaseRequest) => commitAppRelease(payload),
    retry: false,
    onSuccess: () => invalidate(),
  })
}

export function useUpdateAppRelease() {
  const invalidate = useInvalidateAll()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateAppReleaseRequest }) =>
      updateAppRelease(id, payload),
    retry: false,
    onSuccess: () => invalidate(),
  })
}

export function usePromoteAppRelease() {
  const invalidate = useInvalidateAll()
  return useMutation({
    mutationFn: (id: string) => promoteAppRelease(id),
    retry: false,
    onSuccess: () => invalidate(),
  })
}
