import { Plus, Trash2 } from 'lucide-react'
import { useFieldArray, useFormContext, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/form'
import { DecimalInput, Section } from './fields'
import type { InvoiceFormValues } from './form'

const MAX_CHARGES = 10

export function AdjustmentsSection() {
  const {
    control,
    register,
    formState: { errors },
  } = useFormContext<InvoiceFormValues>()
  const { fields, append, remove } = useFieldArray({ control, name: 'extra_charges' })
  const [discountType, currency] = useWatch({ control, name: ['invoice_discount_type', 'currency'] })

  return (
    <Section title="Discount and extra charges">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Invoice discount">
          <Select {...register('invoice_discount_type')}>
            <option value="">No discount</option>
            <option value="percent">Percentage</option>
            <option value="fixed">Fixed amount ({currency})</option>
          </Select>
        </Field>
        <Field label={discountType === 'percent' ? 'Discount %' : 'Discount amount'} error={errors.invoice_discount_value?.message}>
          <DecimalInput disabled={!discountType} placeholder="0" {...register('invoice_discount_value')} />
        </Field>
        <Field label="Apply discount" hint="Before tax lowers the tax too.">
          <Select disabled={!discountType} {...register('discount_applies')}>
            <option value="before_tax">Before tax</option>
            <option value="after_tax">After tax</option>
          </Select>
        </Field>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-label-md">Extra charges</p>
          <Button size="sm" variant="ghost" disabled={fields.length >= MAX_CHARGES} onClick={() => append({ label: '', amount: '', tax_rate: '' })}>
            <Plus aria-hidden />
            Add charge
          </Button>
        </div>
        {fields.length === 0 ? (
          <p className="text-body-sm text-text-muted">Shipping, handling or any other fee added after the line items.</p>
        ) : (
          <ul className="space-y-2">
            {fields.map((field, index) => {
              const error = errors.extra_charges?.[index]
              return (
                <li key={field.id} className="grid grid-cols-[minmax(0,1fr)_110px_80px_36px] items-start gap-2">
                  <Field error={error?.label?.message}>
                    <Input aria-label={`Charge ${index + 1} name`} placeholder="Shipping" {...register(`extra_charges.${index}.label`)} />
                  </Field>
                  <Field error={error?.amount?.message}>
                    <DecimalInput aria-label={`Charge ${index + 1} amount`} placeholder="0" {...register(`extra_charges.${index}.amount`)} />
                  </Field>
                  <Field error={error?.tax_rate?.message}>
                    <DecimalInput aria-label={`Charge ${index + 1} tax %`} placeholder="Tax %" {...register(`extra_charges.${index}.tax_rate`)} />
                  </Field>
                  <Button size="icon" variant="ghost" aria-label={`Remove charge ${index + 1}`} title="Remove charge" onClick={() => remove(index)}>
                    <Trash2 />
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Section>
  )
}
