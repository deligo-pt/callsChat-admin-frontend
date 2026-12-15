import type { AgencySource } from '@/types/commission'

/** The page's tabs, kept in `?tab=` (plan.md §4). Later phases add theirs here. */
export const COMMISSION_TABS = ['rates', 'fees', 'overrides', 'history'] as const
export type CommissionTab = (typeof COMMISSION_TABS)[number]

export const COMMISSION_TAB_LABELS: Readonly<Record<CommissionTab, string>> = {
  rates: 'Global rates',
  fees: 'Payout method fees',
  overrides: 'VIP host overrides',
  history: 'Revenue & history',
}

export function isCommissionTab(value: unknown): value is CommissionTab {
  return (
    typeof value === 'string' && (COMMISSION_TABS as readonly string[]).includes(value)
  )
}

export const AGENCY_SOURCE_LABELS: Readonly<Record<AgencySource, string>> = {
  PLATFORM: "Platform's share",
  HOST: "Host's share",
}

export const AGENCY_SOURCE_HINTS: Readonly<Record<AgencySource, string>> = {
  PLATFORM:
    'An agency host keeps the full host share; the agency is paid from the platform.',
  HOST: "An agency host's share is reduced by the agency's cut; the platform keeps its full share.",
}

/** An unknown value from the server is shown as it came. */
export function agencySourceLabel(value: string): string {
  return value === 'PLATFORM' || value === 'HOST' ? AGENCY_SOURCE_LABELS[value] : value
}
