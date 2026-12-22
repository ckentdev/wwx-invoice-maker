import { Controller, useFormContext } from 'react-hook-form'
import { Field, Input, Textarea } from '@/components/ui/form'
import { LogoField } from '@/features/invoices/LogoField'
import { OptionalLabel, Section } from './fields'
import { RECIPIENT_EMAILS_LIST, RecipientContact } from './RecipientContact'
import type { InvoiceFormValues } from './form'

export function PartiesSection({ isNew = false }: { isNew?: boolean }) {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<InvoiceFormValues>()
  const sender = errors.sender_details
  const recipient = errors.recipient_details

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Section title="From">
        <Field label={<OptionalLabel field="sender.logo">Logo</OptionalLabel>}>
          <Controller
            control={control}
            name="sender_details"
            render={({ field }) => (
              <LogoField
                value={{ logo_asset_id: field.value.logo_asset_id, logo_url: field.value.logo_url }}
                onChange={(logo) => field.onChange({ ...field.value, ...logo })}
              />
            )}
          />
        </Field>
        <Field label="Business or your name" error={sender?.name?.message}>
          <Input autoComplete="organization" {...register('sender_details.name')} />
        </Field>
        <Field label="Address" error={sender?.address?.message}>
          <Textarea rows={3} {...register('sender_details.address')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={<OptionalLabel field="sender.email">Email</OptionalLabel>} error={sender?.email?.message}>
            <Input type="email" autoComplete="email" {...register('sender_details.email')} />
          </Field>
          <Field label={<OptionalLabel field="sender.phone">Phone</OptionalLabel>} error={sender?.phone?.message}>
            <Input type="tel" autoComplete="tel" {...register('sender_details.phone')} />
          </Field>
          <Field label={<OptionalLabel field="sender.tax_id">Tax or registration no.</OptionalLabel>} error={sender?.tax_id?.message}>
            <Input autoComplete="off" {...register('sender_details.tax_id')} />
          </Field>
          <Field label={<OptionalLabel field="sender.website">Website</OptionalLabel>} error={sender?.website?.message}>
            <Input type="url" autoComplete="url" {...register('sender_details.website')} />
          </Field>
        </div>
      </Section>

      <Section title="Bill to">
        <RecipientContact isNew={isNew} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Client name" error={recipient?.name?.message}>
            <Input autoComplete="off" {...register('recipient_details.name')} />
          </Field>
          <Field label={<OptionalLabel field="recipient.company">Company</OptionalLabel>} error={recipient?.company?.message}>
            <Input autoComplete="off" {...register('recipient_details.company')} />
          </Field>
        </div>
        <Field label="Billing address" error={recipient?.address?.message}>
          <Textarea rows={3} {...register('recipient_details.address')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={<OptionalLabel field="recipient.email">Email</OptionalLabel>} error={recipient?.email?.message}>
            <Input type="email" autoComplete="off" list={RECIPIENT_EMAILS_LIST} {...register('recipient_details.email')} />
          </Field>
          <Field label={<OptionalLabel field="recipient.phone">Phone</OptionalLabel>} error={recipient?.phone?.message}>
            <Input type="tel" autoComplete="off" {...register('recipient_details.phone')} />
          </Field>
          <Field label={<OptionalLabel field="recipient.tax_id">Tax ID</OptionalLabel>} error={recipient?.tax_id?.message} className="sm:col-span-2">
            <Input autoComplete="off" {...register('recipient_details.tax_id')} />
          </Field>
        </div>
      </Section>
    </div>
  )
}
