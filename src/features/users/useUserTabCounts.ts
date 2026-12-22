import { useQueries } from '@tanstack/react-query'

import { queryKeys } from '@/api/queryKeys'

import { fetchUsers } from './api'
import {
  accountTypeForTab,
  DEFAULT_SORT_BY,
  DEFAULT_SORT_ORDER,
  USER_TABS,
  type UserTab,
} from './listParams'

/**
 * How many accounts each tab holds — the badge on "Personal users 440"
 * (plan.md Part 2, U1).
 *
 * The whole tab, not the filtered view: the tab label names the group, and the
 * list itself says how many match the filters. One `limit=1` read per tab,
 * cached for a minute; a user created or deleted refreshes it with the rest
 * of `queryKeys.users`. A failed count leaves its badge off rather than
 * showing a wrong number.
 */
export function useUserTabCounts(
  enabled = true,
): Readonly<Partial<Record<UserTab, number>>> {
  const results = useQueries({
    queries: USER_TABS.map((tab) => {
      const accountType = accountTypeForTab(tab)
      const params = {
        page: 1,
        limit: 1,
        sortBy: DEFAULT_SORT_BY,
        sortOrder: DEFAULT_SORT_ORDER,
        ...(accountType ? { accountType } : {}),
      }
      return {
        queryKey: queryKeys.users.list({ tabCount: tab }),
        queryFn: ({ signal }: { signal: AbortSignal }) => fetchUsers(params, signal),
        select: (page: Awaited<ReturnType<typeof fetchUsers>>) => page.pagination.total,
        staleTime: 60_000,
        retry: false,
        enabled,
      }
    }),
  })

  const counts: Partial<Record<UserTab, number>> = {}
  USER_TABS.forEach((tab, index) => {
    const total = results[index]?.data
    if (typeof total === 'number') counts[tab] = total
  })
  return counts
}
