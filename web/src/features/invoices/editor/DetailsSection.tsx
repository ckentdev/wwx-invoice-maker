import { useFormContext } from 'react-hook-form'
import { Field, Input, Select } from '@/components/ui/form'
import { STATUS_LABEL, statusOptions } from '@/features/invoices/status'
import type { InvoiceStatus } from '@/features/invoices/types'
import { CURRENCIES, currencyDecimals } from '@/lib/currencies'
import { OptionalLabel, Section } from './fields'
import type { InvoiceFormValues } from './form'

export function DetailsSection({ numberPreview, numberIsManual, savedStatus = null }: { numberPreview: string | null; numberIsManual: boolean; savedStatus?: InvoiceStatus | null }) {
  const {
    register,
    setValue,
    formState: { errors },
  } = useFormContext<InvoiceFormValues>()
  const isNew = numberPreview !== null

  return (
    <Section title="Invoice details">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Field
          label="Invoice number"
          error={errors.invoice_number?.message}
          hint={isNew ? `Leave empty to use the next number (${numberPreview}).` : numberIsManual ? 'Set by hand; automatic numbering skips it.' : undefined}
          required={!isNew}
        >
          <Input className="font-mono" placeholder={numberPreview ?? undefined} autoComplete="off" {...register('invoice_number')} />
        </Field>
        <Field label="Invoice name" error={errors.name?.message} hint="Only for finding this invoice in your list. It is not printed.">
          <Input autoComplete="off" placeholder="e.g. Website redesign" {...register('name')} />
        </Field>
        <Field label="Invoice date" error={errors.invoice_date?.message} required>
          <Input type="date" {...register('invoice_date')} />
        </Field>
        <Field label={<OptionalLabel field="due_date">Due date</OptionalLabel>} error={errors.due_date?.message}>
          <Input type="date" {...register('due_date')} />
        </Field>
        <Field label="Currency" error={errors.currency?.message} required>
          <Select
            {...register('currency', {
              onChange: (event) => setValue('decimal_places', String(currencyDecimals(event.target.value)), { shouldDirty: true }),
            })}
          >
            {CURRENCIES.map((currency) => (
              <option key={currency.code} value={currency.code}>
                {currency.code} · {currency.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Decimal places" error={errors.decimal_places?.message} hint="Amounts are rounded to this many places.">
          <Select {...register('decimal_places')}>
            {[0, 1, 2, 3, 4].map((places) => (
              <option key={places} value={String(places)}>
                {places}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Prices" hint="Whether unit prices already include tax.">
          <Select {...register('tax_mode')}>
            <option value="exclusive">Tax is added to prices</option>
            <option value="inclusive">Prices include tax</option>
          </Select>
        </Field>
        <Field label={<OptionalLabel field="title">Document title</OptionalLabel>} error={errors.title?.message}>
          <Input placeholder="Invoice" {...register('title')} />
        </Field>
        <Field label={<OptionalLabel field="reference_number">Reference</OptionalLabel>} error={errors.reference_number?.message}>
          <Input autoComplete="off" {...register('reference_number')} />
        </Field>
        <Field label={<OptionalLabel field="purchase_order_number">PO number</OptionalLabel>} error={errors.purchase_order_number?.message}>
          <Input autoComplete="off" {...register('purchase_order_number')} />
        </Field>
        <Field label={<OptionalLabel field="payment_terms">Payment terms</OptionalLabel>} error={errors.payment_terms?.message} className="sm:col-span-2 xl:col-span-1">
          <Input placeholder="Net 30" {...register('payment_terms')} />
        </Field>
        <Field label="Status" hint={savedStatus === 'sent' ? 'Emailing the invoice marked it sent. It can still be canceled.' : savedStatus === 'canceled' ? 'Reopen it as a draft to edit or send it again.' : savedStatus === 'scheduled' ? 'An email for it is scheduled. Cancel that email in Automated sending to change the status.' : 'Emailing the invoice marks it sent automatically.'}>
          <Select {...register('status')}>
            {statusOptions(savedStatus).map((status) => (
              <option key={status} value={status}>
                {STATUS_LABEL[status]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Section>
  )
}
