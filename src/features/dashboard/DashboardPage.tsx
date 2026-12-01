import { useQueryClient } from '@tanstack/react-query'
import { Activity, ShieldAlert, UserPlus, Users } from 'lucide-react'

import { ForbiddenError } from '@/api/errors'
import { queryKeys } from '@/api/queryKeys'
import { ROUTES } from '@/app/routes'
import { PERMISSIONS } from '@/auth/permissions'
import { useCan } from '@/auth/useAuth'
import { PageHeader } from '@/components/display'
import { ForbiddenState } from '@/components/feedback'
import { cn } from '@/lib/cn'

import { useHasAttentionRows } from './access'
import { ActivityCard } from './components/ActivityCard'
import { AllTimeCard } from './components/AllTimeCard'
import { RolesBreakdownCard, StatusBreakdownCard } from './components/BreakdownCards'
import { SectionError } from './components/DashboardSection'
import { EconomyCard } from './components/EconomyCard'
import { describeProblem } from './components/errorText'
import { LiveNowCard } from './components/LiveNowCard'
import { LiveStatus } from './components/LiveStatus'
import { slideIn } from './components/motion'
import { NeedsAttentionCard } from './components/NeedsAttentionCard'
import { QuickActionsCard } from './components/QuickActionsCard'
import { RecentWithdrawalsCard } from './components/RecentWithdrawalsCard'
import { DeltaChip, StatCard } from './components/StatCard'
import { useDashboardSnapshot, useRateLimitToast } from './useDashboard'

/**
 * The dashboard (plan.md §3). **Real figures only** — every number comes from
 * an endpoint; a section with no source says so instead of guessing.
 */
