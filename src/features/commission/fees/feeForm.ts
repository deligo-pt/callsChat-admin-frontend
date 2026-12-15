import { FEE_BPS_MAX, type FeeRule, type FeeRuleRequest } from '@/types/commission'

import { bdtToMinor, bpsToPercentText, minorToBdtText, percentToBps } from '../units'

/**
 * One payout method's fee card (plan.md §4.2, PF2). Pure: values are strings
 * as typed; `parseFee` gives the exact request or a message per field.
 */

export interface FeeValues {
  isActive: boolean
  flatBdt: string
  percent: string
  description: string
}

export type FeeErrors = Partial<Record<'flatBdt' | 'percent' | 'description', string>>

/** Measured descriptions run ~50 characters; keep well inside any column. */
export const FEE_DESCRIPTION_MAX = 200

/** A method with no rule starts inactive at 0 + 0 (it uses the default fee). */
export function feeInitial(rule: FeeRule | undefined): FeeValues {
  return {
    isActive: rule?.isActive ?? false,
    flatBdt: minorToBdtText(rule?.flatMinor ?? 0),
    percent: bpsToPercentText(rule?.bps ?? 0),
    description: rule?.description ?? '',
  }
}

export function sameFee(a: FeeValues, b: FeeValues): boolean {
  return (
    a.isActive === b.isActive &&
    a.flatBdt.trim() === b.flatBdt.trim() &&
    a.percent.trim() === b.percent.trim() &&
    a.description.trim() === b.description.trim()
  )
}

const TWO_DP = 'Use a number with at most 2 decimals.'

export function parseFee(values: FeeValues): {
  request: FeeRuleRequest | null
  errors: FeeErrors
} {
  const errors: FeeErrors = {}
  const flatMinor = bdtToMinor(values.flatBdt)
  if (flatMinor === null) errors.flatBdt = TWO_DP
  const bps = percentToBps(values.percent)
  if (bps === null) errors.percent = TWO_DP
  else if (bps > FEE_BPS_MAX) errors.percent = 'The fee can be at most 50%.'
  const description = values.description.trim()
  if (description.length > FEE_DESCRIPTION_MAX) {
    errors.description = `Keep it under ${FEE_DESCRIPTION_MAX} characters.`
  }
  if (flatMinor === null || bps === null || Object.keys(errors).length > 0) {
    return { request: null, errors }
  }
  return {
    request: {
      flatMinor,
      bps,
      isActive: values.isActive,
      ...(description ? { description } : {}),
    },
    errors,
  }
}
