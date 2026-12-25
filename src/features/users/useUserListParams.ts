import { useCallback, useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router'

import { DEFAULT_PAGE_SIZE, type DateRange } from '@/components/data'
import { MAX_PAGE_SIZE, type SortOrder } from '@/types/common'

import {
  accountTypeForTab,
  BOOLEAN_FILTER_VALUES,
  DEFAULT_SORT_BY,
  dhakaDayEnd,
  dhakaDayStart,
  fromCalendarDay,
  isCalendarDay,
  normaliseSearch,
  REGISTERED_KEYS,
  toCalendarDay,
  DEFAULT_SORT_ORDER,
  HOST_FILTER_VALUES,
  isUserTab,
  SORTABLE_FIELDS,
  tabForAccountType,
  type HostFilter,
  type UserListParams,
  type UserTab,
} from './listParams'

/**
 * Filter state, owned by the URL.
 *
 * plan.md §1C: filters live in the query string so a view survives a refresh
 * and can be pasted to a colleague. That also makes the browser back button
 * behave the way an operator expects — undoing the last filter change rather
 * than leaving the page.
 */

const DEFAULTS = {
  page: 1,
  limit: DEFAULT_PAGE_SIZE,
  sortBy: DEFAULT_SORT_BY,
  sortOrder: DEFAULT_SORT_ORDER,
} as const

/**
 * Filter keys the URL may carry, beyond paging, sorting and the tab.
 *
 * `accountType` is not one: the tab owns it (`?type=`, plan.md Part 2, E1),
 * so it is never a chip and "Clear all" never leaves the tab.
 */
export const FILTER_KEYS = [
  'search',
  'status',
  'role',
  'hasRestrictions',
  'phoneVerified',
  'isVerified',
  'country',
  'host',
] as const

/** The tab's URL key. "All users" is the bare `/users`. */
const TAB_KEY = 'type'
/** The pre-tabs filter, still in bookmarks and older links (E3). */
const LEGACY_TYPE_KEY = 'accountType'

/**
 * Values the API would misread are dropped on the way in, so a hand-edited or
 * old link can never show a filter chip that filters nothing — or, worse,
 * the opposite of what it says.
 */
const ACCEPTED: Partial<Record<FilterKey, readonly string[]>> = {
  /* `false` works again on staging since 22 Dec 2026 (plan.md Part 2, O3). */
  hasRestrictions: BOOLEAN_FILTER_VALUES,
  /* Anything else is a 400 that would take the page down. */
  phoneVerified: BOOLEAN_FILTER_VALUES,
  isVerified: BOOLEAN_FILTER_VALUES,
  host: HOST_FILTER_VALUES,
}

export type FilterKey = (typeof FILTER_KEYS)[number]

function readInt(params: URLSearchParams, key: string, fallback: number): number {
  const parsed = Number.parseInt(params.get(key) ?? '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export interface UseUserListParams {
  /** All users · Personal users · Business users. */
  readonly tab: UserTab
  readonly setTab: (tab: UserTab) => void
  /** What is sent to `GET /admin/users` — never the Host filter. */
  readonly params: UserListParams
  /** Applied by the browser, not the API (`useUserDirectory`). */
  readonly hostFilter: HostFilter | undefined
  readonly filters: Readonly<Partial<Record<FilterKey, string>>>
  /** Registered between these Dhaka days; one control, one chip. */
  readonly registered: DateRange | undefined
  readonly setRegistered: (range: DateRange | undefined) => void
  readonly setFilter: (key: FilterKey, value: string | undefined) => void
  readonly setPage: (page: number) => void
  readonly setLimit: (limit: number) => void
  readonly setSort: (field: string, order: SortOrder) => void
  readonly clearAll: () => void
  readonly activeFilterCount: number
}

export function useUserListParams(): UseUserListParams {
  const [searchParams, setSearchParams] = useSearchParams()

  const rawTab = searchParams.get(TAB_KEY)
  const legacyType = searchParams.get(LEGACY_TYPE_KEY)
  /* An old `?accountType=` link reads as its tab straight away… */
  const tab: UserTab = isUserTab(rawTab)
    ? rawTab
    : legacyType
      ? tabForAccountType(legacyType)
      : 'all'

  /* …and the URL is rewritten to the tab form, without a history entry. */
  useEffect(() => {
    if (legacyType === null) return
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete(LEGACY_TYPE_KEY)
        const legacyTab = tabForAccountType(legacyType)
        if (!isUserTab(next.get(TAB_KEY)) && legacyTab !== 'all')
          next.set(TAB_KEY, legacyTab)
        return next
      },
      { replace: true },
    )
  }, [legacyType, setSearchParams])

  const filters = useMemo(() => {
    const result: Partial<Record<FilterKey, string>> = {}
    for (const key of FILTER_KEYS) {
      const value = searchParams.get(key)?.trim()
      const accepted = ACCEPTED[key]
      if (value && (!accepted || accepted.includes(value))) result[key] = value
    }
    /* `@handle` finds nothing on staging; the handle alone does (O1). */
    if (result.search) {
      const search = normaliseSearch(result.search)
      if (search) result.search = search
      else delete result.search
    }
    return result
  }, [searchParams])

  /* Each half is checked on its own: a bad `registeredTo` keeps a good `registeredFrom`. */
  const registeredDays = useMemo(() => {
    const [fromKey, toKey] = REGISTERED_KEYS
    const from = searchParams.get(fromKey)
    const to = searchParams.get(toKey)
    return {
      from: isCalendarDay(from) ? from : undefined,
      to: isCalendarDay(to) ? to : undefined,
    }
  }, [searchParams])

  const registered = useMemo<DateRange | undefined>(() => {
    if (!registeredDays.from && !registeredDays.to) return undefined
    return {
      from: registeredDays.from ? fromCalendarDay(registeredDays.from) : undefined,
      ...(registeredDays.to ? { to: fromCalendarDay(registeredDays.to) } : {}),
    }
  }, [registeredDays])

  const serverFilters = useMemo(() => {
    const { host: _host, ...rest } = filters
    return rest
  }, [filters])

  const params = useMemo<UserListParams>(() => {
    const sortBy = searchParams.get('sortBy') ?? DEFAULTS.sortBy
    const sortOrder = searchParams.get('sortOrder') === 'asc' ? 'asc' : 'desc'

    const accountType = accountTypeForTab(tab)
    return {
      page: readInt(searchParams, 'page', DEFAULTS.page),
      // Clamp to the API's documented ceiling; a larger value is a 400.
      limit: Math.min(readInt(searchParams, 'limit', DEFAULTS.limit), MAX_PAGE_SIZE),
      // Guard the allowlist so a hand-edited URL cannot 400 the whole page.
      sortBy: SORTABLE_FIELDS.includes(sortBy) ? sortBy : DEFAULTS.sortBy,
      sortOrder: sortOrder satisfies SortOrder,
      ...serverFilters,
      ...(accountType ? { accountType } : {}),
      ...(registeredDays.from
        ? { createdFrom: dhakaDayStart(registeredDays.from) }
        : {}),
      ...(registeredDays.to ? { createdTo: dhakaDayEnd(registeredDays.to) } : {}),
    }
  }, [searchParams, serverFilters, tab, registeredDays])

  /**
   * All writes go through here so one rule is enforced everywhere: changing
   * anything except the page returns to page 1. Landing on page 7 of a
   * three-page result is the classic filter bug.
   */
  const update = useCallback(
    (mutate: (next: URLSearchParams) => void, resetPage = true) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current)
          mutate(next)
          if (resetPage) next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  const setFilter = useCallback(
    (key: FilterKey, raw: string | undefined) => {
      const value = key === 'search' && raw ? normaliseSearch(raw) : raw?.trim()
      update((next) => {
        // Empty and "all" mean "no filter" — keep them out of the URL entirely.
        if (!value || value === 'all') next.delete(key)
        else next.set(key, value)
      })
    },
    [update],
  )

  const setRegistered = useCallback(
    (range: DateRange | undefined) => {
      const [fromKey, toKey] = REGISTERED_KEYS
      update((next) => {
        if (range?.from) next.set(fromKey, toCalendarDay(range.from))
        else next.delete(fromKey)
        if (range?.to) next.set(toKey, toCalendarDay(range.to))
        else next.delete(toKey)
      })
    },
    [update],
  )

  const setPage = useCallback(
    (page: number) => {
      update((next) => {
        if (page <= 1) next.delete('page')
        else next.set('page', String(page))
      }, false)
    },
    [update],
  )

  const setLimit = useCallback(
    (limit: number) => {
      update((next) => {
        if (limit === DEFAULTS.limit) next.delete('limit')
        else next.set('limit', String(Math.min(limit, MAX_PAGE_SIZE)))
      })
    },
    [update],
  )

  const setSort = useCallback(
    (field: string, order: SortOrder) => {
      update((next) => {
        if (field === DEFAULTS.sortBy && order === DEFAULTS.sortOrder) {
          next.delete('sortBy')
          next.delete('sortOrder')
          return
        }
        next.set('sortBy', field)
        next.set('sortOrder', order)
      })
    },
    [update],
  )

  /* A new tab keeps search and filters, and starts again at page 1. */
  const setTab = useCallback(
    (next: UserTab) => {
      update((params) => {
        params.delete(LEGACY_TYPE_KEY)
        if (next === 'all') params.delete(TAB_KEY)
        else params.set(TAB_KEY, next)
      })
    },
    [update],
  )

  const clearAll = useCallback(() => {
    update((next) => {
      for (const key of FILTER_KEYS) next.delete(key)
      for (const key of REGISTERED_KEYS) next.delete(key)
    })
  }, [update])

  return {
    tab,
    setTab,
    params,
    hostFilter: filters.host as HostFilter | undefined,
    filters,
    registered,
    setRegistered,
    setFilter,
    setPage,
    setLimit,
    setSort,
    clearAll,
    activeFilterCount: Object.keys(filters).length + (registered ? 1 : 0),
  }
}
