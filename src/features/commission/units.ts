import { BPS_TOTAL } from '@/types/commission'

/**
 * The only place wire units become screen units and back (plan.md §3).
 *
 * The server keeps money in integers so nothing rounds. The UI shows % and
 * BDT with at most two decimals, so every conversion here is exact: an input
 * with a third decimal is refused rather than rounded.
 */

const TWO_DECIMALS = /^\d+(\.\d{1,2})?$/

/**
 * Parse a typed "12", "12.5" or "12.50" into hundredths (an integer), or
 * `null` when it isn't a non-negative number with at most two decimals.
 */
export function parseHundredths(raw: string): number | null {
  const text = raw.trim()
  if (!TWO_DECIMALS.test(text)) return null
  const [whole = '0', fraction = ''] = text.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

/** "75" → 7500 bps; "1.85" → 185. */
export function percentToBps(raw: string): number | null {
  return parseHundredths(raw)
}

/** "10" → 1000 poisha; "2.5" → 250. */
export function bdtToMinor(raw: string): number | null {
  return parseHundredths(raw)
}

/** Hundredths back to the shortest exact text: 7500 → "75", 185 → "1.85". */
function hundredthsText(value: number): string {
  const whole = Math.trunc(value / 100)
  const fraction = Math.abs(value % 100)
  if (fraction === 0) return String(whole)
  return `${whole}.${String(fraction).padStart(2, '0').replace(/0$/, '')}`
}

/** For an input's starting value. */
export function bpsToPercentText(bps: number): string {
  return hundredthsText(bps)
}

export function minorToBdtText(minor: number): string {
  return hundredthsText(minor)
}

/** 7500 → "75%", 185 → "1.85%". */
export function formatBps(bps: number): string {
  return `${hundredthsText(bps)}%`
}

const BDT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** 1000 → "10.00 BDT". */
export function formatMinor(minor: number): string {
  return `${BDT.format(minor / 100)} BDT`
}

/** 10000 → "100.00 BDT per 100 💎 (1.00 BDT each)". */
export function formatPayoutRate(minorPer100: number): string {
  return `${formatMinor(minorPer100)} per 100 💎 (${BDT.format(minorPer100 / 10_000)} BDT each)`
}

const COUNT = new Intl.NumberFormat('en-US')

export function formatDiamonds(value: number): string {
  return `${COUNT.format(value)} 💎`
}

/** The platform's share for a host share, so the pair always totals 100%. */
export function platformBpsFor(hostBps: number): number {
  return BPS_TOTAL - hostBps
}

/** "0.00 BDT + 1%", or one part alone when the other is zero. */
export function formatFee(flatMinor: number, bps: number): string {
  if (flatMinor === 0 && bps === 0) return 'No fee'
  if (flatMinor === 0) return formatBps(bps)
  if (bps === 0) return formatMinor(flatMinor)
  return `${formatMinor(flatMinor)} + ${formatBps(bps)}`
}

/**
 * The fee on one payout, in poisha, for the "a 1,000 BDT payout costs …"
 * examples: flat + amount × bps / 10000, rounded to the poisha. Only an
 * illustration — the server computes the real fee.
 */
export function exampleFeeMinor(
  amountMinor: number,
  flatMinor: number,
  bps: number,
): number {
  return flatMinor + Math.round((amountMinor * bps) / BPS_TOTAL)
}
