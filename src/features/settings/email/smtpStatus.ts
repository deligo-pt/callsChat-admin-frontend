import type { SmtpSettings } from '@/types/smtp'

/**
 * What stands between these settings and a sent email, in plain words
 * (root plan.md M1). Empty means ready to send.
 */
export function smtpMissing(settings: SmtpSettings): string[] {
  const missing: string[] = []
  if (!settings.isEnabled) missing.push('Email delivery is switched off.')
  if (!settings.host) missing.push('No mail server (host) is set.')
  if (!settings.user) missing.push('No username is set.')
  if (!settings.hasPassword) missing.push('No password is saved.')
  if (missing.length === 0 && !settings.isConfigured) {
    missing.push('The server reports the settings as incomplete.')
  }
  return missing
}
