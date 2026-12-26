import { useIsMutating, useMutation } from '@tanstack/react-query'
import { OctagonAlert, Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { toast } from 'sonner'

import {
  ConflictError,
  ForbiddenError,
  isAppError,
  NotFoundError,
  ValidationError,
} from '@/api/errors'
import { fieldAria, FormField } from '@/components/form'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useReturnFocus } from '@/lib/hooks/useReturnFocus'
import { humaniseEnum } from '@/lib/status'
import {
  CLEAN_DELETE_REASON_MAX,
  CLEAN_DELETE_REASON_MIN,
  type CleanDeletePreview,
  type CleanDeleteResult,
} from '@/types/cleanDelete'

import { cleanDeleteUser } from './cleanDeleteApi'

/** How a failed delete ends (root plan.md E7). */
export type CleanDeleteOutcome =
  | { kind: 'deleted'; result: CleanDeleteResult }
  /** 404: someone else got there first. */
  | { kind: 'gone' }

const mutationKey = (userId: string) => ['users', 'cleanDelete', userId] as const

const MISMATCH = /confirmation mismatch/i
const MONEY = /forceDeleteFinancialRecords/

function DeleteForm({
  preview,
  onCancel,
  onDone,
  onStale,
}: {
  preview: CleanDeletePreview
  onCancel: () => void
  onDone: (outcome: CleanDeleteOutcome) => void
  /** A 409 means the preview no longer holds; the panel reloads it. */
  onStale: () => void
}) {
  const ids = {
    reason: useId(),
    override: useId(),
    confirm: useId(),
  }
  const target = preview.targetUser
  const [reason, setReason] = useState('')
  const [override, setOverride] = useState(false)
  /* A money 409 shows the box even if the preview said it wasn't needed. */
  const [needsOverride, setNeedsOverride] = useState(
    preview.financialSummary.requiresFinancialOverride,
  )
  const [typed, setTyped] = useState('')
  const [attempted, setAttempted] = useState(false)
  const [serverErrors, setServerErrors] = useState<{
    reason?: string | undefined
    confirm?: string | undefined
    form?: string | undefined
  }>({})

  const trimmed = reason.trim()
  const problems = {
    reason:
      trimmed.length < CLEAN_DELETE_REASON_MIN
        ? `Write at least ${CLEAN_DELETE_REASON_MIN} characters.`
        : trimmed.length > CLEAN_DELETE_REASON_MAX
          ? `Keep it to ${CLEAN_DELETE_REASON_MAX} characters.`
          : undefined,
    override:
      needsOverride && !override
        ? 'Tick this to confirm the money on this account is wiped too.'
        : undefined,
    confirm:
      typed.trim() !== target.id ? 'Type the user ID exactly as shown.' : undefined,
  }
  const valid = !problems.reason && !problems.override && !problems.confirm

  const mutation = useMutation({
    mutationKey: mutationKey(target.id),
    mutationFn: () =>
      cleanDeleteUser(target.id, {
        confirmUserId: typed.trim(),
        reason: trimmed,
        forceDeleteFinancialRecords: needsOverride && override,
      }),
    onSuccess: (result) => onDone({ kind: 'deleted', result }),
    onError: (error: unknown) => {
      if (error instanceof NotFoundError) {
        onDone({ kind: 'gone' })
        return
      }
      if (error instanceof ForbiddenError) {
        toast.error(error.message || 'You no longer have permission to do this.')
        onCancel()
        return
      }
      if (error instanceof ConflictError) {
        if (MONEY.test(error.message)) {
          setNeedsOverride(true)
          setOverride(false)
        }
        setServerErrors({ form: error.message })
        onStale()
        return
      }
      if (error instanceof ValidationError) {
        const reasonError = error.fieldErrors.find((item) => item.field === 'reason')
        setServerErrors(
          MISMATCH.test(error.message)
            ? { confirm: error.message }
            : reasonError
              ? { reason: reasonError.message }
              : { form: error.message },
        )
        return
      }
      setServerErrors({
        form: isAppError(error) ? error.message : 'The delete could not be completed.',
      })
    },
  })

  const show = (field: 'reason' | 'override' | 'confirm') =>
    (field !== 'override' ? serverErrors[field] : undefined) ??
    (attempted ? problems[field] : undefined)

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <OctagonAlert className="size-5 text-danger-foreground" aria-hidden="true" />
          Permanently delete this account
        </DialogTitle>
        <DialogDescription>
          Everything this account left on CallsChat is erased now and cannot be
          recovered.
        </DialogDescription>
      </DialogHeader>

      <div className="-mx-6 space-y-5 overflow-y-auto px-6 py-1">
        <dl className="grid gap-x-4 gap-y-1 rounded-md border border-border bg-surface px-3 py-2.5 text-body sm:grid-cols-[auto_1fr]">
          <dt className="text-foreground-muted">Name</dt>
          <dd className="min-w-0 break-words">
            {target.displayName ?? 'No name'}
            {target.username ? (
              <span className="text-foreground-muted"> · @{target.username}</span>
            ) : null}
          </dd>
          <dt className="text-foreground-muted">User ID</dt>
          <dd className="min-w-0 font-mono text-caption break-all">{target.id}</dd>
          <dt className="text-foreground-muted">Role and status</dt>
          <dd>
            {humaniseEnum(target.role)} · {humaniseEnum(target.status)} ·{' '}
            {humaniseEnum(target.accountType)}
          </dd>
        </dl>

        {serverErrors.form ? (
          <p
            role="alert"
            className="rounded-md border border-danger/40 bg-danger-soft px-3 py-2 text-body text-danger-foreground"
          >
            {serverErrors.form}
          </p>
        ) : null}

        <FormField
          id={ids.reason}
          label="Reason"
          required
          hint={`${trimmed.length} / ${CLEAN_DELETE_REASON_MAX} — at least ${CLEAN_DELETE_REASON_MIN} characters. Kept permanently in the audit log.`}
          error={show('reason')}
        >
          <Textarea
            {...fieldAria(ids.reason, true, Boolean(show('reason')))}
            value={reason}
            maxLength={CLEAN_DELETE_REASON_MAX + 50}
            rows={3}
            onChange={(event) => {
              setReason(event.target.value)
              setServerErrors((current) => ({ ...current, reason: undefined }))
            }}
          />
        </FormField>

        {needsOverride ? (
          <div className="space-y-1.5 rounded-md border border-warning/40 bg-warning-soft px-3 py-2.5">
            <div className="flex items-start gap-2">
              <Checkbox
                id={ids.override}
                checked={override}
                onCheckedChange={(checked) => setOverride(checked === true)}
                aria-invalid={Boolean(show('override')) || undefined}
                aria-describedby={
                  show('override') ? `${ids.override}-error` : undefined
                }
                className="mt-0.5"
              />
              <Label
                htmlFor={ids.override}
                className="font-normal text-warning-foreground"
              >
                I understand this account still has diamonds or withdrawals, and I
                authorise wiping all of its money records.
              </Label>
            </div>
            {show('override') ? (
              <p
                id={`${ids.override}-error`}
                className="pl-6 text-caption text-danger-foreground"
              >
                {show('override')}
              </p>
            ) : null}
          </div>
        ) : null}

        <FormField
          id={ids.confirm}
          label="Type the user ID to confirm"
          required
          hint={
            <>
              Type or paste <code className="font-mono break-all">{target.id}</code>
            </>
          }
          error={show('confirm')}
        >
          <Input
            {...fieldAria(ids.confirm, true, Boolean(show('confirm')))}
            value={typed}
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
            onChange={(event) => {
              setTyped(event.target.value)
              setServerErrors((current) => ({ ...current, confirm: undefined }))
            }}
          />
        </FormField>
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          disabled={mutation.isPending}
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="danger"
          loading={mutation.isPending}
          /*
           * Not disabled (house rule, as in `ConfirmActionDialog`): a grey
           * button can't say why. Pressing it early shows what's missing, and
           * nothing is sent until all three checks pass.
           */
          onClick={() => {
            setAttempted(true)
            setServerErrors({})
            if (valid && !mutation.isPending) mutation.mutate()
          }}
        >
          {mutation.isPending ? 'Deleting…' : 'Permanently delete'}
        </Button>
      </DialogFooter>
    </>
  )
}

/**
 * The confirm-and-delete dialog (root plan.md D2, E6–E7).
 */
export function CleanDeleteDialog({
  preview,
  onDone,
  onStale,
}: {
  preview: CleanDeletePreview
  onDone: (outcome: CleanDeleteOutcome) => void
  onStale: () => void
}) {
  const [open, setOpen] = useState(false)
  /* While the delete runs, the dialog can't be dismissed. */
  const busy = useIsMutating({ mutationKey: mutationKey(preview.targetUser.id) }) > 0
  const returnFocus = useReturnFocus(open)

  return (
    <>
      <Button type="button" variant="danger" onClick={() => setOpen(true)}>
        <Trash2 /> Delete account permanently
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next)
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            returnFocus()
          }}
          className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-[600px]"
          onInteractOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault()
          }}
        >
          {/* A child, so every open starts with an empty form. */}
          <DeleteForm
            preview={preview}
            onCancel={() => setOpen(false)}
            onStale={onStale}
            onDone={(outcome) => {
              setOpen(false)
              onDone(outcome)
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  )
}
