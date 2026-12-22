import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { Controller, useForm, useWatch, type Path } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { ErrorState, InlineAlert, PageLoader } from '@/components/ui/feedback'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { useAccountSettings, useSaveAccountSettings } from '@/features/invoices/api'
import { trimDecimal } from '@/features/invoices/editor/form'
import { FormattingFields } from '@/features/invoices/FormattingFields'
import { LogoField } from '@/features/invoices/LogoField'
import type { AccountSettings } from '@/features/invoices/types'
import { ApiError, errorMessage } from '@/lib/api'
import { CURRENCIES, currencyDecimals } from '@/lib/currencies'
import { resolveFormatting } from '@/lib/format'

const optionalEmail = z.union([z.literal(''), z.email('Enter a valid email address.')])

const schema = z.object({
  default_currency: z.string().length(3),
  default_decimal_places: z.string(),
  default_tax_mode: z.enum(['exclusive', 'inclusive']),
  default_tax_rate: z.string().regex(/^\d{0,3}(\.\d{0,4})?$/, 'Use a rate such as 12 or 7.5.').refine((value) => Number(value || 0) <= 100, 'A rate cannot be more than 100%.'),
  payment_terms_days: z.string().regex(/^\d{1,3}$/, 'Use a number of days.').refine((value) => Number(value) <= 365, 'Use 365 days or fewer.'),
  default_payment_terms: z.string().max(255),
  formatting: z.object({
    locale: z.string(),
    currency_display: z.enum(['symbol', 'narrowSymbol', 'code']),
    thousands_separator: z.string().nullable(),
    decimal_separator: z.string().nullable(),
    date_format: z.enum(['medium', 'long', 'iso', 'us_numeric', 'eu_numeric', 'dot_numeric']),
  }),
  sender_details: z.object({
    name: z.string().max(255),
    address: z.string().max(1000),
    email: optionalEmail,
    phone: z.string().max(50),
    tax_id: z.string().max(100),
    website: z.string().max(255),
    logo_asset_id: z.number().nullable(),
    logo_url: z.string().nullable(),
  }),
  default_notes: z.string().max(10000),
  default_terms: z.string().max(20000),
  default_payment_instructions: z.string().max(10000),
  default_footer_text: z.string().max(1000),
  duplicate_invoice_date: z.enum(['today', 'original']),
  duplicate_due_date: z.enum(['recalculate', 'preserve']),
})

type Values = z.infer<typeof schema>

const s = (value: string | null | undefined) => value ?? ''
const n = (value: string) => (value.trim() === '' ? null : value.trim())

function toValues(settings: AccountSettings): Values {
  const sender = settings.sender_details ?? {}
  return {
    default_currency: settings.default_currency,
    default_decimal_places: String(settings.default_decimal_places),
    default_tax_mode: settings.default_tax_mode,
    default_tax_rate: trimDecimal(settings.default_tax_rate),
    payment_terms_days: String(settings.payment_terms_days),
    default_payment_terms: s(settings.default_payment_terms),
    formatting: resolveFormatting(settings.formatting),
    sender_details: {
      name: s(sender.name),
      address: s(sender.address),
      email: s(sender.email),
      phone: s(sender.phone),
      tax_id: s(sender.tax_id),
      website: s(sender.website),
      logo_asset_id: sender.logo_asset_id ?? null,
      logo_url: sender.logo_url ?? null,
    },
    default_notes: s(settings.default_notes),
    default_terms: s(settings.default_terms),
    default_payment_instructions: s(settings.default_payment_instructions),
    default_footer_text: s(settings.default_footer_text),
    duplicate_invoice_date: settings.duplicate_invoice_date,
    duplicate_due_date: settings.duplicate_due_date,
  }
}

export function GeneralSettingsPage() {
  const settings = useAccountSettings()
  if (settings.isPending) return <PageLoader />
  if (settings.isError) return <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
  return <GeneralForm settings={settings.data} />
}

