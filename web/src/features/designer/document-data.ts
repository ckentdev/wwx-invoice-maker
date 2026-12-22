// Everything the invoice document shows, already formatted for display. Built from the editor's form values and
// the live calculation, so the canvas reflects unsaved edits immediately.
import type { InvoiceFormValues } from '@/features/invoices/editor/form'
import { apiUrl } from '@/lib/api'
import { formatInvoiceDate, formatMoney, type Formatting } from '@/lib/format'
import { add, parse, sub, toFixed } from '@/lib/decimal'
import type { CalcResult } from '@/lib/invoice-calc'
import { fixedLabel, type ElementProps, type FixedLabel } from './spec'

export interface DocumentItem {
  code: string
  description: string
  quantity: string
  unit: string
  unitPrice: string
  /** The line amount without tax, for the "Total excl. VAT" column. */
  totalExcl: string
  /** The line amount with tax applied, for the "Total incl. VAT" column. */
  totalIncl: string
  /** "unit price x quantity", for the merged column. */
  priceQuantity: string
  discount: string
  taxRate: string
  amount: string
}

export interface DocumentData {
  invoiceNumber: string
  title: string | null
  invoiceDate: string
  dueDate: string | null
  logoUrl: string | null
  businessName: string
  senderLines: string[]
  recipientLines: string[]
  reference: { key: 'labelReference' | 'labelPurchaseOrder' | 'labelPaymentTerms'; value: string }[]
  columns: { code: boolean; unit: boolean; discount: boolean; tax: boolean }
  items: DocumentItem[]
  totals: TotalsRow[]
  introduction: string | null
  notes: string | null
  paymentInstructions: string | null
  terms: string | null
  footerText: string | null
  taxInclusive: boolean
}

/** One summary row. The wording comes from the totals element (totalsLabel), so users can rename it. */
export interface TotalsRow {
  kind: 'subtotal' | 'discount' | 'charges' | 'net' | 'tax' | 'total' | 'due'
  value: string
  /** Tax rows: the rate ("12") and the formatted amount it applies to. */
  rate?: string
  taxable?: string
}

const TOTALS_TOGGLES: Partial<Record<TotalsRow['kind'], keyof ElementProps>> = { subtotal: 'showSubtotal', discount: 'showDiscount', charges: 'showCharges', net: 'showNet', tax: 'showTax', due: 'showDue' }

/** The summary rows, in order; each tax rate gets its own row. Mirrors InvoiceDocument::totals() in the API. */
export function buildTotals(result: CalcResult, money: (amount: string) => string, currency: string, places: number, { zeroDiscount = true }: { zeroDiscount?: boolean } = {}): TotalsRow[] {
  const t = result.totals
  const zero = money('0')
  const rows: TotalsRow[] = [{ kind: 'subtotal', value: money(t.subtotal) }]
  // The printed invoice always shows the discount (as 0.00 when there is none); the editor's card skips it then.
  // Extra charges only show when there are some.
  if (zeroDiscount || money(t.discount_total) !== zero) rows.push({ kind: 'discount', value: money(t.discount_total) === zero ? zero : `−${money(t.discount_total)}` })
  if (money(t.extra_charges_total) !== zero) rows.push({ kind: 'charges', value: money(t.extra_charges_total) })
  rows.push({ kind: 'net', value: money(toFixed(sub(parse(t.grand_total), parse(t.tax_total)), places)) })
  for (const tax of result.tax_breakdown) rows.push({ kind: 'tax', value: money(tax.tax), rate: tax.rate, taxable: money(tax.taxable) })
  const total = money(t.grand_total)
  rows.push({ kind: 'total', value: total }, { kind: 'due', value: total.includes(currency) ? total : `${total} ${currency}` })
  return rows
}

/** The rows the totals element shows, given its "Show …" switches (the total itself always shows). */
export function visibleTotals(rows: TotalsRow[], props: ElementProps): TotalsRow[] {
  return rows.filter((row) => {
    const toggle = TOTALS_TOGGLES[row.kind]
    return !toggle || props[toggle] !== false
  })
}

/** A summary row's name, e.g. "VAT (12% on $20.00)" for a tax row. */
export function totalsLabel(row: TotalsRow, props: ElementProps): string {
  const key = `label${row.kind[0].toUpperCase()}${row.kind.slice(1)}` as FixedLabel
  const label = fixedLabel('totals', props, key)
  return row.kind === 'tax' ? `${label} (${row.rate}% on ${row.taxable})` : label
}

