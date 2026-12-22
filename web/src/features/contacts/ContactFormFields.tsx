import { Plus, Trash2, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Controller, useFieldArray, useFormContext, useWatch } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { InlineAlert } from '@/components/ui/feedback'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Segmented } from '@/components/ui/menu'
import { CURRENCIES } from '@/lib/currencies'
import { useContactDuplicates } from './api'
import { displayName, type ContactFormValues } from './form'

/**
 * The contact form's fields, inside a react-hook-form FormProvider. `compact` drops the defaults and notes, for the
 * quick "save as contact" dialog in the invoice editor.
 */
export function ContactFormFields({ contactId = null, compact = false }: { contactId?: number | null; compact?: boolean }) {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<ContactFormValues>()
  const emails = useFieldArray({ control, name: 'emails' })
  const values = useWatch({ control }) as ContactFormValues
  const derived = displayName(values)
  const isCompany = values.contact_type === 'company'

  return (
    <div className="space-y-5">
      <DuplicateWarning values={values} contactId={contactId} />

      <Controller
        control={control}
        name="contact_type"
        render={({ field }) => (
          <Segmented
            value={field.value}
            onChange={field.onChange}
            options={[
              { value: 'individual', label: 'Individual' },
              { value: 'company', label: 'Company' },
            ]}
          />
        )}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {isCompany && (
          <Field label="Company name" error={errors.company_name?.message} className="sm:col-span-2">
            <Input autoComplete="off" autoFocus={!contactId} {...register('company_name')} />
          </Field>
        )}
        <Field label={isCompany ? 'Contact person: first name' : 'First name'} error={errors.first_name?.message} optional={isCompany}>
          <Input autoComplete="off" autoFocus={!contactId && !isCompany} {...register('first_name')} />
        </Field>
        <Field label={isCompany ? 'Contact person: last name' : 'Last name'} error={errors.last_name?.message} optional>
          <Input autoComplete="off" {...register('last_name')} />
        </Field>
        {!isCompany && (
          <Field label="Company" error={errors.company_name?.message} optional>
            <Input autoComplete="off" {...register('company_name')} />
          </Field>
        )}
        <Field label="Display name" error={errors.display_name?.message} optional hint={derived ? `Shown in lists as “${derived}”.` : 'Defaults to the company or the person’s name.'}>
          <Input autoComplete="off" placeholder={derived || undefined} {...register('display_name')} />
        </Field>
      </div>

      <div className="space-y-3">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email" error={errors.primary_email?.message} hint="Invoices are emailed here unless you pick another address." optional>
            <Input type="email" autoComplete="off" {...register('primary_email')} />
          </Field>
          <Field label="Phone" error={errors.phone?.message} optional>
            <Input type="tel" autoComplete="off" {...register('phone')} />
          </Field>
        </div>
        {emails.fields.map((row, index) => (
          <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_140px_auto] items-start gap-2">
            <Field label={`Other email ${index + 1}`} error={errors.emails?.[index]?.email?.message}>
              <Input type="email" autoComplete="off" {...register(`emails.${index}.email`)} />
            </Field>
            <Field label="Label" optional>
              <Input autoComplete="off" placeholder="Accounts" {...register(`emails.${index}.label`)} />
            </Field>
            <Button size="icon" variant="ghost" className="mt-6" aria-label={`Remove other email ${index + 1}`} onClick={() => emails.remove(index)}>
              <Trash2 />
            </Button>
          </div>
        ))}
        {emails.fields.length < 10 && (
          <Button size="sm" variant="ghost" onClick={() => emails.append({ email: '', label: '' })}>
            <Plus aria-hidden />
            Add another email
          </Button>
        )}
      </div>

      <fieldset className="space-y-3">
        <legend className="mb-2 text-label-md">Billing address</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Street address" error={errors.billing_address?.line1?.message} className="sm:col-span-2">
            <Input autoComplete="off" {...register('billing_address.line1')} />
          </Field>
          <Field label="Address line 2" error={errors.billing_address?.line2?.message} optional className="sm:col-span-2">
            <Input autoComplete="off" {...register('billing_address.line2')} />
          </Field>
          <Field label="City" error={errors.billing_address?.city?.message}>
            <Input autoComplete="off" {...register('billing_address.city')} />
          </Field>
          <Field label="State or province" error={errors.billing_address?.region?.message} optional>
            <Input autoComplete="off" {...register('billing_address.region')} />
          </Field>
          <Field label="Postal code" error={errors.billing_address?.postal_code?.message}>
            <Input autoComplete="off" {...register('billing_address.postal_code')} />
          </Field>
          <Field label="Country" error={errors.billing_address?.country?.message}>
            <Input autoComplete="off" {...register('billing_address.country')} />
          </Field>
        </div>
      </fieldset>

      <Field label="Tax ID" error={errors.tax_id?.message} optional className="sm:max-w-sm">
        <Input autoComplete="off" {...register('tax_id')} />
      </Field>

      {!compact && (
        <>
          <fieldset className="space-y-3">
            <legend className="mb-1 text-label-md">Invoice defaults</legend>
            <p className="text-body-sm text-text-muted">Used when you pick this contact on a new invoice. Leave empty to use your account defaults.</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Currency" optional>
                <Select {...register('default_currency')}>
                  <option value="">Account default</option>
                  {CURRENCIES.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.code} · {item.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Payment terms" error={errors.default_payment_terms?.message} optional>
                <Input autoComplete="off" placeholder="Net 30" {...register('default_payment_terms')} />
              </Field>
              <Field label="Tax rate (%)" error={errors.default_tax_rate?.message} optional>
                <Input inputMode="decimal" autoComplete="off" placeholder="12" {...register('default_tax_rate')} />
              </Field>
            </div>
          </fieldset>
          <Field label="Internal notes" error={errors.notes?.message} optional hint="Only for you; never printed or emailed.">
            <Textarea rows={3} {...register('notes')} />
          </Field>
        </>
      )}
    </div>
  )
}

/** Warns, without blocking, when the name or an email matches one of the user's other contacts. */
function DuplicateWarning({ values, contactId }: { values: ContactFormValues; contactId: number | null }) {
  const name = displayName(values)
  const emails = [values.primary_email, ...values.emails.map((row) => row.email)].filter(Boolean)
  // Ask once typing pauses, not on every keystroke.
  const [query, setQuery] = useState({ name, company: values.company_name, emails })
  const key = JSON.stringify({ name, company: values.company_name, emails })
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(JSON.parse(key) as typeof query), 500)
    return () => window.clearTimeout(timer)
  }, [key])
  const duplicates = useContactDuplicates({ ...query, ignore: contactId })
  const matches = duplicates.data ?? []
  if (matches.length === 0) return null

  return (
    <InlineAlert tone="warning">
      <span className="flex flex-wrap items-center gap-x-1.5">
        <Users className="size-4" aria-hidden />
        {matches.length === 1 ? 'A contact with the same name or email already exists:' : 'Contacts with the same name or email already exist:'}
        {matches.map((match, index) => (
          <span key={match.id}>
            <Link to={`/contacts/${match.id}`} className="font-medium underline-offset-2 hover:underline" target="_blank" rel="noreferrer">
              {match.display_name}
            </Link>
            {match.primary_email ? ` (${match.primary_email})` : ''}
            {index < matches.length - 1 ? ',' : ''}
          </span>
        ))}
      </span>
    </InlineAlert>
  )
}
