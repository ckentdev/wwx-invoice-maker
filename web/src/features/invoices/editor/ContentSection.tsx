import { useFormContext } from 'react-hook-form'
import { Field, Input, Textarea } from '@/components/ui/form'
import type { HideableField } from '@/features/invoices/types'
import { OptionalLabel, Section } from './fields'
import type { InvoiceFormValues } from './form'

const TEXTS: { name: 'introduction' | 'notes' | 'payment_instructions' | 'terms'; label: string; rows: number; placeholder: string }[] = [
  { name: 'introduction', label: 'Introduction', rows: 2, placeholder: 'A short message above the line items' },
  { name: 'notes', label: 'Notes', rows: 3, placeholder: 'Thank you for your business!' },
  { name: 'payment_instructions', label: 'Payment instructions', rows: 3, placeholder: 'Bank, account number, payment link…' },
  { name: 'terms', label: 'Terms and conditions', rows: 4, placeholder: 'Late payment fees, refunds…' },
]

export function ContentSection() {
  const {
    register,
    formState: { errors },
  } = useFormContext<InvoiceFormValues>()

  return (
    <Section title="Notes and terms">
      <div className="grid gap-4 lg:grid-cols-2">
        {TEXTS.map((text) => (
          <Field key={text.name} label={<OptionalLabel field={text.name as HideableField}>{text.label}</OptionalLabel>} error={errors[text.name]?.message}>
            <Textarea rows={text.rows} placeholder={text.placeholder} {...register(text.name)} />
          </Field>
        ))}
      </div>
      <Field label={<OptionalLabel field="footer_text">Footer</OptionalLabel>} error={errors.footer_text?.message}>
        <Input placeholder="Shown at the bottom of every page" {...register('footer_text')} />
      </Field>
    </Section>
  )
}
