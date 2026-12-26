import { Info, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { isAppError } from '@/api/errors'
import { ROUTES } from '@/app/routes'
import { PERMISSIONS } from '@/auth/permissions'
import { useAuth } from '@/auth/useAuth'
import {
  DataList,
  DateRangePicker,
  ExportButton,
  FilterBar,
  Pagination,
  type AppliedFilter,
} from '@/components/data'
import { DetailTabs, PageHeader } from '@/components/display'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'

import { formatDate } from '@/lib/datetime'
import { formatCount } from '@/lib/format'
import { resolveStatus } from '@/lib/status'
import { cleanDeleteResultSchema, type CleanDeleteResult } from '@/types/cleanDelete'
import { accountStatusSchema, userRoleSchema, type UserSummary } from '@/types/identity'

import { exportUsers } from './api'
import { CreateUserAction } from './CreateUserAction'
import { CleanDeleteSummary } from './detail/CleanDeleteSummary'
import {
  isUserTab,
  UNSUPPORTED_FILTERS,
  USER_TAB_LABELS,
  VERIFIED_LABELS,
  USER_TABS,
  type UserTab,
} from './listParams'
import { UserRowMenu } from './UserRowMenu'
import { useUserDirectory } from './useUserDirectory'
import { useUserListParams, type FilterKey } from './useUserListParams'
import { userColumnsFor } from './userColumns'
import { useUserTabCounts } from './useUserTabCounts'

const STATUS_OPTIONS = accountStatusSchema.options
const ROLE_OPTIONS = userRoleSchema.options

/* "No restrictions" is back: `false` works on staging since 22 Dec 2026 (O3). */
const RESTRICTION_OPTIONS = [
  { value: 'true', label: 'Has restrictions' },
  { value: 'false', label: 'No restrictions' },
] as const

const YES_NO_OPTIONS = [
  { value: 'true', label: 'Verified' },
  { value: 'false', label: 'Not verified' },
] as const

/** What the search box matches, per tab (doc §3). */
const SEARCH_HINTS: Readonly<Record<UserTab, string>> = {
  all: 'Name, username, email, phone or company',
  personal: 'Name, username, email or phone',
  business: 'Name, company, @handle, email or phone',
}

const HOST_OPTIONS = [
  { value: 'host', label: 'Hosts' },
  { value: 'user', label: 'Non-hosts' },
] as const

const FILTER_LABELS: Readonly<Record<FilterKey, string>> = {
  search: 'Search',
  status: 'Status',
  role: 'Role',
  hasRestrictions: 'Restrictions',
  phoneVerified: 'Phone',
  isVerified: 'Verified',
  country: 'Country',
  host: 'Host',
}

/** A labelled select that reads and writes one URL-backed filter. */
function FilterSelect({
  id,
  label,
  value,
  onChange,
  children,
}: {
  id: string
  label: string
  value: string | undefined
  onChange: (value: string) => void
  children: React.ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-caption text-foreground-muted">
        {label}
      </Label>
      <Select value={value ?? 'all'} onValueChange={onChange}>
        {/* Full width in the mobile filter sheet, fixed on desktop. */}
        <SelectTrigger id={id} className="w-full lg:w-[11rem]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>{children}</SelectContent>
      </Select>
    </div>
  )
}

/** What the list calls its rows, per tab — "No business users yet". */
const TAB_NOUN: Readonly<Record<UserTab, string>> = {
  all: 'users',
  personal: 'personal users',
  business: 'business users',
}

/**
 * User directory — `/users`, with three tabs (plan.md Part 2, U1):
 * All users · Personal users · Business users, kept in `?type=`.
 *
 * plan.md Phase 3A. Every data operation is server-driven: the browser never
 * sorts, filters or paginates a set it holds. `DataList` renders the table at
 * `lg` and cards below it from one column definition, and `FilterBar` moves
 * the controls into a bottom sheet on mobile.
 */
/** A clean delete's result, handed over by the record page as it left (D3). */
function readCleanDeleteResult(state: unknown): CleanDeleteResult | null {
  if (!state || typeof state !== 'object' || !('cleanDeleteResult' in state))
    return null
  const parsed = cleanDeleteResultSchema.safeParse(state.cleanDeleteResult)
  return parsed.success ? parsed.data : null
}

export function UsersListPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [cleanDeleted, setCleanDeleted] = useState(() =>
    readCleanDeleteResult(location.state),
  )
  /*
   * Read once, then dropped from history, so a reload or Back doesn't show
   * the summary again.
   */
  useEffect(() => {
    if (readCleanDeleteResult(location.state)) {
      void navigate(`${location.pathname}${location.search}`, {
        replace: true,
        state: null,
      })
    }
  }, [location.state, location.pathname, location.search, navigate])
  const { can, ready } = useAuth()
  const [exporting, setExporting] = useState(false)
  const canFilterHosts = can(PERMISSIONS.hostApplicationsView)
  const {
    tab,
    setTab,
    params,
    hostFilter: requestedHostFilter,
    filters,
    registered,
    setRegistered,
    setFilter,
    setPage,
    setLimit,
    setSort,
    clearAll,
    activeFilterCount,
  } = useUserListParams()

  /*
   * The Host filter needs the host roster, which only `host_applications.view`
   * may read. Without it the control is absent and a `?host=` link is ignored.
   */
  const hostFilter = canFilterHosts ? requestedHostFilter : undefined
  /*
   * Until the session is known, "may read the roster" reads as no — so a
   * `?host=` link would first load everyone. Wait for it instead.
   */
  const query = useUserDirectory(params, hostFilter, !requestedHostFilter || ready)

  const counts = useUserTabCounts()
  const rows = query.data?.data ?? []
  const pagination = query.data?.pagination

  /*
   * The export honours the live filters, so the confirmation has to say WHICH
   * filters — "export 22 users" reads very differently from "export all 22,000".
   */
  const tabLabel = USER_TAB_LABELS[tab]
  const exportScope =
    activeFilterCount === 0
      ? `${tabLabel}, unfiltered`
      : `${tabLabel} matching the ${activeFilterCount} active filter${
          activeFilterCount === 1 ? '' : 's'
        }`
  const noun = TAB_NOUN[tab]

  const appliedChips: AppliedFilter[] = Object.entries(filters)
    .filter(([key]) => key !== 'host' || hostFilter)
    .map(([key, value]) => {
      const filterKey = key as FilterKey
      let display = value

      if (filterKey === 'status') display = resolveStatus('user', value).label
      if (filterKey === 'hasRestrictions')
        display = value === 'true' ? 'Has restrictions' : 'No restrictions'
      if (filterKey === 'phoneVerified' || filterKey === 'isVerified')
        display = value === 'true' ? 'Verified' : 'Not verified'
      if (filterKey === 'host') display = value === 'host' ? 'Hosts' : 'Non-hosts'

      const label =
        filterKey === 'isVerified' ? VERIFIED_LABELS[tab] : FILTER_LABELS[filterKey]
      return { id: filterKey, label, value: display }
    })
  /* One chip for the range, as Feedback does: it is one control. */
  if (registered) {
    appliedChips.push({
      id: 'registered',
      label: 'Registered',
      value: `${registered.from ? formatDate(registered.from) : '…'} – ${
        registered.to ? formatDate(registered.to) : '…'
      }`,
    })
  }

  const list = (
    <div className="space-y-6">
      <FilterBar
        applied={appliedChips}
        onRemove={(id) => {
          if (id === 'registered') setRegistered(undefined)
          else setFilter(id as FilterKey, undefined)
        }}
        onClearAll={clearAll}
        search={
          <div className="space-y-1.5">
            <Label htmlFor="user-search" className="text-caption text-foreground-muted">
              Search
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-foreground-subtle"
                aria-hidden="true"
              />
              <Input
                id="user-search"
                type="search"
                className="pl-9"
                placeholder={SEARCH_HINTS[tab]}
                defaultValue={filters.search ?? ''}
                /*
                 * Committed on Enter or blur rather than per keystroke.
                 * The URL is the state store here, and writing a history
                 * entry and a request for every character would be both
                 * noisy and slow.
                 */
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    setFilter('search', event.currentTarget.value.trim())
                  }
                }}
                onBlur={(event) =>
                  setFilter('search', event.currentTarget.value.trim())
                }
              />
            </div>
          </div>
        }
      >
        <FilterSelect
          id="filter-status"
          label="Status"
          value={filters.status}
          onChange={(value) => setFilter('status', value)}
        >
          <SelectItem value="all">All statuses</SelectItem>
          {STATUS_OPTIONS.map((status) => (
            <SelectItem key={status} value={status}>
              {resolveStatus('user', status).label}
            </SelectItem>
          ))}
        </FilterSelect>

        <FilterSelect
          id="filter-restrictions"
          label="Restrictions"
          value={filters.hasRestrictions}
          onChange={(value) => setFilter('hasRestrictions', value)}
        >
          <SelectItem value="all">Any</SelectItem>
          {RESTRICTION_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </FilterSelect>

        <FilterSelect
          id="filter-phone-verified"
          label="Phone"
          value={filters.phoneVerified}
          onChange={(value) => setFilter('phoneVerified', value)}
        >
          <SelectItem value="all">Any</SelectItem>
          {YES_NO_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </FilterSelect>

        <FilterSelect
          id="filter-verified"
          label={VERIFIED_LABELS[tab]}
          value={filters.isVerified}
          onChange={(value) => setFilter('isVerified', value)}
        >
          <SelectItem value="all">Any</SelectItem>
          {YES_NO_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </FilterSelect>

        {canFilterHosts ? (
          <FilterSelect
            id="filter-host"
            label="Host"
            value={hostFilter}
            onChange={(value) => setFilter('host', value)}
          >
            <SelectItem value="all">Everyone</SelectItem>
            {HOST_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </FilterSelect>
        ) : null}

        <FilterSelect
          id="filter-role"
          label="Role"
          value={filters.role}
          onChange={(value) => setFilter('role', value)}
        >
          <SelectItem value="all">All roles</SelectItem>
          {ROLE_OPTIONS.map((role) => (
            <SelectItem key={role} value={role}>
              {resolveStatus('user', role).label}
            </SelectItem>
          ))}
        </FilterSelect>

        <div className="space-y-1.5">
          <Label
            htmlFor="filter-country"
            className="text-caption text-foreground-muted"
          >
            Country
          </Label>
          <Input
            id="filter-country"
            className="w-full lg:w-[11rem]"
            placeholder="e.g. Bangladesh"
            defaultValue={filters.country ?? ''}
            /* `key` resets the box when the chip or "Clear all" removes it. */
            key={filters.country ?? ''}
            onKeyDown={(event) => {
              if (event.key === 'Enter') setFilter('country', event.currentTarget.value)
            }}
            onBlur={(event) => setFilter('country', event.currentTarget.value)}
          />
        </div>

        {/* Dhaka days, sent as timestamps (plan.md Part 2, E6). */}
        <DateRangePicker
          label="Registered"
          value={registered}
          onChange={setRegistered}
          timeZone="Asia/Dhaka"
          className="min-w-0"
        />
      </FilterBar>
      {/*
       * What still can't be filtered, said once (plan.md §10.4). Re-measured
       * 22 Dec 2026: the date range and "No restrictions" work now and left
       * this list.
       */}
      {UNSUPPORTED_FILTERS.length > 0 ? (
        <p className="flex items-start gap-2 rounded-md border border-border bg-surface-muted px-3 py-2 text-caption text-foreground-muted">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            <span className="font-medium text-foreground">Not available yet:</span>{' '}
            {UNSUPPORTED_FILTERS.map((filter) => filter.label).join(', ')}. The server
            can't filter on {UNSUPPORTED_FILTERS.length === 1 ? 'it' : 'them'} yet, so{' '}
            {UNSUPPORTED_FILTERS.length === 1 ? 'it is' : 'they are'} left out rather
            than showing wrong results.
          </span>
        </p>
      ) : null}

      <DataList<UserSummary>
        rows={rows}
        columns={userColumnsFor(tab)}
        rowKey={(user) => user.id}
        // Names each card's open control, e.g. "View Ayesha Rahman".
        rowLabel={(user) => user.displayName}
        loading={query.isPending}
        error={
          query.isError
            ? {
                message: isAppError(query.error)
                  ? query.error.message
                  : 'The user directory could not be loaded.',
                ...(isAppError(query.error) && query.error.correlationId
                  ? { correlationId: query.error.correlationId }
                  : {}),
              }
            : null
        }
        onRetry={() => void query.refetch()}
        sort={{ field: params.sortBy, direction: params.sortOrder }}
        onSortChange={(sort) => setSort(sort.field, sort.direction)}
        {...(can(PERMISSIONS.usersView)
          ? {
              onRowClick: (user: UserSummary) => {
                void navigate(ROUTES.user(user.id))
              },
            }
          : {})}
        /* plan.md T5: "Wallet history" per row, only with the ledger. */
        {...(can(PERMISSIONS.ledgerView)
          ? {
              rowActions: (user: UserSummary) => (
                <UserRowMenu user={user} canOpenRecord={can(PERMISSIONS.usersView)} />
              ),
              keepCardOpenControl: true,
            }
          : {})}
        emptyTitle={
          activeFilterCount > 0 ? `No ${noun} match these filters` : `No ${noun} yet`
        }
        emptyDescription={
          activeFilterCount > 0
            ? 'Try widening the search or clearing a filter.'
            : 'Registered accounts will appear here.'
        }
      />

      {pagination && pagination.total > 0 ? (
        <Pagination
          state={{
            page: pagination.page,
            pageSize: pagination.limit,
            total: pagination.total,
            totalPages: pagination.totalPages,
          }}
          onPageChange={setPage}
          onPageSizeChange={setLimit}
        />
      ) : null}

      {pagination ? (
        <p className="sr-only" role="status">
          {formatCount(pagination.total)} users found.
        </p>
      ) : null}
    </div>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Every registered CallsChat account. Select a record to review status, restrictions, sessions and history."
        breadcrumbs={[{ label: 'Users' }]}
        actions={
          <>
            {can(PERMISSIONS.usersCreate) ? <CreateUserAction /> : null}
            <ExportButton
              /*
               * The export endpoint takes the server filters only, so with the
               * Host filter on it would download a different set from the one
               * on screen. Hidden rather than wrong.
               */
              canExport={can(PERMISSIONS.usersExport) && !hostFilter}
              rowCount={pagination?.total ?? 0}
              resource={noun}
              scopeDescription={exportScope}
              loading={exporting}
              formats={['csv', 'json']}
              /*
               * No reason box: the export API takes none, and the server logs
               * every export itself (`user.pii_export`). Asking for a reason
               * nobody receives would be theatre.
               */
              reason="none"
              effect="The file holds full phone numbers and email addresses for every account in this view — handle it as personal data. The server records each export with your name and the filters used."
              onExport={(_reason, format) => {
                setExporting(true)
                exportUsers(params, format)
                  .then(({ filename, rows }) =>
                    toast.success(
                      rows === null
                        ? `${filename} downloaded.`
                        : `${filename} downloaded — ${formatCount(rows)} ${rows === 1 ? 'row' : 'rows'}.`,
                    ),
                  )
                  .catch((error: unknown) =>
                    toast.error(
                      isAppError(error)
                        ? error.message
                        : 'The export could not be downloaded.',
                    ),
                  )
                  .finally(() => setExporting(false))
              }}
            />
          </>
        }
      />

      <DetailTabs
        value={tab}
        onValueChange={(value) => {
          if (isUserTab(value)) setTab(value)
        }}
        tabs={USER_TABS.map((value) => ({
          value,
          label: USER_TAB_LABELS[value],
          ...(typeof counts[value] === 'number' ? { count: counts[value] } : {}),
          /* Only the open tab renders the list, so each tab gets a fresh table. */
          content: tab === value ? list : null,
        }))}
      />
      {cleanDeleted ? (
        <CleanDeleteSummary
          result={cleanDeleted}
          onClose={() => setCleanDeleted(null)}
        />
      ) : null}
    </div>
  )
}
