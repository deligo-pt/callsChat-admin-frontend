import { z } from 'zod'

import type { SortOrder } from '@/types/common'

/**
 * The user-directory query.
 *
 * ⚠️ Every key here is a filter **verified to actually work** against the live
 * API (plan.md §10.4). That verification mattered: the API returns 200 for
 * unknown query parameters instead of rejecting them, so four filters the
 * Phase 3 spec calls for — registration date range, restriction type, Host
 * flag, and `q` — look functional but silently return unfiltered results.
 *
 * They are therefore deliberately absent rather than wired up to a control
 * that would lie to the operator. `UNSUPPORTED_FILTERS` documents them, the
 * UI explains the gap, and 3A′ #2 tracks the fix.
 */
export interface UserListParams {
  readonly page: number
  readonly limit: number
  readonly sortBy: string
  readonly sortOrder: SortOrder
  readonly search?: string | undefined
  readonly status?: string | undefined
  readonly role?: string | undefined
  readonly accountType?: string | undefined
  readonly hasRestrictions?: string | undefined
  /*
   * Working on staging since 22 Dec 2026 (plan.md Part 2, §U2). The controls
   * arrive in U3; until then nothing sends them.
   */
  readonly createdFrom?: string | undefined
  readonly createdTo?: string | undefined
  readonly phoneVerified?: string | undefined
  readonly isVerified?: string | undefined
  readonly country?: string | undefined
  readonly [key: string]: string | number | boolean | undefined
}

/**
 * Filters the Phase 3 spec requires that the backend does not implement.
 *
 * Kept as data so the UI can render one honest, self-updating notice instead
 * of a hard-coded sentence that drifts as the backend catches up. Delete an
 * entry the day its endpoint support lands.
 *
 * Re-measured 22 Dec 2026 (plan.md Part 2, §U2): the registration date range
 * and "No restrictions" now work and left this list; restriction *type* is
 * still not a server filter.
 */
export const UNSUPPORTED_FILTERS: readonly { label: string; note: string }[] = [
  { label: 'Restriction type', note: 'not implemented server-side' },
]

/* ------------------------------------------------------------------ *
 * Registration date (plan.md Part 2, U3, E6)
 * ------------------------------------------------------------------ */

/** The URL keeps calendar days; the request gets Dhaka-day timestamps. */
export const REGISTERED_KEYS = ['registeredFrom', 'registeredTo'] as const

const calendarDay = z.iso.date()

/**
 * Only a real `YYYY-MM-DD` reaches the request. Staging accepts junk like
 * `12/01/2026` with a 200 and filters by something (O5), so a pasted link
 * must not be able to send one.
 */
export function isCalendarDay(value: string | null | undefined): value is string {
  return calendarDay.safeParse(value).success
}

const DHAKA_OFFSET = '+06:00'

/** First instant of a Dhaka day, as the UTC ISO time the API takes. */
export function dhakaDayStart(day: string): string {
  return new Date(`${day}T00:00:00.000${DHAKA_OFFSET}`).toISOString()
}

/** Last instant of a Dhaka day. */
export function dhakaDayEnd(day: string): string {
  return new Date(`${day}T23:59:59.999${DHAKA_OFFSET}`).toISOString()
}

/** A picked calendar Date (local) → `YYYY-MM-DD`. */
export function toCalendarDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * `YYYY-MM-DD` → a Date the picker shows as that day. Local noon, so the
 * same date reads back in any time zone within ±11 h (the PF4 lesson: a
 * local midnight formatted in UTC showed the day before).
 */
export function fromCalendarDay(day: string): Date {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number]
  return new Date(year, month - 1, date, 12)
}

/* ------------------------------------------------------------------ *
 * Yes / no filters
 * ------------------------------------------------------------------ */

export const BOOLEAN_FILTER_VALUES = ['true', 'false'] as const

/** "Verified" means KYC for a person and KYB for a business. */
export const VERIFIED_LABELS: Readonly<Record<UserTab, string>> = {
  all: 'Verified (KYC / KYB)',
  personal: 'KYC verified',
  business: 'Business verified',
}

/**
 * The Host filter, which the **browser** applies (plan.md §3, T0).
 *
 * ⚠️ `isHost` is not filterable server-side: `?isHost=` returns 0 users for
 * every value, and `isHost` itself is false for every user (H1, H2). So the
 * roster on `/admin/live/hosts` decides — see `useUserDirectory`. Kept out of
 * `UserListParams` so it can never reach the API.
 */
export const HOST_FILTER_VALUES = ['host', 'user'] as const
export type HostFilter = (typeof HOST_FILTER_VALUES)[number]

/** Server default is `createdAt` descending — newest accounts first. */
export const DEFAULT_SORT_BY = 'createdAt'
export const DEFAULT_SORT_ORDER: SortOrder = 'desc'

/**
 * The API's own `sortBy` allowlist, taken verbatim from its rejection message
 * for an unknown field. Unlike the filter parameters, `sortBy` IS validated —
 * an unknown value returns 400 rather than being ignored — so this list is
 * authoritative and a drift would surface immediately instead of silently.
 */
export const SORTABLE_FIELDS: readonly string[] = [
  'createdAt',
  'displayName',
  'status',
  'lastActiveAt',
]

/* ------------------------------------------------------------------ *
 * Tabs — All users · Personal users · Business users (plan.md Part 2, E1)
 * ------------------------------------------------------------------ */

/** The `?type=` values. "All users" is the bare `/users`. */
export const USER_TABS = ['all', 'personal', 'business'] as const
export type UserTab = (typeof USER_TABS)[number]

export const USER_TAB_LABELS: Readonly<Record<UserTab, string>> = {
  all: 'All users',
  personal: 'Personal users',
  business: 'Business users',
}

const TAB_ACCOUNT_TYPE: Readonly<Record<UserTab, string | undefined>> = {
  all: undefined,
  personal: 'PERSONAL',
  business: 'BUSINESS',
}

export function isUserTab(value: unknown): value is UserTab {
  return typeof value === 'string' && (USER_TABS as readonly string[]).includes(value)
}

/** What `accountType` a tab sends; `undefined` for All (the API's default). */
export function accountTypeForTab(tab: UserTab): string | undefined {
  return TAB_ACCOUNT_TYPE[tab]
}

/** The tab an old `?accountType=` link belongs on (E3). */
export function tabForAccountType(value: string | null | undefined): UserTab {
  if (value === 'PERSONAL') return 'personal'
  if (value === 'BUSINESS') return 'business'
  return 'all'
}

/**
 * Search text as the API matches it. A leading `@` is dropped: staging finds a
 * business by its handle but not by `@handle`, though the doc says both work
 * (plan.md Part 2, O1).
 */
export function normaliseSearch(value: string): string {
  return value.trim().replace(/^@+/, '').trim()
}