const trimmed = (value: string | null | undefined) => (value ?? '').trim()

function lines(...values: (string | null | undefined | false)[]): string[] {
  return values.flatMap((value) => (value ? value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : []))
}

function plainNumber(value: string): string {
  if (!value) return ''
  return value.includes('.') ? value.replace(/\.?0+$/, '') : value
}

export function buildDocumentData(values: InvoiceFormValues, result: CalcResult, numberDisplay: string): DocumentData {
  const hidden = new Set(values.hidden_fields)
  const shown = (field: string, value: string | null | undefined) => (hidden.has(field) ? '' : trimmed(value))
  const places = Number(values.decimal_places)
  const formatting: Formatting = values.formatting
  const money = (amount: string) => formatMoney(amount, values.currency, places, formatting)
  const sender = values.sender_details
  const recipient = values.recipient_details

  const reference: DocumentData['reference'] = [
    { key: 'labelReference' as const, value: shown('reference_number', values.reference_number) },
    { key: 'labelPurchaseOrder' as const, value: shown('purchase_order_number', values.purchase_order_number) },
    { key: 'labelPaymentTerms' as const, value: shown('payment_terms', values.payment_terms) },
  ].filter((row) => row.value !== '')

  return {
    invoiceNumber: numberDisplay,
    title: hidden.has('title') ? null : trimmed(values.title) || 'Invoice',
    invoiceDate: formatInvoiceDate(values.invoice_date, formatting),
    dueDate: hidden.has('due_date') || !values.due_date ? null : formatInvoiceDate(values.due_date, formatting),
    logoUrl: hidden.has('sender.logo') ? null : apiUrl(sender.logo_url),
    businessName: trimmed(sender.name),
    senderLines: lines(sender.address, shown('sender.email', sender.email), shown('sender.phone', sender.phone), shown('sender.website', sender.website), shown('sender.tax_id', sender.tax_id) && `Tax ID: ${trimmed(sender.tax_id)}`),
    recipientLines: lines(recipient.name, shown('recipient.company', recipient.company), recipient.address, shown('recipient.email', recipient.email), shown('recipient.phone', recipient.phone), shown('recipient.tax_id', recipient.tax_id) && `Tax ID: ${trimmed(recipient.tax_id)}`),
    reference,
    columns: { code: !hidden.has('items.item_code'), unit: !hidden.has('items.unit'), discount: !hidden.has('items.discount'), tax: !hidden.has('items.tax') },
    items: values.items.map((item, index) => ({
      code: trimmed(item.item_code),
      description: trimmed(item.description),
      quantity: plainNumber(item.quantity),
      unit: trimmed(item.unit),
      unitPrice: money(item.unit_price || '0'),
      priceQuantity: `${money(item.unit_price || '0')} x ${plainNumber(item.quantity)}`,
      discount: item.discount_type === 'percent' && item.discount_value ? `${plainNumber(item.discount_value)}%` : item.discount_type === 'fixed' && item.discount_value ? money(item.discount_value) : '',
      taxRate: item.tax_rate && Number(item.tax_rate) !== 0 ? `${plainNumber(item.tax_rate)}%` : '',
      amount: money(result.lines[index]?.line_total ?? '0'),
      totalIncl: money(toFixed(values.tax_mode === 'inclusive' ? parse(result.lines[index]?.line_total ?? '0') : add(parse(result.lines[index]?.line_total ?? '0'), parse(result.lines[index]?.line_tax ?? '0')), places)),
      // Inclusive prices already hold their tax, so the amount without it is what is left after taking the tax off.
      totalExcl: money(toFixed(values.tax_mode === 'inclusive' ? sub(parse(result.lines[index]?.line_total ?? '0'), parse(result.lines[index]?.line_tax ?? '0')) : parse(result.lines[index]?.line_total ?? '0'), places)),
    })),
    totals: buildTotals(result, money, values.currency, places),
    introduction: shown('introduction', values.introduction) || null,
    notes: shown('notes', values.notes) || null,
    paymentInstructions: shown('payment_instructions', values.payment_instructions) || null,
    terms: shown('terms', values.terms) || null,
    footerText: shown('footer_text', values.footer_text) || null,
    taxInclusive: values.tax_mode === 'inclusive',
  }
}