function GeneralForm({ settings }: { settings: AccountSettings }) {
  const save = useSaveAccountSettings()
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    setError,
    formState: { errors, isDirty },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: toValues(settings) })
  const [currency, places] = useWatch({ control, name: ['default_currency', 'default_decimal_places'] })

  const submit = handleSubmit((values) => {
    setFormError(null)
    const { logo_url: _logoUrl, ...sender } = values.sender_details
    void _logoUrl
    save.mutate(
      {
        ...values,
        default_decimal_places: Number(values.default_decimal_places),
        default_tax_rate: values.default_tax_rate || '0',
        payment_terms_days: Number(values.payment_terms_days),
        default_payment_terms: n(values.default_payment_terms),
        sender_details: {
          name: n(sender.name),
          address: n(sender.address),
          email: n(sender.email),
          phone: n(sender.phone),
          tax_id: n(sender.tax_id),
          website: n(sender.website),
          logo_asset_id: sender.logo_asset_id,
        },
        default_notes: n(values.default_notes),
        default_terms: n(values.default_terms),
        default_payment_instructions: n(values.default_payment_instructions),
        default_footer_text: n(values.default_footer_text),
      },
      {
        onSuccess: (saved) => {
          reset(toValues(saved))
          toast.success('Settings saved')
        },
        onError: (error) => {
          if (error instanceof ApiError && error.isValidation) {
            for (const [key, messages] of Object.entries(error.errors)) setError(key as Path<Values>, { message: messages[0] })
            setFormError('Some fields need attention.')
            return
          }
          setFormError(errorMessage(error))
        },
      },
    )
  })

  return (
    <form onSubmit={submit} noValidate className="w-full max-w-4xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-headline-lg">General settings</h1>
          <p className="mt-1 text-body-md text-text-muted">Defaults for new invoices. Invoices you already made keep their own values.</p>
        </div>
        {isDirty && <Badge tone="warning">Unsaved</Badge>}
      </div>

      {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}

      <Card>
        <CardHeader title="Your business" meta="Prefills “From” on new invoices" />
        <div className="space-y-4 p-4">
          <Field label="Logo">
            <Controller
              control={control}
              name="sender_details"
              render={({ field }) => <LogoField value={{ logo_asset_id: field.value.logo_asset_id, logo_url: field.value.logo_url }} onChange={(logo) => field.onChange({ ...field.value, ...logo })} />}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Business or your name" error={errors.sender_details?.name?.message}>
              <Input autoComplete="organization" {...register('sender_details.name')} />
            </Field>
            <Field label="Email" error={errors.sender_details?.email?.message}>
              <Input type="email" autoComplete="email" {...register('sender_details.email')} />
            </Field>
            <Field label="Address" error={errors.sender_details?.address?.message} className="sm:col-span-2">
              <Textarea rows={3} {...register('sender_details.address')} />
            </Field>
            <Field label="Phone" error={errors.sender_details?.phone?.message}>
              <Input type="tel" autoComplete="tel" {...register('sender_details.phone')} />
            </Field>
            <Field label="Tax or registration no." error={errors.sender_details?.tax_id?.message}>
              <Input autoComplete="off" {...register('sender_details.tax_id')} />
            </Field>
            <Field label="Website" error={errors.sender_details?.website?.message}>
              <Input type="url" autoComplete="url" {...register('sender_details.website')} />
            </Field>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Money and tax" />
        <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Default currency">
            <Select {...register('default_currency', { onChange: (event) => setValue('default_decimal_places', String(currencyDecimals(event.target.value)), { shouldDirty: true }) })}>
              {CURRENCIES.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.code} · {item.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Decimal places">
            <Select {...register('default_decimal_places')}>
              {[0, 1, 2, 3, 4].map((value) => (
                <option key={value} value={String(value)}>
                  {value}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Prices">
            <Select {...register('default_tax_mode')}>
              <option value="exclusive">Tax is added to prices</option>
              <option value="inclusive">Prices include tax</option>
            </Select>
          </Field>
          <Field label="Default tax rate %" error={errors.default_tax_rate?.message} hint="Prefills new line items. Use 0 for none.">
            <Input inputMode="decimal" {...register('default_tax_rate')} />
          </Field>
          <Field label="Due after (days)" error={errors.payment_terms_days?.message} hint="Sets the due date of new invoices.">
            <Input inputMode="numeric" {...register('payment_terms_days')} />
          </Field>
          <Field label="Payment terms text" error={errors.default_payment_terms?.message}>
            <Input placeholder="Net 30" {...register('default_payment_terms')} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Display" meta="How amounts and dates appear" />
        <div className="p-4">
          <Controller control={control} name="formatting" render={({ field }) => <FormattingFields value={field.value} onChange={field.onChange} currency={currency} places={Number(places)} />} />
        </div>
      </Card>

      <Card>
        <CardHeader title="Standard text" meta="Prefills new invoices" />
        <div className="grid gap-4 p-4 lg:grid-cols-2">
          <Field label="Notes" error={errors.default_notes?.message}>
            <Textarea rows={3} {...register('default_notes')} />
          </Field>
          <Field label="Payment instructions" error={errors.default_payment_instructions?.message}>
            <Textarea rows={3} {...register('default_payment_instructions')} />
          </Field>
          <Field label="Terms and conditions" error={errors.default_terms?.message}>
            <Textarea rows={4} {...register('default_terms')} />
          </Field>
          <Field label="Footer" error={errors.default_footer_text?.message}>
            <Textarea rows={4} {...register('default_footer_text')} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="When duplicating an invoice" />
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Field label="Invoice date of the copy">
            <Select {...register('duplicate_invoice_date')}>
              <option value="today">Today</option>
              <option value="original">Same as the original</option>
            </Select>
          </Field>
          <Field label="Due date of the copy">
            <Select {...register('duplicate_due_date')}>
              <option value="recalculate">Recalculate from payment terms</option>
              <option value="preserve">Keep the same gap as the original</option>
            </Select>
          </Field>
        </div>
      </Card>

      <div className="flex justify-end gap-2">
        <Button variant="ghost" disabled={!isDirty} onClick={() => reset(toValues(settings))}>
          Reset
        </Button>
        <Button type="submit" variant="primary" loading={save.isPending} disabled={!isDirty}>
          Save settings
        </Button>
      </div>
    </form>
  )
}
