import { describe, expect, it } from 'vitest'
import { emptyItem, toFormValues } from '@/features/invoices/editor/form'
import type { InvoiceDefaults } from '@/features/invoices/types'
import { defaultLayout } from '@/features/designer/spec'
import { contactFromRecipient, contactSchema, displayName, emptyContact, toContactInput, toContactValues } from './form'
import { contactPatch, differsFromContact, recipientFromContact } from './recipient'
import type { Contact } from './types'

function contact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: 7,
    contact_type: 'company',
    first_name: 'Ada',
    last_name: 'Lovelace',
    company_name: 'Analytical Engines',
    display_name: 'Analytical Engines',
    primary_email: 'ada@engines.test',
    emails: [
      { id: 1, email: 'ada@engines.test', label: null, is_primary: true },
      { id: 2, email: 'accounts@engines.test', label: 'Accounts', is_primary: false },
    ],
    phone: '+63 1',
    billing_address: { line1: '21 Engine Way', line2: null, city: 'Cagayan de Oro', region: null, postal_code: '9000', country: 'Philippines' },
    tax_id: 'TIN-1',
    default_currency: 'PHP',
    default_payment_terms: 'Net 15',
    default_tax_settings: { tax_rate: '12.0000' },
    notes: null,
    recipient: { name: 'Ada Lovelace', company: 'Analytical Engines', address: '21 Engine Way\nCagayan de Oro 9000\nPhilippines', email: 'ada@engines.test', phone: '+63 1', tax_id: 'TIN-1' },
    created_at: '2026-10-27T00:00:00Z',
    updated_at: '2026-10-27T00:00:00Z',
    ...overrides,
  }
}

function invoiceValues() {
  const defaults = {
    invoice_number_preview: 'INV-1', default_tax_rate: '0', status: 'draft', name: null, title: 'Invoice', invoice_date: '2026-10-27', due_date: null,
    currency: 'USD', decimal_places: 2, formatting: null, tax_mode: 'exclusive', invoice_discount_type: null, invoice_discount_value: null, discount_applies: 'before_tax',
    extra_charges: [], sender_details: {}, recipient_details: {}, reference_number: null, purchase_order_number: null, payment_terms: 'Net 30', introduction: null, notes: null,
    terms: null, payment_instructions: null, footer_text: null, hidden_fields: [], items: [], layout_config: defaultLayout(),
  } as unknown as InvoiceDefaults
  const values = toFormValues(defaults)
  return { ...values, items: [{ ...emptyItem(), description: 'Design', tax_rate: '' }, { ...emptyItem(), description: 'Hosting', tax_rate: '5' }] }
}

describe('contact form', () => {
  it('names a contact the way the API does', () => {
    const base = emptyContact()
    expect(displayName({ ...base, first_name: 'Ada', last_name: 'Lovelace', company_name: 'Engines' })).toBe('Ada Lovelace')
    expect(displayName({ ...base, contact_type: 'company', first_name: 'Ada', company_name: 'Engines' })).toBe('Engines')
    expect(displayName({ ...base, company_name: 'Engines' })).toBe('Engines')
    expect(displayName({ ...base, first_name: 'Ada', display_name: ' Lady A ' })).toBe('Lady A')
    expect(displayName(base)).toBe('')
  })

  it('requires a name or company and valid, distinct emails', () => {
    const issues = (values: Parameters<typeof contactSchema.safeParse>[0]) => contactSchema.safeParse(values).error?.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`) ?? []
    expect(issues(emptyContact())).toEqual(['first_name: Enter a name or a company name.'])
    expect(issues({ ...emptyContact(), first_name: 'Ada', primary_email: 'nope', emails: [{ email: 'x', label: '' }] })).toEqual(['primary_email: Enter a valid email address.', 'emails.0.email: Enter a valid email address.'])
    expect(issues({ ...emptyContact(), first_name: 'Ada', primary_email: 'a@x.test', emails: [{ email: 'A@x.test', label: '' }] })).toEqual(['emails.0.email: This is already the primary email.'])
    expect(issues({ ...emptyContact(), first_name: 'Ada', default_tax_rate: '120' })).toEqual(['default_tax_rate: A rate cannot be more than 100%.'])
  })

  it('round-trips a saved contact through the form, sending nulls for empty fields', () => {
    const values = toContactValues(contact())
    expect(values.display_name).toBe('')
    expect(values.emails).toEqual([{ email: 'accounts@engines.test', label: 'Accounts' }])
    expect(values.default_tax_rate).toBe('12')
    const input = toContactInput(values)
    expect(input).toMatchObject({ contact_type: 'company', display_name: null, primary_email: 'ada@engines.test', notes: null, default_tax_settings: { tax_rate: '12' } })
    expect(input.billing_address).toEqual({ line1: '21 Engine Way', line2: null, city: 'Cagayan de Oro', region: null, postal_code: '9000', country: 'Philippines' })
    expect(toContactValues(contact({ display_name: 'Engines HQ' })).display_name).toBe('Engines HQ')
  })

  it('pre-fills a new contact from an invoice recipient', () => {
    expect(contactFromRecipient({ name: 'Grace Brewster Hopper', company: 'Navy', address: '1 Pier\nNorfolk\nUSA', email: 'grace@navy.test', phone: '1', tax_id: null })).toMatchObject({
      contact_type: 'individual',
      first_name: 'Grace',
      last_name: 'Brewster Hopper',
      company_name: 'Navy',
      primary_email: 'grace@navy.test',
      billing_address: { line1: '1 Pier', line2: 'Norfolk, USA' },
    })
    expect(contactFromRecipient({ company: 'Initech' }).contact_type).toBe('company')
  })
})

describe('choosing a contact on an invoice', () => {
  it('copies the contact into the recipient and links it, without defaults on an existing invoice', () => {
    const patch = contactPatch(invoiceValues(), contact(), { applyDefaults: false })
    expect(patch).toEqual({ contact_id: 7, recipient_details: recipientFromContact(contact()) })
  })

  it('applies the contact’s currency, terms and tax rate to a new invoice, leaving lines with a rate alone', () => {
    const patch = contactPatch(invoiceValues(), contact(), { applyDefaults: true })
    expect(patch).toMatchObject({ currency: 'PHP', decimal_places: '2', payment_terms: 'Net 15' })
    expect(patch.items?.map((item) => item.tax_rate)).toEqual(['12', '5'])
    expect(contactPatch(invoiceValues(), contact({ default_currency: null, default_payment_terms: null, default_tax_settings: null }), { applyDefaults: true })).toEqual({ contact_id: 7, recipient_details: recipientFromContact(contact()) })
  })

  it('notices when the invoice copy no longer matches the contact, ignoring surrounding spaces', () => {
    const copy = recipientFromContact(contact())
    expect(differsFromContact({ ...copy, name: ' Ada Lovelace ' }, contact())).toBe(false)
    expect(differsFromContact(copy, contact({ recipient: { ...contact().recipient, email: 'new@engines.test' } }))).toBe(true)
  })
})
