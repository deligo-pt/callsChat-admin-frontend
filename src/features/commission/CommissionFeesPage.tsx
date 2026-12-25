import { useSearchParams } from 'react-router'

import { DetailTabs, PageHeader } from '@/components/display'

import {
  COMMISSION_TAB_LABELS,
  COMMISSION_TABS,
  isCommissionTab,
  type CommissionTab,
} from './labels'
import { FeeRulesTab } from './fees/FeeRulesTab'
import { HistoryTab } from './history/HistoryTab'
import { OverridesTab } from './overrides/OverridesTab'
import { CurrentRates } from './rates/CurrentRates'

/**
 * Diamonds → Commission & fees (plan.md §4, PF1). The tab is kept in
 * `?tab=`, so a link or a reload lands on the same tab.
 */
export function CommissionFeesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const raw = searchParams.get('tab')
  const tab: CommissionTab = isCommissionTab(raw) ? raw : 'rates'

  function setTab(next: CommissionTab) {
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current)
        if (next === 'rates') params.delete('tab')
        else params.set('tab', next)
        return params
      },
      { replace: true },
    )
  }

  const content: Record<CommissionTab, React.ReactNode> = {
    rates: <CurrentRates />,
    fees: <FeeRulesTab />,
    overrides: <OverridesTab />,
    history: <HistoryTab />,
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Commission & fees"
        description="How gifts are split between hosts and the platform, what hosts are paid, and the fees on withdrawals."
        breadcrumbs={[{ label: 'Commission & fees' }]}
      />
      <DetailTabs
        value={tab}
        onValueChange={(value) => {
          if (isCommissionTab(value)) setTab(value)
        }}
        tabs={COMMISSION_TABS.map((value) => ({
          value,
          label: COMMISSION_TAB_LABELS[value],
          content: tab === value ? content[value] : null,
        }))}
      />
    </div>
  )
}
