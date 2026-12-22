import { Download } from 'lucide-react'
import { useId, useState } from 'react'

import { ConfirmActionDialog } from '@/components/feedback/ConfirmActionDialog'
import { Button } from '@/components/ui/button'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { formatCount } from '@/lib/format'

export type ExportFormat = 'csv' | 'json'

const FORMAT_HINTS: Readonly<Record<ExportFormat, string>> = {
  csv: 'Opens in Excel; Bengali names display correctly.',
  json: 'For importing into another tool.',
}

export interface ExportButtonProps {
  /**
   * Whether the acting admin holds `export_data`. When false the control is
   * not rendered at all — but the backend still enforces the permission
   * (plan.md §3.4).
   */
  canExport: boolean
  /** Rows the current filter set would produce. */
  rowCount: number
  /** Human-readable description of the current filters, shown before confirming. */
  scopeDescription: string
  /** Resource being exported, e.g. "users". */
  resource: string
  loading?: boolean
  /**
   * Receives the reason (empty when `reason` is `'none'`) and the chosen
   * format.
   */
  onExport: (reason: string, format: ExportFormat) => void
  /**
   * Offer a choice of file. Default CSV only, with the button reading
   * "Export CSV"; with more than one, it reads "Export" and the dialog asks.
   */
  formats?: readonly ExportFormat[]
  className?: string
  /**
   * Replaces the default effect line, which promises a server-side export
   * recorded in the audit log. A page that builds the file in the browser
   * records nothing and must not say it does.
   */
  effect?: string
  /** `'none'` when nothing receives a reason (a browser-built file). */
  reason?: 'required' | 'none'
}

/**
 * Permission-gated export trigger.
 *
 * plan.md §Analytics: an export is a sensitive action. It requires permission,
 * confirms its scope and row count, records a reason, and produces an audit
 * event. Fields the requester cannot view are excluded server-side.
 */
export function ExportButton({
  canExport,
  rowCount,
  scopeDescription,
  resource,
  loading = false,
  onExport,
  className,
  formats = ['csv'],
  effect = 'A file is generated from the current filters and downloaded to this device. It may contain unmasked personal data. This export is recorded in the audit log.',
  reason = 'required',
}: ExportButtonProps) {
  const [open, setOpen] = useState(false)
  const [format, setFormat] = useState<ExportFormat>(formats[0] ?? 'csv')
  const radioId = useId()
  const choose = formats.length > 1

  if (!canExport) return null

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        disabled={rowCount === 0}
        className={className}
      >
        <Download />{' '}
        {choose ? 'Export' : `Export ${(formats[0] ?? 'csv').toUpperCase()}`}
      </Button>

      <ConfirmActionDialog
        open={open}
        onOpenChange={setOpen}
        severity="info"
        title={`Export ${resource}`}
        target={`${formatCount(rowCount)} ${resource} matching the current filters`}
        /*
         * Deliberately does NOT promise that fields the role cannot view are
         * excluded — that is the backend's decision and it has not been
         * verified per role. The users export currently contains unmasked
         * phone numbers and email addresses, so the copy warns instead of
         * reassuring.
         */
        effect={effect}
        reason={reason}
        confirmLabel="Generate export"
        loading={loading}
        onConfirm={(reason) => {
          onExport(reason, format)
          setOpen(false)
        }}
        details={
          <div className="space-y-3">
            <div className="rounded-md border border-border bg-surface-muted px-3 py-2.5">
              <span className="block text-overline text-foreground-subtle uppercase">
                Applied filters
              </span>
              <span className="mt-0.5 block text-body">{scopeDescription}</span>
            </div>
            {choose ? (
              <fieldset className="space-y-2">
                <legend className="text-caption text-foreground-muted">
                  File type
                </legend>
                <RadioGroup
                  value={format}
                  onValueChange={(next) => setFormat(next as ExportFormat)}
                  className="grid gap-2 sm:grid-cols-2"
                >
                  {formats.map((option) => (
                    <label
                      key={option}
                      htmlFor={`${radioId}-${option}`}
                      className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3"
                    >
                      <RadioGroupItem
                        id={`${radioId}-${option}`}
                        value={option}
                        className="mt-0.5"
                      />
                      <span className="space-y-0.5">
                        <span className="block font-medium">
                          {option.toUpperCase()}
                        </span>
                        <span className="block text-caption text-foreground-muted">
                          {FORMAT_HINTS[option]}
                        </span>
                      </span>
                    </label>
                  ))}
                </RadioGroup>
              </fieldset>
            ) : null}
          </div>
        }
      />
    </>
  )
}
