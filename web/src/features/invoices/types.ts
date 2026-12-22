import type { Layout } from '@/features/designer/spec'
import type { Formatting } from '@/lib/format'
import type { DiscountApplies, DiscountType, TaxMode } from '@/lib/invoice-calc'

export type InvoiceStatus = 'draft' | 'finalized' | 'scheduled' | 'sent' | 'canceled'

export interface SenderDetails {
  name?: string | null
  address?: string | null
  email?: string | null
  phone?: string | null
  tax_id?: string | null
  website?: string | null
  logo_asset_id?: number | null
  /** Short-lived signed URL; read-only, never sent back. */
  logo_url?: string | null
}

export interface RecipientDetails {
  name?: string | null
  company?: string | null
  address?: string | null
  email?: string | null
  phone?: string | null
  tax_id?: string | null
}

export interface ExtraCharge {
  label: string
  amount: string
  tax_rate: string | null
}

export interface InvoiceItem {
  id?: number
  item_code: string | null
  description: string
  quantity: string
  unit: string | null
  unit_price: string
  discount_type: DiscountType | null
  discount_value: string | null
  tax_rate: string | null
  line_subtotal?: string
  line_discount?: string
  line_tax?: string
  line_total?: string
}

/** Optional fields a user can hide from the invoice document (mirrors InvoiceFields::HIDEABLE in the API). */
export type HideableField =
  | 'title'
  | 'due_date'
  | 'reference_number'
  | 'purchase_order_number'
  | 'payment_terms'
  | 'introduction'
  | 'notes'
  | 'terms'
  | 'payment_instructions'
  | 'footer_text'
  | 'sender.logo'
  | 'sender.email'
  | 'sender.phone'
  | 'sender.tax_id'
  | 'sender.website'
  | 'recipient.company'
  | 'recipient.email'
  | 'recipient.phone'
  | 'recipient.tax_id'
  | 'items.item_code'
  | 'items.unit'
  | 'items.discount'
  | 'items.tax'

/** The editable part of an invoice, as sent to POST/PUT /invoices. */
export interface InvoiceContent {
  status: InvoiceStatus
  /** A label for finding the invoice in the list; never printed on the document. */
  name: string | null
  title: string | null
  invoice_date: string
  due_date: string | null
  currency: string
  decimal_places: number
  formatting: Formatting
  tax_mode: TaxMode
  invoice_discount_type: DiscountType | null
  invoice_discount_value: string | null
  discount_applies: DiscountApplies
  extra_charges: ExtraCharge[]
  sender_details: SenderDetails
  recipient_details: RecipientDetails
  reference_number: string | null
  purchase_order_number: string | null
  payment_terms: string | null
  introduction: string | null
  notes: string | null
  terms: string | null
  payment_instructions: string | null
  footer_text: string | null
  hidden_fields: HideableField[]
  items: InvoiceItem[]
  layout_config: Layout
  template_id?: number | null
  /** The contact the invoice is addressed to; recipient_details is the invoice's own copy of their details. */
  contact_id?: number | null
}

export interface Invoice extends InvoiceContent {
  id: number
  invoice_number: string
  number_is_manual: boolean
  subtotal: string
  discount_total: string
  tax_total: string
  extra_charges_total: string
  grand_total: string
  duplicated_from_id: number | null
  lock_version: number
  created_at: string
  updated_at: string
}

export interface InvoiceSummary {
  id: number
  invoice_number: string
  name: string | null
  status: InvoiceStatus
  client_name: string
  contact_id: number | null
  /** The latest email's own status, separate from the invoice status. */
  latest_email?: { status: import('@/features/email/types').EmailDeliveryStatus; recipient_email: string; at: string | null } | null
  invoice_date: string
  due_date: string | null
  currency: string
  decimal_places: number
  formatting: Partial<Formatting> | null
  grand_total: string
  updated_at: string
}

export interface InvoiceDefaults extends InvoiceContent {
  invoice_number_preview: string
  default_tax_rate: string
}

export interface Paginated<T> {
  data: T[]
  meta: { current_page: number; last_page: number; per_page: number; total: number; from: number | null; to: number | null }
}

export interface AccountSettings {
  default_currency: string
  default_decimal_places: number
  default_tax_mode: TaxMode
  default_tax_rate: string
  payment_terms_days: number
  default_payment_terms: string | null
  formatting: Formatting
  sender_details: SenderDetails
  default_notes: string | null
  default_terms: string | null
  default_payment_instructions: string | null
  default_footer_text: string | null
  duplicate_invoice_date: 'today' | 'original'
  duplicate_due_date: 'recalculate' | 'preserve'
}

export type NumberSegment = 'none' | 'year' | 'year_month'
export type NumberResetPeriod = 'never' | 'yearly' | 'monthly'

export interface NumberFormat {
  prefix: string | null
  separator: string | null
  segment: NumberSegment
  padding_length: number
  suffix: string | null
  reset_period: NumberResetPeriod
  start_number: number
}

export interface NumberSettings extends NumberFormat {
  next_number: number
  next_preview: string
}

export interface UploadedAsset {
  id: number
  kind: 'logo' | 'signature'
  mime_type: string
  width: number | null
  height: number | null
  url: string
}

export interface InvoiceTemplate {
  id: number
  name: string
  description: string | null
  is_system: boolean
  system_key: string | null
  /** The built-in template a custom copy came from; it can be restored to that design. */
  based_on: string | null
  layout_config: Layout
  updated_at: string
}
