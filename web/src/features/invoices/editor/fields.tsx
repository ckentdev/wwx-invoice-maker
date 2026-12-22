import { Eye, EyeOff } from 'lucide-react'
import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { Card, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/form'
import { Tooltip } from '@/components/ui/menu'
import type { HideableField } from '@/features/invoices/types'
import { normalizeDecimalInput } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { InvoiceFormValues } from './form'

/** A form section card. */
export function Section({ title, meta, actions, children, className }: { title: string; meta?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader title={title} meta={meta} actions={actions} />
      <div className="space-y-4 p-4">{children}</div>
    </Card>
  )
}

/**
 * A decimal input: numeric keyboard on phones, selects its contents on focus, and accepts a comma as the
 * decimal separator. The value stays a plain decimal string.
 */
export const DecimalInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>>(function DecimalInput({ onChange, onFocus, className, ...props }, ref) {
  return (
    <Input
      ref={ref}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className={cn('text-right tabular-nums', className)}
      onFocus={(event) => {
        event.currentTarget.select()
        onFocus?.(event)
      }}
      onChange={(event) => {
        event.currentTarget.value = normalizeDecimalInput(event.currentTarget.value)
        onChange?.(event)
      }}
      {...props}
    />
  )
})

/** Show or hide an optional field on the invoice document. The field stays editable either way. */
export function HideToggle({ field, label }: { field: HideableField; label: string }) {
  const { setValue, control } = useFormContext<InvoiceFormValues>()
  const hidden = useWatch({ control, name: 'hidden_fields' })
  const isHidden = hidden.includes(field)
  const tip = isHidden ? `${label} is hidden on the invoice. Show it` : `Hide ${label.toLowerCase()} on the invoice`

  return (
    <Tooltip content={tip}>
      <button
        type="button"
        aria-pressed={isHidden}
        aria-label={tip}
        onClick={() =>
          setValue('hidden_fields', isHidden ? hidden.filter((item) => item !== field) : [...hidden, field], { shouldDirty: true })
        }
        className={cn('ml-1 inline-grid size-5 place-items-center rounded-sm align-middle text-text-muted hover:bg-surface-hover hover:text-text', isHidden && 'text-warning')}
      >
        {isHidden ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
      </button>
    </Tooltip>
  )
}

/** A field label with an optional show/hide toggle; hidden fields are marked so it is clear they won't print. */
export function OptionalLabel({ children, field }: { children: string; field: HideableField }) {
  const { control } = useFormContext<InvoiceFormValues>()
  const hidden = useWatch({ control, name: 'hidden_fields' }).includes(field)
  return (
    <span className="inline-flex items-center">
      <span className={cn(hidden && 'text-text-muted line-through decoration-text-muted/60')}>{children}</span>
      <HideToggle field={field} label={children} />
    </span>
  )
}
