import { AlertTriangle } from 'lucide-react'
import type { FormEventHandler, ReactNode } from 'react'

import { formLevelMessage } from '@/api/formErrors'
import { CopyableId, DateTime } from '@/components/display'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { cn } from '@/lib/cn'
import { useActorName } from '@/lib/hooks/useActorName'

export interface SettingsCardProps {
  title: string
  /** What this section controls, and for whom. One or two lines. */
  description?: string
  children: ReactNode

  /** Omit for a read-only section — the footer then carries no actions. */
  onSubmit?: FormEventHandler<HTMLFormElement>
  onDiscard?: () => void
  isDirty?: boolean
  isSaving?: boolean
  saveLabel?: string
  /**
   * `false` keeps Save disabled while the card is dirty — for a card that
   * validates as the operator types. Defaults to `true`.
   */
  canSave?: boolean

  /** Rejection from the last save attempt, rendered above the fields. */
  error?: unknown
  /** Confirmation from the last successful save. */
  successMessage?: string | null

  /** `updatedAt` / `updatedBy` from the settings record. */
  updatedAt?: string | null
  updatedBy?: string | null

  /**
   * Leave out the "Updated …" line — for a second read-only card on the same
   * record, where the first card already says it. A read-only card with
   * nothing else for its footer then drops the footer too.
   */
  hideUpdated?: boolean

  /** Rendered left of the save cluster — e.g. an extra secondary action. */
  footerExtra?: ReactNode
  className?: string
  tone?: 'default' | 'danger'
}

export function SettingsCard({
  title,
  description,
  children,
  onSubmit,
  onDiscard,
  isDirty = false,
  isSaving = false,
  saveLabel = 'Save changes',
  canSave = true,
  error,
  successMessage,
  updatedAt,
  updatedBy,
  footerExtra,
  hideUpdated = false,
  className,
  tone = 'default',
}: SettingsCardProps) {
  const formError = formLevelMessage(error)
  const isReadOnly = !onSubmit
  const actorName = useActorName()(updatedBy)

  const showFooter = !(hideUpdated && isReadOnly && !footerExtra && !successMessage)
  const updatedMeta = hideUpdated ? null : (
    <p className="min-w-0 text-caption text-foreground-muted">
      {updatedAt ? (
        <>
          <span>Updated </span>
          <DateTime value={updatedAt} className="text-caption" />
          {updatedBy ? (
            <>
              {' by '}
              {actorName ? (
                <span className="font-medium text-foreground">{actorName}</span>
              ) : (
                <CopyableId value={updatedBy} maxLength={14} label="Updated by" />
              )}
            </>
          ) : null}
        </>
      ) : (
        <span>Not changed since this environment was set up.</span>
      )}
    </p>
  )

  const formContent = (
    <div className="flex min-w-0 flex-1 flex-col gap-6">
      <CardContent className="space-y-4">
        {formError ? (
          <Alert variant="destructive">
            <AlertTriangle />
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        ) : null}
        {children}
      </CardContent>

      {showFooter ? (
        <CardFooter
          className={cn(
            'flex flex-col items-stretch gap-3 border-t border-border pt-4',
            'sm:flex-row sm:items-center sm:justify-between',
          )}
        >
          <div className="min-w-0">
            {successMessage ? (
              <span className="block text-caption text-success-foreground">
                {successMessage}
              </span>
            ) : (
              <div className="@2xl:hidden">{updatedMeta}</div>
            )}
          </div>

          {isReadOnly ? (
            footerExtra
          ) : (
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              {footerExtra}
              {isDirty && onDiscard ? (
                <Button type="button" variant="ghost" onClick={onDiscard}>
                  Discard
                </Button>
              ) : null}
              <Button type="submit" loading={isSaving} disabled={!isDirty || !canSave}>
                {saveLabel}
              </Button>
            </div>
          )}
        </CardFooter>
      ) : null}
    </div>
  )

  return (
    <Card
      className={cn('@container', tone === 'danger' && 'border-danger/40', className)}
    >
      <div className="grid gap-6 @2xl:grid-cols-[minmax(220px,280px)_minmax(0,1fr)] @2xl:gap-0">
        <div className="space-y-2 px-4 md:px-6 @2xl:border-r @2xl:border-border/60">
          <h2 className="text-h4 font-semibold text-foreground">{title}</h2>
          {description ? (
            <p className="text-body text-foreground-muted">{description}</p>
          ) : null}
          {updatedMeta ? (
            <div className="hidden pt-2 @2xl:block">{updatedMeta}</div>
          ) : null}
        </div>

        {isReadOnly ? (
          formContent
        ) : (
          <form onSubmit={onSubmit} noValidate className="flex min-w-0 flex-col">
            {formContent}
          </form>
        )}
      </div>
    </Card>
  )
}