export function DashboardPage() {
  const client = useQueryClient()
  const snapshot = useDashboardSnapshot()
  const canSeeUsers = useCan(PERMISSIONS.usersView)
  const canSeeLive = useCan(PERMISSIONS.liveView)
  const canSeeEconomy = useCan(PERMISSIONS.configurationView)
  const canSeeWithdrawals = useCan(PERMISSIONS.withdrawalsView)
  const hasQueues = useHasAttentionRows()

  const kpis = snapshot.data?.kpis
  const loading = snapshot.isPending
  const failedOutright = snapshot.isError && !snapshot.data
  const problem = failedOutright
    ? describeProblem(snapshot.error, 'the dashboard figures')
    : null
  useRateLimitToast(snapshot.error)

  function refresh() {
    void client.invalidateQueries({ queryKey: queryKeys.dashboard.all })
    void client.invalidateQueries({ queryKey: queryKeys.withdrawals.all })
    void client.invalidateQueries({ queryKey: queryKeys.topUpRequests.all })
    if (canSeeLive) {
      void client.invalidateQueries({ queryKey: queryKeys.liveRooms.analytics() })
    }
  }

  if (failedOutright && snapshot.error instanceof ForbiddenError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Dashboard" breadcrumbs={[{ label: 'Dashboard' }]} />
        <ForbiddenState resource="the dashboard" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Dashboard"
        description="Live platform overview, updated every 30 seconds."
        actions={
          <LiveStatus
            updatedAt={snapshot.dataUpdatedAt}
            failing={snapshot.isError}
            refreshing={snapshot.isFetching}
            onRefresh={refresh}
          />
        }
      />

      {problem ? (
        <SectionError
          message={problem.message}
          tone={problem.tone}
          onRetry={problem.retry ? () => void snapshot.refetch() : undefined}
        />
      ) : null}

      {/* Asymmetric 2-column Bento layout: zero empty row gaps */}
      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        {/* Left main column (7 cols): Activity chart -> Status & Roles -> All time */}
        <div className="grid gap-4 lg:col-span-7">
          <ActivityCard {...slideIn(4)} />

          <div className="grid gap-4 md:grid-cols-2">
            <StatusBreakdownCard
              breakdowns={snapshot.data?.breakdowns}
              totalUsers={kpis?.totalUsers}
              loading={loading}
              unavailable={failedOutright}
              {...slideIn(5)}
            />
            <RolesBreakdownCard
              breakdowns={snapshot.data?.breakdowns}
              totalUsers={kpis?.totalUsers}
              loading={loading}
              unavailable={failedOutright}
              {...slideIn(6)}
            />
          </div>

          <AllTimeCard
            totals={snapshot.data?.historicalTotals}
            loading={loading}
            unavailable={failedOutright}
            {...slideIn(7)}
          />

          <QuickActionsCard {...slideIn(8)} />

          {canSeeWithdrawals ? <RecentWithdrawalsCard {...slideIn(9)} /> : null}
        </div>

        {/* Right column (5 cols): 2x2 KPIs -> Live now -> Queues -> Economy */}
        <div className="grid gap-4 lg:col-span-5">
          <section aria-label="Key figures">
            <ul className="grid gap-3 sm:grid-cols-2">
              {[
                <StatCard
                  key="total"
                  label="Total users"
                  value={kpis?.totalUsers}
                  loading={loading}
                  unavailable={failedOutright}
                  icon={Users}
                  tone="primary"
                  variant="solid"
                  footer={
                    kpis ? (
                      <DeltaChip
                        percent={kpis.totalUsersDeltaMonthPercent}
                        period="this month"
                      />
                    ) : null
                  }
                  link={
                    canSeeUsers ? { to: ROUTES.users, label: 'Open users' } : undefined
                  }
                />,
                <StatCard
                  key="active"
                  label="Users online"
                  value={kpis?.activeNow}
                  loading={loading}
                  unavailable={failedOutright}
                  icon={Activity}
                  tone="success"
                  variant="solid"
                  footer={
                    kpis ? (
                      <DeltaChip
                        percent={kpis.activeNowDeltaHourPercent}
                        period="vs last hour"
                      />
                    ) : null
                  }
                />,
                <StatCard
                  key="new"
                  label="New sign-ups today"
                  value={kpis?.newToday}
                  loading={loading}
                  unavailable={failedOutright}
                  icon={UserPlus}
                  tone="accent"
                  variant="soft"
                  footer={
                    kpis ? (
                      <span
                        className={cn(
                          'inline-flex rounded-full px-2 py-0.5 text-caption font-medium',
                          kpis.newTodayOnTrack
                            ? 'bg-success-soft text-success-foreground'
                            : 'bg-warning-soft text-warning-foreground',
                        )}
                      >
                        {kpis.newTodayOnTrack
                          ? 'On track for today'
                          : 'Behind the usual pace'}
                      </span>
                    ) : null
                  }
                />,
                <StatCard
                  key="flagged"
                  label="Flagged accounts"
                  value={kpis?.flagged}
                  loading={loading}
                  unavailable={failedOutright}
                  icon={ShieldAlert}
                  tone="danger"
                  variant="soft"
                  attention={kpis?.flaggedRequiresAttention ?? false}
                  footer={
                    kpis ? (
                      <span className="text-caption text-foreground-muted">
                        {kpis.flaggedRequiresAttention
                          ? 'Not in good standing'
                          : 'Nothing waiting'}
                      </span>
                    ) : null
                  }
                />,
              ].map((card, index) => {
                const motion = slideIn(index)
                return (
                  <li
                    key={card.key}
                    className={cn('flex min-w-0 [&>*]:w-full', motion.className)}
                    style={motion.style}
                  >
                    {card}
                  </li>
                )
              })}
            </ul>
          </section>

          <LiveNowCard
            telemetry={snapshot.data?.liveTelemetry}
            loading={loading}
            unavailable={failedOutright}
            canSeeLive={canSeeLive}
            {...slideIn(8)}
          />

          {hasQueues ? (
            <NeedsAttentionCard
              snapshot={snapshot.data}
              snapshotLoading={loading}
              snapshotError={failedOutright ? snapshot.error : undefined}
              className={slideIn(9).className}
              style={slideIn(9).style}
            />
          ) : null}

          {canSeeEconomy ? <EconomyCard {...slideIn(10)} /> : null}
        </div>
      </div>
    </div>
  )
}
