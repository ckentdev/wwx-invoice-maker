import { z } from 'zod'
import type { InvoicePayload } from '@/features/invoices/api'
import { defaultLayout, type Layout } from '@/features/designer/spec'
import type { HideableField, Invoice, InvoiceDefaults } from '@/features/invoices/types'
import { resolveFormatting } from '@/lib/format'

// Form values keep every field as a string ('' for empty) so inputs stay controlled; toPayload() turns them
// into the API's shape. The API validates again and owns every calculated amount.

const DATE = /^\d{4}-\d{2}-\d{2}$/
const DECIMAL = /^\d{0,13}(\.\d{0,4})?$/

const decimal = (label: string) => z.string().trim().regex(DECIMAL, `${label} must be a number with up to 4 decimals.`)
const requiredDecimal = (label: string) => decimal(label).refine((value) => value !== '' && value !== '.', `Enter ${label.toLowerCase()}.`)
const percent = (label: string) => decimal(label).refine((value) => value === '' || Number(value) <= 100, `${label} cannot be more than 100%.`)
const optionalEmail = z.union([z.literal(''), z.email('Enter a valid email address.')])
const text = (max: number) => z.string().max(max, `Keep this under ${max} characters.`)

const itemSchema = z
  .object({
    item_code: text(64),
    description: z.string().trim().min(1, 'Add a description.').max(2000),
    quantity: requiredDecimal('Quantity'),
    unit: text(32),
    unit_price: requiredDecimal('Unit price'),
    discount_type: z.enum(['', 'percent', 'fixed']),
    discount_value: decimal('Discount'),
    tax_rate: percent('Tax rate'),
  })
  .superRefine((item, ctx) => {
    if (item.discount_type === 'percent' && Number(item.discount_value) > 100) {
      ctx.addIssue({ code: 'custom', path: ['discount_value'], message: 'A percentage discount cannot be more than 100%.' })
    }
  })

export const invoiceFormSchema = z
  .object({
    invoice_number: z.string().trim().max(64),
    number_required: z.boolean(),
    status: z.enum(['draft', 'finalized', 'scheduled', 'sent', 'canceled']),
    name: text(150),
    title: text(255),
    invoice_date: z.string().regex(DATE, 'Pick the invoice date.'),
    due_date: z.union([z.literal(''), z.string().regex(DATE)]),
    currency: z.string().length(3),
    decimal_places: z.string(),
    formatting: z.object({
      locale: z.string(),
      currency_display: z.enum(['symbol', 'narrowSymbol', 'code']),
      thousands_separator: z.string().nullable(),
      decimal_separator: z.string().nullable(),
      date_format: z.enum(['medium', 'long', 'iso', 'us_numeric', 'eu_numeric', 'dot_numeric']),
    }),
    tax_mode: z.enum(['exclusive', 'inclusive']),
    invoice_discount_type: z.enum(['', 'percent', 'fixed']),
    invoice_discount_value: decimal('Discount'),
    discount_applies: z.enum(['before_tax', 'after_tax']),
    extra_charges: z.array(
      z.object({
        label: z.string().trim().min(1, 'Name the charge.').max(100),
        amount: requiredDecimal('Amount'),
        tax_rate: percent('Tax rate'),
      }),
    ),
    sender_details: z.object({
      name: text(255),
      address: text(1000),
      email: optionalEmail,
      phone: text(50),
      tax_id: text(100),
      website: text(255),
      logo_asset_id: z.number().nullable(),
      logo_url: z.string().nullable(),
    }),
    recipient_details: z.object({
      name: text(255),
      company: text(255),
      address: text(1000),
      email: optionalEmail,
      phone: text(50),
      tax_id: text(100),
    }),
    reference_number: text(100),
    purchase_order_number: text(100),
    payment_terms: text(255),
    introduction: text(10000),
    notes: text(10000),
    terms: text(20000),
    payment_instructions: text(10000),
    footer_text: text(1000),
    hidden_fields: z.array(z.string()),
    items: z.array(itemSchema).max(500, 'An invoice can have up to 500 lines.'),
    // Validated in full by the API against shared/layout-spec.json; the designer only produces valid layouts.
    layout_config: z.custom<Layout>((value) => typeof value === 'object' && value !== null),
    template_id: z.number().nullable(),
    contact_id: z.number().nullable(),
  })
  .superRefine((values, ctx) => {
    if (values.number_required && values.invoice_number === '') {
      ctx.addIssue({ code: 'custom', path: ['invoice_number'], message: 'Enter an invoice number.' })
    }
    if (values.due_date && values.invoice_date && values.due_date < values.invoice_date) {
      ctx.addIssue({ code: 'custom', path: ['due_date'], message: 'The due date cannot be before the invoice date.' })
    }
    if (values.invoice_discount_type === 'percent' && Number(values.invoice_discount_value) > 100) {
      ctx.addIssue({ code: 'custom', path: ['invoice_discount_value'], message: 'A percentage discount cannot be more than 100%.' })
    }
  })

export type InvoiceFormValues = z.infer<typeof invoiceFormSchema>
export type ItemFormValues = InvoiceFormValues['items'][number]

const str = (value: string | number | null | undefined): string => (value === null || value === undefined ? '' : String(value))

/** Drop trailing zeros the API's DECIMAL columns add ("2.5000" → "2.5") so inputs read naturally. */
export function trimDecimal(value: string | number | null | undefined): string {
  const text = str(value)
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text
}

