import { isAppError } from '@/api/errors'
import { parseFieldErrors } from '@/types/common'

/**
 * Copy for the Host Approval Toggle (plan.md §3), shared by the settings
 * section and the Host applications banner so the two never describe Open
 * Live Mode differently.
 */

export const APPROVAL_LABEL = 'Require host application & approval'

/** Guide §2.3 helper texts, tightened. */
export const APPROVAL_ON_TEXT =
  'Users must submit a host application and be approved by an admin before starting a live audio or video room.'

export const APPROVAL_OFF_TEXT =
  'Open Live Mode is on — every user who isn’t suspended or banned can start a live audio or video room straight away, without applying.'

export const AUTO_PROVISIONED_LABEL = 'Auto-provisioned'

export const AUTO_PROVISIONED_TEXT =
  'Started hosting in Open Live Mode, without an application. If host approval is turned on, they must apply to go live again.'

/**
 * What a failed save says.
 *
 * Field rejections arrive as `body/<field> <text>`; the field part is noise
 * to an operator, so only the text is kept (D6). Anything else is the
 * server's own message, or a plain fallback.
 */
export function saveErrorMessage(
  error: unknown,
  fallback = 'The change could not be saved. Nothing was changed; try again.',
): string | null {
  if (!error) return null
  if (!isAppError(error)) return fallback
  const fields = parseFieldErrors(error.message)
  if (fields.length > 0) return fields.map((field) => field.message).join(' ')
  return error.message.replace(/^body\/\S*\s*/, '') || fallback
}
