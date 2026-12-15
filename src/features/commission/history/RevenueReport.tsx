import { Coins, Gift, Mic, Building2, Users2, type LucideIcon } from 'lucide-react'
import { useState } from 'react'

import { DateRangePicker, type DateRange } from '@/components/data'
import { ErrorState } from '@/components/feedback'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { IconBadge, type Tone } from '@/features/dashboard/components/StatCard'
import type { RevenueReport as Report } from '@/types/commission'

import { formatDiamonds } from '../units'
import { useRevenueReport } from '../useCommission'
import {
  dayLabel,
  isReversed,
  rangeToQuery,
  REPORT_TIME_ZONE,
  thisMonth,
} from './reportRange'

const COUNT = new Intl.NumberFormat('en-US')

const TILES: ReadonlyArray<{
  key: keyof Report
  label: string
  icon: LucideIcon
  tone: Tone
  format: (value: number) => string
}> = [
  {
    key: 'totalGiftVolumeDiamonds',
    label: 'Gift volume',
    icon: Gift,
    tone: 'primary',
    format: formatDiamonds,
  },
  {
    key: 'totalHostEarningsDiamonds',
    label: 'Host earnings',
    icon: Mic,
    tone: 'success',
    format: formatDiamonds,
  },
  {
    key: 'totalPlatformEarningsDiamonds',
    label: 'Platform earnings',
    icon: Building2,
    tone: 'accent',
    format: formatDiamonds,
  },
  {
    key: 'totalAgencyEarningsDiamonds',
    label: 'Agency earnings',
    icon: Users2,
    tone: 'warning',
    format: formatDiamonds,
  },
  {
    key: 'transactionCount',
    label: 'Gifts sent',
    icon: Coins,
    tone: 'locked',
    format: (v) => COUNT.format(v),
  },
]

function rangeLabel(range: DateRange | undefined): string {
  if (!range?.from) return 'All time'
  const from = dayLabel(range.from)
  const to = dayLabel(range.to ?? range.from)
  return from === to ? from : `${from} – ${to}`
}

/**
 * Revenue split for a date range (plan.md §4.4, PF4). Figures are shown as
 * the server returns them, with no computed difference (D7, O3).
 */
export function RevenueReport() {
  const [range, setRange] = useState<DateRange | undefined>(() => thisMonth())
  const reversed = isReversed(range)
  const report = useRevenueReport(reversed ? {} : rangeToQuery(range))

  return (
    <section
      className="space-y-4"
      aria-labelledby="revenue-heading"
      data-testid="revenue-report"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="revenue-heading" className="text-h3">
            Revenue split
          </h2>
          <p className="text-caption text-foreground-muted" data-testid="revenue-range">
            {rangeLabel(range)} · Dhaka time
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DateRangePicker
            label="Period"
            value={range}
            onChange={setRange}
            timeZone={REPORT_TIME_ZONE}
            className="min-w-0"
          />
          {range ? (
            <Button variant="ghost" size="sm" onClick={() => setRange(undefined)}>
              All time
            </Button>
          ) : null}
        </div>
      </div>

      {reversed ? (
        <p role="alert" className="text-caption text-danger">
          The start date is after the end date. Pick the range again.
        </p>
      ) : report.isError ? (
        <ErrorState
          title="The report could not be loaded"
          description="Nothing has been changed."
          onRetry={() => void report.refetch()}
        />
      ) : (
        <div
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
          aria-busy={report.isFetching || undefined}
        >
          {TILES.map((tile) => (
            <Card key={tile.key} className="py-4" data-testid={`revenue-${tile.key}`}>
              <CardContent className="flex items-center gap-3 px-4">
                <IconBadge icon={tile.icon} tone={tile.tone} className="size-9" />
                <div className="min-w-0">
                  <p className="text-caption text-foreground-muted">{tile.label}</p>
                  {report.data ? (
                    <p className="truncate text-body-strong tabular-nums">
                      {tile.format(report.data[tile.key])}
                    </p>
                  ) : (
                    <Skeleton className="mt-1 h-5 w-20" />
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <p className="text-caption text-foreground-muted">
        Host, platform and agency earnings are reported separately by the server and may
        not add up to the gift volume.
      </p>
    </section>
  )
}
