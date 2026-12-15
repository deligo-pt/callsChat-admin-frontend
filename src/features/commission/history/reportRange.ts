import type { DateRange } from '@/components/data'
import { formatDate } from '@/lib/datetime'
import type { RevenueReportQuery } from '@/types/commission'

/**
 * Calendar days → the report's query (plan.md D8). Days are Dhaka days, the
 * platform's business day: start 00:00:00.000 and end 23:59:59.999 at +06:00,
 * sent as UTC ISO timestamps (plain dates are a 400).
 */

export const REPORT_TIME_ZONE = 'Asia/Dhaka'
const OFFSET = '+06:00'

/** The calendar day the picker chose (its Dates are local midnights). */
export function ymd(day: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`
}

export function rangeToQuery(range: DateRange | undefined): RevenueReportQuery {
  if (!range?.from && !range?.to) return {}
  const from = range.from
  const to = range.to ?? range.from
  return {
    ...(from
      ? { startDate: new Date(`${ymd(from)}T00:00:00.000${OFFSET}`).toISOString() }
      : {}),
    ...(to
      ? { endDate: new Date(`${ymd(to)}T23:59:59.999${OFFSET}`).toISOString() }
      : {}),
  }
}

/**
 * Measured: a start after the end answers zeros, not an error. The picker
 * can't produce one, but a guard keeps a wrong range from showing as "no
 * revenue".
 */
export function isReversed(range: DateRange | undefined): boolean {
  return Boolean(range?.from && range.to && range.from.getTime() > range.to.getTime())
}

/** The 1st of this month to today, as calendar days. */
export function thisMonth(now: Date = new Date()): DateRange {
  return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: now }
}

/** "01 Dec 2026" for a picked day, whatever the browser's own time zone. */
export function dayLabel(day: Date): string {
  /* Noon UTC on that date formats as that date in UTC, the formatter's default. */
  return formatDate(`${ymd(day)}T12:00:00Z`)
}
