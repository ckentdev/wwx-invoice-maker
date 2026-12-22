// How a contact maps onto an invoice. Choosing a contact copies its details into the invoice's own recipient
// fields (a snapshot); nothing here runs on its own, so editing a contact never changes an existing invoice.
import { trimDecimal, type InvoiceFormValues } from '@/features/invoices/editor/form'
import { currencyDecimals } from '@/lib/currencies'
import type { Contact } from './types'

export interface RecipientFields {
  name: string
  company: string
  address: string
  email: string
  phone: string
  tax_id: string
}

const s = (value: string | null | undefined) => value ?? ''

/** The invoice recipient fields filled from a contact. */
export function recipientFromContact(contact: Contact): RecipientFields {
  const { recipient } = contact
  return { name: s(recipient.name), company: s(recipient.company), address: s(recipient.address), email: s(recipient.email), phone: s(recipient.phone), tax_id: s(recipient.tax_id) }
}

/** Whether the invoice's recipient no longer matches the contact's current details (whitespace aside). */
export function differsFromContact(recipient: RecipientFields, contact: Contact): boolean {
  const current = recipientFromContact(contact)
  return (Object.keys(current) as (keyof RecipientFields)[]).some((key) => current[key].trim() !== s(recipient[key]).trim())
}

/** The contact's invoice defaults that are set; applied when a contact is chosen for a new invoice. */
export function contactDefaults(contact: Contact): { currency?: string; payment_terms?: string; tax_rate?: string } {
  const defaults: { currency?: string; payment_terms?: string; tax_rate?: string } = {}
  if (contact.default_currency) defaults.currency = contact.default_currency
  if (contact.default_payment_terms) defaults.payment_terms = contact.default_payment_terms
  const rate = trimDecimal(contact.default_tax_settings?.tax_rate ?? '')
  if (rate !== '') defaults.tax_rate = rate
  return defaults
}

/**
 * The invoice form changes for choosing a contact: the recipient copy and the link, plus (for a new invoice) the
 * contact's currency, payment terms and tax rate on lines that have none yet.
 */
export function contactPatch(values: InvoiceFormValues, contact: Contact, { applyDefaults }: { applyDefaults: boolean }): Partial<InvoiceFormValues> {
  const patch: Partial<InvoiceFormValues> = { recipient_details: recipientFromContact(contact), contact_id: contact.id }
  if (!applyDefaults) return patch
  const defaults = contactDefaults(contact)
  if (defaults.currency && defaults.currency !== values.currency) {
    patch.currency = defaults.currency
    patch.decimal_places = String(currencyDecimals(defaults.currency))
  }
  if (defaults.payment_terms) patch.payment_terms = defaults.payment_terms
  if (defaults.tax_rate && values.items.some((item) => item.tax_rate === '')) {
    patch.items = values.items.map((item) => (item.tax_rate === '' ? { ...item, tax_rate: defaults.tax_rate! } : item))
  }
  return patch
}
