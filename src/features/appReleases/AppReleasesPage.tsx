import { Info, Search, Upload } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'

import { isAppError } from '@/api/errors'
import { ROUTES } from '@/app/routes'
import { PERMISSIONS } from '@/auth/permissions'
import { useCan } from '@/auth/useAuth'
import { DataList, FilterBar, Pagination, type AppliedFilter } from '@/components/data'
import { PageHeader } from '@/components/display'
import { ConfirmActionDialog } from '@/components/feedback'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/cn'
import { resolveStatus } from '@/lib/status'
import {
  APP_NAMES,
  APP_RELEASE_STATUSES,
  APP_TYPES,
  releaseLabel,
  type AppRelease,
  type AppType,
} from '@/types/appReleases'

import { EditReleaseDrawer } from './EditReleaseDrawer'
import { isRollback, type LiveBuild } from './labels'
import { ReleaseActions } from './ReleaseActions'
import { ReleaseStats } from './ReleaseStats'
import { releaseColumns } from './releaseColumns'
import { UploadReleaseDrawer } from './UploadReleaseDrawer'
import {
  useAppReleaseStats,
  useAppReleases,
  usePromoteAppRelease,
} from './useAppReleases'
import { ALL, useAppReleaseParams, type AppFilter } from './useAppReleaseParams'

/**
 * App Releases — `/app-releases` (plan.md AR1).
 *
 * The APK builds stored for both apps, and which one each app's landing-page
 * download serves. Uploading is AR2; the row actions — edit and disable,
 * set live or roll back, download — are AR3.
 *
 * Opens on every app and every status: the question an operator arrives with
 * is "what is live, and what else do we have?", which is the whole table.
 */
