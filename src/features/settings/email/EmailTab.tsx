import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { DateTime, StatusBadge } from '@/components/display'
import { ErrorState, LoadingState } from '@/components/feedback'
import { cn } from '@/lib/cn'
import type { SmtpSettings } from '@/types/smtp'

import { SettingsCard } from '../SettingsCard'

import { SmtpForm } from './SmtpForm'
import { smtpMissing } from './smtpStatus'
import { TestEmailCard } from './TestEmailCard'
import { useSmtpSettingsQuery } from './useSmtpSettings'

/**
 * Settings → Email (SMTP) — Super Admin only (root plan.md M1).
 *
 * Where the settings come from and whether email can be sent (M1), the mail
 * server form (M2), sending a test email (M3), and the server's record of the
 * last test email.
 */
export function EmailTab() {
  const query = useSmtpSettingsQuery()
  /* The test card must know about unsaved edits in the form (E9). */
  const [formIsDirty, setFormIsDirty] = useState(false)

  if (query.isPending) return <LoadingState variant="form" />
  if (query.isError) {
    return (
      <ErrorState
        title="Email settings could not be loaded"
        description="The email (SMTP) settings did not load. Nothing has been changed."
        onRetry={() => void query.refetch()}
      />
    )
  }

  const settings = query.data
  return (
    <div className="space-y-6">
      <StatusCard settings={settings} />
      <SmtpForm settings={settings} onDirtyChange={setFormIsDirty} />
      <TestEmailCard settings={settings} formIsDirty={formIsDirty} />
      <DiagnosticsCard settings={settings} />
    </div>
  )
}

const TONE = {
  info: 'border-info/30 bg-info-soft text-info-foreground',
  warning: 'border-warning/40 bg-warning-soft text-warning-foreground',
  danger: 'border-danger/30 bg-danger-soft text-danger-foreground',
  success: 'border-success/30 bg-success-soft text-success-foreground',
} as const

function Notice({
  tone,
  icon,
  title,
  children,
  testId,
}: {
  tone: keyof typeof TONE
  icon: ReactNode
  title: string
  children?: ReactNode
  testId?: string
}) {
  return (
    <div
      className={cn('flex gap-3 rounded-lg border px-4 py-3', TONE[tone])}
      data-testid={testId}
    >
      <span className="mt-0.5 shrink-0 [&>svg]:size-4" aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0 space-y-1">
        <p className="text-body-strong">{title}</p>
        {children ? <div className="text-caption">{children}</div> : null}
      </div>
    </div>
  )
}

function StatusCard({ settings }: { settings: SmtpSettings }) {
  const missing = smtpMissing(settings)
  const ready = missing.length === 0

  return (
    <SettingsCard
      title="Email delivery"
      description="Recovery email codes and admin verification emails go out through this mail server. Changes take effect at once, with no restart."
      updatedAt={settings.updatedAt}
      updatedBy={settings.updatedBy}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2" data-testid="smtp-badges">
          <StatusBadge
            domain="smtpDelivery"
            value={settings.isEnabled ? 'ON' : 'OFF'}
          />
          <StatusBadge domain="smtpSource" value={settings.source} />
        </div>

        {ready ? (
          <Notice
            tone="success"
            icon={<CheckCircle2 />}
            title="Ready to send"
            testId="smtp-ready"
          >
            Emails will come from {settings.fromFormatted || 'the address below'}.
          </Notice>
        ) : (
          <Notice
            tone={settings.isEnabled ? 'danger' : 'warning'}
            icon={settings.isEnabled ? <XCircle /> : <AlertTriangle />}
            title="Email can't be sent right now"
            testId="smtp-not-ready"
          >
            <ul className="list-disc space-y-0.5 pl-4">
              {missing.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            {!settings.isEnabled ? (
              <p className="mt-2" data-testid="smtp-off">
                While it is off, Recovery Email OTP and admin verification emails are
                blocked.
              </p>
            ) : null}
          </Notice>
        )}

        {settings.source === 'ENV_FALLBACK' ? (
          <Notice
            tone="info"
            icon={<Info />}
            title="Using the server's built-in settings"
            testId="smtp-env"
          >
            Nothing has been saved here yet, so the server is sending with the values
            from its own <code>.env</code> file, shown below. The first save copies them
            into the panel and needs the password entered again. After that the server
            uses the saved copy; there is no way to switch back to <code>.env</code>{' '}
            from here.
          </Notice>
        ) : null}

        {settings.source === 'UNCONFIGURED' && settings.isEnabled ? (
          <Notice
            tone="danger"
            icon={<XCircle />}
            title="No mail server is set up"
            testId="smtp-unconfigured"
          >
            Recovery email codes fail (the app gets a 503) until a host, username and
            password are saved.
          </Notice>
        ) : null}
      </div>
    </SettingsCard>
  )
}

function DiagnosticsCard({ settings }: { settings: SmtpSettings }) {
  const { lastTestStatus, lastTestMessage, lastTestedAt } = settings.diagnostics

  return (
    <SettingsCard
      hideUpdated
      title="Last test email"
      description="The server's record of the most recent test. Saving new settings clears it."
    >
      <div className="space-y-3" data-testid="smtp-diagnostics">
        {lastTestStatus ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <StatusBadge domain="smtpTest" value={lastTestStatus} />
              <DateTime
                value={lastTestedAt}
                timeZone="Asia/Dhaka"
                className="text-caption text-foreground-muted"
              />
            </div>
            {lastTestMessage ? (
              <p
                className={cn(
                  'rounded-lg border px-4 py-3 text-caption break-words',
                  lastTestStatus === 'SUCCESS' ? TONE.success : TONE.danger,
                )}
              >
                {lastTestMessage}
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-body text-foreground-muted">
            No test email has been sent since the settings were last saved.
          </p>
        )}
      </div>
    </SettingsCard>
  )
}
