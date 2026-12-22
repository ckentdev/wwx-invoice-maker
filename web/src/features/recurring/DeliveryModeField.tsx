import { useId } from 'react'
import { cn } from '@/lib/utils'

export type DeliveryMode = 'draft' | 'auto' | 'review'

export const deliveryMode = (rule: { auto_send: boolean; requires_approval: boolean }): DeliveryMode => (!rule.auto_send ? 'draft' : rule.requires_approval ? 'review' : 'auto')

export const deliveryInput = (mode: DeliveryMode) => ({ auto_send: mode !== 'draft', requires_approval: mode === 'review' })

const OPTIONS: { value: DeliveryMode; label: string; hint: string }[] = [
  { value: 'auto', label: 'Email it automatically', hint: 'Each invoice is emailed to the client as soon as it is made, with your default template and the PDF.' },
  { value: 'review', label: 'Make it for review, email after I approve', hint: 'Each invoice waits in Automated sending, and you are notified. Nothing is emailed until you approve it.' },
  { value: 'draft', label: 'Only make a draft', hint: 'Invoices are made as drafts for you to check and send yourself.' },
]

/** What happens to each invoice a recurring invoice makes. */
export function DeliveryModeField({ value, onChange }: { value: DeliveryMode; onChange: (mode: DeliveryMode) => void }) {
  const id = useId()
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-label-md">When an invoice is made</legend>
      {OPTIONS.map((option) => (
        <label key={option.value} htmlFor={`${id}-${option.value}`} className={cn('flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2', value === option.value ? 'border-primary bg-primary-subtle/40' : 'border-border hover:bg-surface-hover')}>
          <input id={`${id}-${option.value}`} type="radio" name={id} className="mt-1 accent-primary" checked={value === option.value} onChange={() => onChange(option.value)} />
          <span>
            <span className="block text-body-md font-medium">{option.label}</span>
            <span className="block text-body-sm text-text-muted">{option.hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