export function AppReleasesPage() {
  const params = useAppReleaseParams()
  const list = useAppReleases(params.query)
  const stats = useAppReleaseStats()
  const canManage = useCan(PERMISSIONS.releasesManage)
  const [uploading, setUploading] = useState(false)
  /* A new key per open remounts the drawer, so each upload starts clean. */
  const [uploadRun, setUploadRun] = useState(0)
  function openUpload() {
    setUploadRun((run) => run + 1)
    setUploading(true)
  }

  const promote = usePromoteAppRelease()
  const [editing, setEditing] = useState<AppRelease | null>(null)
  const [promoting, setPromoting] = useState<AppRelease | null>(null)

  const rows = list.data?.data ?? []

  /*
   * The live build per app: from `stats`, which ignores the filters, and
   * failing that from the rows on screen.
   */
  function liveOf(app: AppType): LiveBuild | null {
    const fromStats =
      app === 'PERSONAL' ? stats.data?.personal.latest : stats.data?.business.latest
    if (fromStats?.versionName && typeof fromStats.versionCode === 'number') {
      return { versionName: fromStats.versionName, versionCode: fromStats.versionCode }
    }
    const row = rows.find(
      (candidate) => candidate.appType === app && candidate.isLatest,
    )
    return row ? { versionName: row.versionName, versionCode: row.versionCode } : null
  }

  const promoteLive = promoting ? liveOf(promoting.appType) : null
  const promoteRollback = promoting ? isRollback(promoting, promoteLive) : false

  async function confirmPromote() {
    if (!promoting) return
    try {
      const saved = await promote.mutateAsync(promoting.id)
      toast.success(
        `${releaseLabel(saved)} is now the live download for ${APP_NAMES[saved.appType]}.`,
      )
      setPromoting(null)
    } catch (error) {
      toast.error(
        isAppError(error) ? error.message : 'The live download could not be changed.',
      )
    }
  }
  const pagination = list.data?.pagination
  const total = pagination?.total ?? 0

  const chips: AppliedFilter[] = []
  if (params.status !== ALL) {
    chips.push({
      id: 'status',
      label: 'Status',
      value: resolveStatus('appRelease', params.status).label,
    })
  }
  if (params.search) chips.push({ id: 'search', label: 'Search', value: params.search })

  const appName = params.app === ALL ? null : APP_NAMES[params.app]

  return (
    <div className="space-y-6">
      <PageHeader
        title="App Releases"
        description="Android APK builds for CallsChat and CallsChat Business, and which one each app's download link serves."
        breadcrumbs={[{ label: 'App Releases' }]}
        actions={
          canManage ? (
            <Button onClick={openUpload}>
              <Upload aria-hidden="true" />
              Upload new APK
            </Button>
          ) : null
        }
      />

      <p className="flex items-start gap-2.5 rounded-xl border border-info/25 bg-info-soft/50 px-4 py-2.5 text-caption text-foreground-muted">
        <Info
          className="mt-0.5 size-4 shrink-0 text-info-foreground"
          aria-hidden="true"
        />
        <span>
          This page manages the APK files people download. The minimum and latest app
          version the apps check on start-up are set in{' '}
          <Link
            to={ROUTES.settingsBootstrap}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Settings → Bootstrap
          </Link>
          .
        </span>
      </p>

      {stats.isError ? null : (
        <ReleaseStats stats={stats.data} loading={stats.isPending} />
      )}

      <section
        aria-labelledby="release-history-heading"
        className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="release-history-heading"
              className="text-h4 font-semibold text-foreground"
            >
              Version history
            </h2>
            <p className="text-caption text-foreground-muted">
              Live build first, then newest build code. Builds are never deleted; a
              broken one is disabled instead.
            </p>
          </div>

          <AppSwitch value={params.app} onSelect={params.setApp} />
        </div>

        <FilterBar
          applied={chips}
          onRemove={(id) => {
            if (id === 'status') params.setStatus(ALL)
            else if (id === 'search') params.setSearch(undefined)
          }}
          onClearAll={params.clearFilters}
          search={
            <div className="space-y-1.5">
              <Label
                htmlFor="release-search"
                className="text-caption text-foreground-muted"
              >
                Search
              </Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-foreground-subtle"
                  aria-hidden="true"
                />
                <Input
                  id="release-search"
                  type="search"
                  className="pl-9"
                  placeholder="Version, file name or notes"
                  /* Remount when the URL's term changes, so "Clear" empties the box. */
                  key={params.search ?? ''}
                  defaultValue={params.search ?? ''}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      params.setSearch(event.currentTarget.value.trim() || undefined)
                    }
                  }}
                  onBlur={(event) =>
                    params.setSearch(event.currentTarget.value.trim() || undefined)
                  }
                />
              </div>
            </div>
          }
        >
          <div className="space-y-1.5">
            <Label
              htmlFor="filter-release-status"
              className="text-caption text-foreground-muted"
            >
              Status
            </Label>
            <Select value={params.status} onValueChange={params.setStatus}>
              <SelectTrigger id="filter-release-status" className="w-full lg:w-[11rem]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All statuses</SelectItem>
                {APP_RELEASE_STATUSES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {resolveStatus('appRelease', value).label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </FilterBar>

        <DataList<AppRelease>
          rows={rows}
          columns={releaseColumns}
          rowKey={(release) => release.id}
          rowLabel={(release) => releaseLabel(release)}
          loading={list.isPending}
          error={
            list.isError
              ? {
                  message: isAppError(list.error)
                    ? list.error.message
                    : 'The version history could not be loaded.',
                  ...(isAppError(list.error) && list.error.correlationId
                    ? { correlationId: list.error.correlationId }
                    : {}),
                }
              : null
          }
          onRetry={() => void list.refetch()}
          rowActions={(release) => (
            <ReleaseActions
              release={release}
              live={liveOf(release.appType)}
              canManage={canManage}
              onEdit={setEditing}
              onPromote={setPromoting}
            />
          )}
          emptyTitle={
            params.filtered
              ? 'No builds match these filters'
              : appName
                ? `No ${appName} builds yet`
                : 'No APK builds yet'
          }
          emptyDescription={
            params.filtered
              ? 'Try another status, or clear the search.'
              : 'Uploaded builds appear here, and the live one is what the landing page serves.'
          }
          {...(canManage && !params.filtered
            ? {
                emptyAction: (
                  <Button onClick={openUpload}>
                    <Upload aria-hidden="true" />
                    Upload the first APK
                  </Button>
                ),
              }
            : {})}
        />

        {pagination && total > 0 ? (
          <Pagination
            state={{
              page: pagination.page,
              pageSize: params.limit,
              total,
              totalPages: pagination.totalPages,
            }}
            onPageChange={params.setPage}
            onPageSizeChange={params.setLimit}
          />
        ) : null}
      </section>

      {canManage ? (
        <UploadReleaseDrawer
          key={uploadRun}
          open={uploading}
          onOpenChange={setUploading}
          defaultApp={params.app === ALL ? 'PERSONAL' : params.app}
          stats={stats.data}
        />
      ) : null}

      {canManage ? (
        <EditReleaseDrawer
          key={editing?.id ?? 'none'}
          release={editing}
          onClose={() => setEditing(null)}
        />
      ) : null}

      {canManage && promoting ? (
        <ConfirmActionDialog
          open
          onOpenChange={(open) => {
            if (!open && !promote.isPending) setPromoting(null)
          }}
          title={
            promoteRollback
              ? `Roll back ${APP_NAMES[promoting.appType]} to v${promoting.versionName}`
              : `Make v${promoting.versionName} the live download`
          }
          target={`Everyone who downloads ${APP_NAMES[promoting.appType]} from the landing page`}
          effect={
            (promoteLive
              ? `New downloads get v${promoting.versionName} (Code ${promoting.versionCode}) instead of v${promoteLive.versionName} (Code ${promoteLive.versionCode}), straight away. `
              : `New downloads get v${promoting.versionName} (Code ${promoting.versionCode}), straight away. `) +
            (promoting.status === 'ACTIVE'
              ? 'The current live build is kept and can be made live again.'
              : `This build is ${resolveStatus('appRelease', promoting.status).label.toLowerCase()} and becomes Active. The current live build is kept.`)
          }
          severity={promoteRollback ? 'critical' : 'warning'}
          reason="none"
          confirmLabel={promoteRollback ? 'Roll back' : 'Make live'}
          loading={promote.isPending}
          onConfirm={() => void confirmPromote()}
        />
      ) : null}
    </div>
  )
}

