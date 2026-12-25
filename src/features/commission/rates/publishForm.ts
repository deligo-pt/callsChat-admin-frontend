import {
  BPS_TOTAL,
  FEE_BPS_MAX,
  type AgencySource,
  type EconomyConfig,
  type PublishConfigRequest,
} from '@/types/commission'

import { agencySourceLabel } from '../labels'
import {
  bdtToMinor,
  bpsToPercentText,
  formatBps,
  formatDiamonds,
  formatMinor,
  minorToBdtText,
  percentToBps,
  platformBpsFor,
} from '../units'

/**
 * The "Publish new version" form (plan.md §4.1, PF1). Pure, so the drawer
 * only renders: every value is a string as typed, and `parse` turns them into
 * the exact integers the server wants or a message per field.
 */

export interface PublishValues {
  hostPercent: string
  agencySource: AgencySource
  payoutRateBdt: string
  minWithdraw: string
  maxWithdraw: string
  dailyLimit: string
  feeFlatBdt: string
  feePercent: string
}

export type PublishField = keyof PublishValues
export type PublishErrors = Partial<Record<PublishField, string>>

/** What the request carries, without the reason (asked for at confirm). */
export type PublishDraft = Omit<PublishConfigRequest, 'changeReason'>

export function initialValues(config: EconomyConfig): PublishValues {
  return {
    hostPercent: bpsToPercentText(config.giftHostBps),
    agencySource: config.agencyCommissionSource === 'HOST' ? 'HOST' : 'PLATFORM',
    payoutRateBdt: minorToBdtText(config.payoutRateMinorPer100),
    minWithdraw: String(config.minWithdrawDiamond),
    maxWithdraw: String(config.maxWithdrawDiamond),
    dailyLimit: String(config.dailyWithdrawLimitDiamond),
    feeFlatBdt: minorToBdtText(config.withdrawFeeFlatMinor),
    feePercent: bpsToPercentText(config.withdrawFeeBps),
  }
}

const WHOLE = /^\d+$/
/** Keeps diamond counts inside a safe 32-bit integer. */
const DIAMOND_MAX = 2_000_000_000

function wholeDiamonds(raw: string): number | null {
  const text = raw.trim()
  if (!WHOLE.test(text)) return null
  const value = Number(text)
  return value <= DIAMOND_MAX ? value : null
}

const TWO_DP = 'Use a number with at most 2 decimals.'

export function parse(values: PublishValues): {
  draft: PublishDraft | null
  errors: PublishErrors
} {
  const errors: PublishErrors = {}

  const hostBps = percentToBps(values.hostPercent)
  if (hostBps === null) errors.hostPercent = TWO_DP
  else if (hostBps > BPS_TOTAL) errors.hostPercent = 'The host share must be 0–100%.'

  const payout = bdtToMinor(values.payoutRateBdt)
  if (payout === null) errors.payoutRateBdt = TWO_DP
  else if (payout === 0)
    errors.payoutRateBdt = 'The payout rate must be more than 0 BDT.'

  const min = wholeDiamonds(values.minWithdraw)
  const max = wholeDiamonds(values.maxWithdraw)
  const daily = wholeDiamonds(values.dailyLimit)
  const WHOLE_MSG = 'Use a whole number of diamonds.'
  if (min === null) errors.minWithdraw = WHOLE_MSG
  if (max === null) errors.maxWithdraw = WHOLE_MSG
  if (daily === null) errors.dailyLimit = WHOLE_MSG
  if (min !== null && max !== null && min > max) {
    errors.minWithdraw = 'The minimum can’t be more than the maximum.'
  }
  if (max !== null && daily !== null && max > daily) {
    errors.maxWithdraw = 'The maximum can’t be more than the daily limit.'
  }

  const feeFlat = bdtToMinor(values.feeFlatBdt)
  if (feeFlat === null) errors.feeFlatBdt = TWO_DP

  const feeBps = percentToBps(values.feePercent)
  if (feeBps === null) errors.feePercent = TWO_DP
  else if (feeBps > FEE_BPS_MAX) errors.feePercent = 'The fee can be at most 50%.'

  if (
    Object.keys(errors).length > 0 ||
    hostBps === null ||
    payout === null ||
    min === null ||
    max === null ||
    daily === null ||
    feeFlat === null ||
    feeBps === null
  ) {
    return { draft: null, errors }
  }

  return {
    draft: {
      payoutRateMinorPer100: payout,
      giftHostBps: hostBps,
      giftPlatformBps: platformBpsFor(hostBps),
      agencyCommissionSource: values.agencySource,
      minWithdrawDiamond: min,
      maxWithdrawDiamond: max,
      dailyWithdrawLimitDiamond: daily,
      withdrawFeeFlatMinor: feeFlat,
      withdrawFeeBps: feeBps,
    },
    errors,
  }
}

export interface Change {
  readonly label: string
  readonly from: string
  readonly to: string
}

function change<T>(
  label: string,
  from: T,
  to: T,
  format: (value: T) => string,
): Change | null {
  return from === to ? null : { label, from: format(from), to: format(to) }
}

/** Every value the new version changes, old → new, as people read them. */
export function changesFrom(config: EconomyConfig, draft: PublishDraft): Change[] {
  return [
    change('Host share', config.giftHostBps, draft.giftHostBps, formatBps),
    change('Platform share', config.giftPlatformBps, draft.giftPlatformBps, formatBps),
    change(
      'Agency cut taken from',
      config.agencyCommissionSource,
      draft.agencyCommissionSource as string,
      agencySourceLabel,
    ),
    change(
      'Payout rate (per 100 💎)',
      config.payoutRateMinorPer100,
      draft.payoutRateMinorPer100,
      formatMinor,
    ),
    change(
      'Minimum withdrawal',
      config.minWithdrawDiamond,
      draft.minWithdrawDiamond,
      formatDiamonds,
    ),
    change(
      'Maximum withdrawal',
      config.maxWithdrawDiamond,
      draft.maxWithdrawDiamond,
      formatDiamonds,
    ),
    change(
      'Daily withdrawal limit',
      config.dailyWithdrawLimitDiamond,
      draft.dailyWithdrawLimitDiamond,
      formatDiamonds,
    ),
    change(
      'Default fee (flat)',
      config.withdrawFeeFlatMinor,
      draft.withdrawFeeFlatMinor,
      formatMinor,
    ),
    change('Default fee (%)', config.withdrawFeeBps, draft.withdrawFeeBps, formatBps),
  ].filter((row): row is Change => row !== null)
}
