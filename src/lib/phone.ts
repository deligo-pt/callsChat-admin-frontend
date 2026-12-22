/**
 * Phone numbers for display (plan.md Part 2, U2).
 *
 * The API sends E.164 (`+8801712345678`). A Bangladeshi mobile is grouped the
 * way people read it, `+880 1712-345678`; any other number is shown exactly as
 * sent, because guessing another country's grouping without a numbering-plan
 * library would be wrong more often than right. Copy and `tel:` always use the
 * raw E.164 value.
 */

const BD_MOBILE = /^\+8801(\d{3})(\d{6})$/

export function formatPhone(value: string): string {
  const trimmed = value.trim()
  const bd = BD_MOBILE.exec(trimmed)
  if (bd) return `+880 1${bd[1]}-${bd[2]}`
  return trimmed
}

/** A `tel:` link target: the digits and a leading `+`, nothing else. */
export function telHref(value: string): string {
  const trimmed = value.trim()
  return `tel:${trimmed.startsWith('+') ? '+' : ''}${trimmed.replace(/\D/g, '')}`
}