/** All | CallsChat | CallsChat Business — the same segmented control as Legal. */
function AppSwitch({
  value,
  onSelect,
}: {
  value: AppFilter
  onSelect: (next: string) => void
}) {
  const options: readonly AppFilter[] = [ALL, ...APP_TYPES]
  return (
    <div
      role="group"
      aria-label="App"
      /*
       * Phones: one row of three equal segments, never wrapping. "CallsChat
       * Business" is shortened to "Business" there, and keeps its full name
       * for assistive tech through `aria-label`.
       */
      className="grid w-full grid-cols-3 rounded-lg border border-border bg-surface-muted p-1 sm:inline-flex sm:w-auto"
    >
      {options.map((option) => {
        const selected = option === value
        const full = option === ALL ? 'All apps' : APP_NAMES[option]
        return (
          <button
            key={option}
            type="button"
            aria-pressed={selected}
            aria-label={full}
            onClick={() => onSelect(option)}
            className={cn(
              'inline-flex touch-target min-w-0 items-center justify-center rounded-md px-3 py-1 text-caption font-medium whitespace-nowrap transition-colors sm:px-3.5',
              'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              selected
                ? 'bg-background text-foreground shadow-xs'
                : 'text-foreground-muted hover:text-foreground',
            )}
          >
            {option === 'BUSINESS' ? (
              <>
                <span className="sm:hidden">Business</span>
                <span className="hidden sm:inline">{full}</span>
              </>
            ) : (
              full
            )}
          </button>
        )
      })}
    </div>
  )
}