export function emptyItem(taxRate = ''): ItemFormValues {
  return { item_code: '', description: '', quantity: '1', unit: '', unit_price: '', discount_type: '', discount_value: '', tax_rate: trimDecimal(taxRate) === '0' ? '' : trimDecimal(taxRate) }
}

export function toFormValues(source: Invoice | InvoiceDefaults): InvoiceFormValues {
  const sender = source.sender_details ?? {}
  const recipient = source.recipient_details ?? {}
  return {
    invoice_number: 'invoice_number' in source ? source.invoice_number : '',
    number_required: 'invoice_number' in source,
    status: source.status,
    title: str(source.title),
    invoice_date: source.invoice_date,
    due_date: str(source.due_date),
    currency: source.currency,
    decimal_places: String(source.decimal_places),
    formatting: resolveFormatting(source.formatting),
    tax_mode: source.tax_mode,
    invoice_discount_type: source.invoice_discount_type ?? '',
    invoice_discount_value: trimDecimal(source.invoice_discount_value),
    discount_applies: source.discount_applies ?? 'before_tax',
    extra_charges: (source.extra_charges ?? []).map((charge) => ({ label: charge.label, amount: trimDecimal(charge.amount), tax_rate: trimDecimal(charge.tax_rate) })),
    sender_details: {
      name: str(sender.name),
      address: str(sender.address),
      email: str(sender.email),
      phone: str(sender.phone),
      tax_id: str(sender.tax_id),
      website: str(sender.website),
      logo_asset_id: sender.logo_asset_id ?? null,
      logo_url: sender.logo_url ?? null,
    },
    recipient_details: {
      name: str(recipient.name),
      company: str(recipient.company),
      address: str(recipient.address),
      email: str(recipient.email),
      phone: str(recipient.phone),
      tax_id: str(recipient.tax_id),
    },
    name: str(source.name),
    reference_number: str(source.reference_number),
    purchase_order_number: str(source.purchase_order_number),
    payment_terms: str(source.payment_terms),
    introduction: str(source.introduction),
    notes: str(source.notes),
    terms: str(source.terms),
    payment_instructions: str(source.payment_instructions),
    footer_text: str(source.footer_text),
    hidden_fields: source.hidden_fields ?? [],
    items: source.items.map((item) => ({
      item_code: str(item.item_code),
      description: item.description,
      quantity: trimDecimal(item.quantity),
      unit: str(item.unit),
      unit_price: trimDecimal(item.unit_price),
      discount_type: item.discount_type ?? '',
      discount_value: trimDecimal(item.discount_value),
      tax_rate: trimDecimal(item.tax_rate),
    })),
    layout_config: (source.layout_config as Layout | null) ?? defaultLayout(),
    template_id: source.template_id ?? null,
    contact_id: source.contact_id ?? null,
  }
}

const nullable = (value: string): string | null => (value.trim() === '' ? null : value.trim())

export function toPayload(values: InvoiceFormValues, lockVersion?: number): InvoicePayload {
  const { logo_url: _logoUrl, ...sender } = values.sender_details
  void _logoUrl
  return {
    invoice_number: nullable(values.invoice_number),
    status: values.status,
    title: nullable(values.title),
    invoice_date: values.invoice_date,
    due_date: nullable(values.due_date),
    currency: values.currency,
    decimal_places: Number(values.decimal_places),
    formatting: values.formatting,
    tax_mode: values.tax_mode,
    invoice_discount_type: values.invoice_discount_type || null,
    invoice_discount_value: values.invoice_discount_type ? nullable(values.invoice_discount_value) : null,
    discount_applies: values.discount_applies,
    extra_charges: values.extra_charges.map((charge) => ({ label: charge.label.trim(), amount: charge.amount, tax_rate: nullable(charge.tax_rate) })),
    sender_details: {
      name: nullable(sender.name),
      address: nullable(sender.address),
      email: nullable(sender.email),
      phone: nullable(sender.phone),
      tax_id: nullable(sender.tax_id),
      website: nullable(sender.website),
      logo_asset_id: sender.logo_asset_id,
    },
    recipient_details: {
      name: nullable(values.recipient_details.name),
      company: nullable(values.recipient_details.company),
      address: nullable(values.recipient_details.address),
      email: nullable(values.recipient_details.email),
      phone: nullable(values.recipient_details.phone),
      tax_id: nullable(values.recipient_details.tax_id),
    },
    name: nullable(values.name),
    reference_number: nullable(values.reference_number),
    purchase_order_number: nullable(values.purchase_order_number),
    payment_terms: nullable(values.payment_terms),
    introduction: nullable(values.introduction),
    notes: nullable(values.notes),
    terms: nullable(values.terms),
    payment_instructions: nullable(values.payment_instructions),
    footer_text: nullable(values.footer_text),
    hidden_fields: values.hidden_fields as HideableField[],
    items: values.items.map((item) => ({
      item_code: nullable(item.item_code),
      description: item.description.trim(),
      quantity: item.quantity,
      unit: nullable(item.unit),
      unit_price: item.unit_price,
      discount_type: item.discount_type || null,
      discount_value: item.discount_type ? nullable(item.discount_value) : null,
      tax_rate: nullable(item.tax_rate),
    })),
    layout_config: values.layout_config,
    template_id: values.template_id,
    contact_id: values.contact_id,
    ...(lockVersion === undefined ? {} : { lock_version: lockVersion }),
  }
}
