import { buildDocumentData, type DocumentData } from '@/features/designer/document-data'
import type { Layout } from '@/features/designer/spec'
import { toFormValues } from '@/features/invoices/editor/form'
import type { InvoiceDefaults } from '@/features/invoices/types'
import { calculateInvoice } from '@/lib/invoice-calc'

/** A believable invoice used to preview templates, so a design is judged with real-looking content. */
export const SAMPLE: InvoiceDefaults = {
  invoice_number_preview: 'INV-2026-0042',
  default_tax_rate: '12',
  status: 'draft',
  name: null,
  title: 'Invoice',
  invoice_date: '2026-10-27',
  due_date: '2026-11-26',
  currency: 'USD',
  decimal_places: 2,
  formatting: { locale: 'en-US', currency_display: 'symbol', thousands_separator: null, decimal_separator: null, date_format: 'medium' },
  tax_mode: 'exclusive',
  invoice_discount_type: null,
  invoice_discount_value: null,
  discount_applies: 'before_tax',
  extra_charges: [],
  sender_details: { name: 'Studio North Design Co.', address: '88 Harbour Street\nSpringfield 1226', email: 'billing@studionorth.test', phone: '+1 555 0142' },
  recipient_details: { name: 'Ada Lovelace', company: 'Acme Corporation', address: '21 Analytical Engine Way\nLondon NW1' },
  reference_number: 'PRJ-7781',
  purchase_order_number: 'PO-118',
  payment_terms: 'Net 30',
  introduction: null,
  notes: 'Thank you for your business!',
  terms: 'Payment is due within 30 days.',
  payment_instructions: 'Bank transfer to account 0012-3456-7890.',
  footer_text: 'Studio North Design Co. · studionorth.test',
  hidden_fields: [],
  items: [
    { item_code: null, description: 'Brand identity design', quantity: '1', unit: null, unit_price: '2400', discount_type: null, discount_value: null, tax_rate: '12' },
    { item_code: null, description: 'Website design, 5 pages', quantity: '5', unit: 'pages', unit_price: '450', discount_type: null, discount_value: null, tax_rate: '12' },
    { item_code: null, description: 'Hosting (12 months)', quantity: '12', unit: 'mo', unit_price: '25', discount_type: null, discount_value: null, tax_rate: '12' },
  ],
  layout_config: null as unknown as Layout,
}

/** The sample invoice laid out for a design: what thumbnails and the template editor show. */
export function sampleDocumentData(layout: Layout): DocumentData {
  const values = toFormValues({ ...SAMPLE, layout_config: layout })
  const result = calculateInvoice(values.items.map((item) => ({ ...item, discount_type: item.discount_type || null })), [], { decimal_places: 2, tax_mode: 'exclusive' })
  return buildDocumentData(values, result, SAMPLE.invoice_number_preview)
}
