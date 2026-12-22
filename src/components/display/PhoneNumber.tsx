import { Check, Copy } from 'lucide-react'
import type { MouseEvent, KeyboardEvent } from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { useCopyToClipboard } from '@/lib/hooks/useCopyToClipboard'
import { formatPhone, telHref } from '@/lib/phone'

export interface PhoneNumberProps {
  /** E.164, as the API sends it. */
  value: string
  /** What the number is, for the copy button: "phone number", "business phone". */
  label?: string
  /** `false` adds an "Unverified" chip; `true` or unknown adds nothing. */
  verified?: boolean | undefined
  className?: string
}

/*
 * Rows and cards open the record on click. The number and its copy button
 * are their own actions, so their clicks and Enter presses stop here.
 */
const stop = (event: MouseEvent | KeyboardEvent) => event.stopPropagation()

/**
 * A full phone number with a call link and a copy button (plan.md Part 2, E2:
 * every admin who can open Users sees full numbers).
 */
export function PhoneNumber({
  value,
  label = 'phone number',
  verified,
  className,
}: PhoneNumberProps) {
  const { copied, copy } = useCopyToClipboard()

  return (
    <span
      className={cn('inline-flex max-w-full flex-wrap items-center gap-x-1', className)}
    >
      {/* The number and its copy button never part; only the chip may wrap. */}
      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
        <a
          href={telHref(value)}
          onClick={stop}
          onKeyDown={stop}
          className={cn(
            'tabular whitespace-nowrap text-foreground underline-offset-2 hover:underline',
            'rounded-sm text-body focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
          )}
          aria-label={`Call ${formatPhone(value)}`}
        >
          {formatPhone(value)}
        </a>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={(event) => {
            stop(event)
            void copy(value)
          }}
          onKeyDown={stop}
          aria-label={copied ? 'Copied' : `Copy ${label}`}
          className="shrink-0"
        >
          {copied ? <Check className="text-success" /> : <Copy />}
        </Button>
      </span>
      {verified === false ? (
        <span className="rounded-sm bg-warning-soft px-1.5 py-0.5 text-overline whitespace-nowrap text-warning-foreground uppercase">
          Unverified
        </span>
      ) : null}
    </span>
  )
}
