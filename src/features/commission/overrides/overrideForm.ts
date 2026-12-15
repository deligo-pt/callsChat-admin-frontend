import {
  BPS_TOTAL,
  type EconomyConfig,
  type EconomyOverride,
  type OverrideRequest,
} from '@/types/commission'

import { bdtToMinor, bpsToPercentText, minorToBdtText, percentToBps } from '../units'

/**
 * The VIP override form (plan.md §4.3, PF3). Every rate is optional: an empty
 * field means "use the global value". Values are strings as typed.
 */

export interface OverrideValues {
  hostPercent: string
  payoutRateBdt: string
  minWithdraw: string
  maxWithdraw: string
  dailyLimit: string
  reason: string
}

export type OverrideField = keyof OverrideValues
export type OverrideErrors = Partial<Record<OverrideField | 'form', string>>

/** Same floor as every other reason in the panel. */
export const OVERRIDE_REASON_MIN = 10
export const OVERRIDE_REASON_MAX = 500

const text = (value: number | null | undefined, format: (v: number) => string) =>
  typeof value === 'number' ? format(value) : ''

export function overrideInitial(row: EconomyOverride | null): OverrideValues {
  return {
    hostPercent: text(row?.giftHostBps, bpsToPercentText),
    payoutRateBdt: text(row?.payoutRateMinorPer100, minorToBdtText),
    minWithdraw: text(row?.minWithdrawDiamond, String),
    maxWithdraw: text(row?.maxWithdrawDiamond, String),
    dailyLimit: text(row?.dailyWithdrawLimitDiamond, String),
    reason: row?.reason ?? '',
  }
}

const WHOLE = /^\d+$/
const TWO_DP = 'Use a number with at most 2 decimals.'
const WHOLE_MSG = 'Use a whole number of diamonds.'

/** `undefined` = left empty; `null` = invalid. */
function optional<T>(
  raw: string,
  parse: (value: string) => T | null,
): T | null | undefined {
  return raw.trim() === '' ? undefined : parse(raw.trim())
}

const diamonds = (raw: string) =>
  WHOLE.test(raw) && Number(raw) <= 2_000_000_000 ? Number(raw) : null

/**
 * Limits are checked as they will apply: an empty field takes the global
 * value, so an override can't leave min > max or max > daily.
 */
export function parseOverride(
  values: OverrideValues,
  global: EconomyConfig,
): { request: OverrideRequest | null; errors: OverrideErrors } {
  const errors: OverrideErrors = {}

  const hostBps = optional(values.hostPercent, percentToBps)
  if (hostBps === null) errors.hostPercent = TWO_DP
  else if (hostBps !== undefined && hostBps > BPS_TOTAL) {
    errors.hostPercent = 'The host share must be 0–100%.'
  }

  const payout = optional(values.payoutRateBdt, bdtToMinor)
  if (payout === null) errors.payoutRateBdt = TWO_DP
  else if (payout === 0)
    errors.payoutRateBdt = 'The payout rate must be more than 0 BDT.'

  const min = optional(values.minWithdraw, diamonds)
  const max = optional(values.maxWithdraw, diamonds)
  const daily = optional(values.dailyLimit, diamonds)
  if (min === null) errors.minWithdraw = WHOLE_MSG
  if (max === null) errors.maxWithdraw = WHOLE_MSG
  if (daily === null) errors.dailyLimit = WHOLE_MSG

  const effMin = min ?? global.minWithdrawDiamond
  const effMax = max ?? global.maxWithdrawDiamond
  const effDaily = daily ?? global.dailyWithdrawLimitDiamond
  if (min !== null && max !== null && effMin > effMax) {
    errors.minWithdraw = `The minimum can’t be more than the maximum (${effMax.toLocaleString('en-US')}).`
  }
  if (max !== null && daily !== null && effMax > effDaily) {
    errors.maxWithdraw = `The maximum can’t be more than the daily limit (${effDaily.toLocaleString('en-US')}).`
  }

  const reason = values.reason.trim()
  if (reason.length < OVERRIDE_REASON_MIN) {
    errors.reason = `Give a reason of at least ${OVERRIDE_REASON_MIN} characters.`
  } else if (reason.length > OVERRIDE_REASON_MAX) {
    errors.reason = `Keep the reason under ${OVERRIDE_REASON_MAX} characters.`
  }

  const set = [hostBps, payout, min, max, daily].filter((v) => v !== undefined)
  if (set.length === 0) {
    errors.form = 'Set at least one rate. Empty fields use the global value.'
  }

  if (
    Object.keys(errors).length > 0 ||
    hostBps === null ||
    payout === null ||
    min === null ||
    max === null ||
    daily === null
  ) {
    return { request: null, errors }
  }

  return {
    request: {
      ...(hostBps !== undefined ? { giftHostBps: hostBps } : {}),
      ...(payout !== undefined ? { payoutRateMinorPer100: payout } : {}),
      ...(min !== undefined ? { minWithdrawDiamond: min } : {}),
      ...(max !== undefined ? { maxWithdrawDiamond: max } : {}),
      ...(daily !== undefined ? { dailyWithdrawLimitDiamond: daily } : {}),
      reason,
    },
    errors,
  }
}

/** The row's host: name, @username, and the profile id overrides are keyed on. */
export function overrideHost(row: EconomyOverride): {
  id: string | null
  name: string
  username: string | null
} {
  const profile = row.host?.user?.profile
  const id = row.hostProfileId ?? row.host?.id ?? null
  return {
    id,
    name: profile?.displayName ?? profile?.username ?? id ?? 'Unknown host',
    username: profile?.username ?? null,
  }
}
