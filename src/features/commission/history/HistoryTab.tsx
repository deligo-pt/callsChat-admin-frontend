import { RevenueReport } from './RevenueReport'
import { VersionHistory } from './VersionHistory'

/** Revenue & history (plan.md §4.4, PF4). Read-only for every role that sees the page. */
export function HistoryTab() {
  return (
    <div className="space-y-10">
      <RevenueReport />
      <VersionHistory />
    </div>
  )
}
