import type { Path, UseFormSetError } from 'react-hook-form'
import { z } from 'zod'
import { trimDecimal } from '@/features/invoices/editor/form'
import type { RecipientDetails } from '@/features/invoices/types'
import { ApiError, errorMessage } from '@/lib/api'
import type { Contact, ContactInput, ContactType } from './types'

const text = (max: number) => z.string().max(max, `Use ${max} characters or fewer.`)
const optionalEmail = z.union([z.literal(''), z.email('Enter a valid email address.')])

export const contactSchema = z
  .object({
    contact_type: z.enum(['individual', 'company']),
    first_name: text(100),
    last_name: text(100),
    company_name: text(255),
    display_name: text(255),
    primary_email: optionalEmail,
    emails: z.array(z.object({ email: z.email('Enter a valid email address.'), label: text(50) })).max(10, 'A contact can have up to 10 extra addresses.'),
    phone: text(50),
    billing_address: z.object({ line1: text(255), line2: text(255), city: text(100), region: text(100), postal_code: text(30), country: text(100) }),
    tax_id: text(100),
    default_currency: z.string(),
    default_payment_terms: text(255),
    default_tax_rate: z
      .string()
      .regex(/^\d{0,3}(\.\d{0,4})?$/, 'Use a rate such as 12 or 7.5.')
      .refine((value) => Number(value || 0) <= 100, 'A rate cannot be more than 100%.'),
    notes: text(10000),
  })
  .superRefine((values, ctx) => {
    if (!displayName(values)) ctx.addIssue({ code: 'custom', path: ['first_name'], message: 'Enter a name or a company name.' })
    const primary = values.primary_email.trim().toLowerCase()
    values.emails.forEach((row, index) => {
      if (primary && row.email.trim().toLowerCase() === primary) ctx.addIssue({ code: 'custom', path: ['emails', index, 'email'], message: 'This is already the primary email.' })
    })
  })

export type ContactFormValues = z.infer<typeof contactSchema>

/** The name lists show, as the API derives it: the one given, else the company or the person's name. */
export function displayName(values: Pick<ContactFormValues, 'display_name' | 'company_name' | 'first_name' | 'last_name' | 'contact_type'>): string {
  const given = values.display_name.trim()
  if (given) return given
  const company = values.company_name.trim()
  const person = `${values.first_name.trim()} ${values.last_name.trim()}`.trim()
  return (values.contact_type === 'company' || !person) && company ? company : person
}

const s = (value: string | null | undefined) => value ?? ''
const n = (value: string) => (value.trim() === '' ? null : value.trim())

export function emptyContact(type: ContactType = 'individual'): ContactFormValues {
  return {
    contact_type: type,
    first_name: '',
    last_name: '',
    company_name: '',
    display_name: '',
    primary_email: '',
    emails: [],
    phone: '',
    billing_address: { line1: '', line2: '', city: '', region: '', postal_code: '', country: '' },
    tax_id: '',
    default_currency: '',
    default_payment_terms: '',
    default_tax_rate: '',
    notes: '',
  }
}

export function toContactValues(contact: Contact): ContactFormValues {
  const address = contact.billing_address
  return {
    contact_type: contact.contact_type,
    first_name: s(contact.first_name),
    last_name: s(contact.last_name),
    company_name: s(contact.company_name),
    // Shown empty when it is only the derived name, so editing the names keeps it in step.
    display_name: contact.display_name === displayName({ ...emptyContact(contact.contact_type), first_name: s(contact.first_name), last_name: s(contact.last_name), company_name: s(contact.company_name) }) ? '' : contact.display_name,
    primary_email: s(contact.primary_email),
    emails: (contact.emails ?? []).filter((row) => !row.is_primary).map((row) => ({ email: row.email, label: s(row.label) })),
    phone: s(contact.phone),
    billing_address: { line1: s(address.line1), line2: s(address.line2), city: s(address.city), region: s(address.region), postal_code: s(address.postal_code), country: s(address.country) },
    tax_id: s(contact.tax_id),
    default_currency: s(contact.default_currency),
    default_payment_terms: s(contact.default_payment_terms),
    default_tax_rate: trimDecimal(s(contact.default_tax_settings?.tax_rate)),
    notes: s(contact.notes),
  }
}

export function toContactInput(values: ContactFormValues): ContactInput {
  const address = values.billing_address
  return {
    contact_type: values.contact_type,
    first_name: n(values.first_name),
    last_name: n(values.last_name),
    company_name: n(values.company_name),
    display_name: n(values.display_name),
    primary_email: n(values.primary_email),
    emails: values.emails.map((row) => ({ email: row.email.trim(), label: n(row.label) })),
    phone: n(values.phone),
    billing_address: { line1: n(address.line1), line2: n(address.line2), city: n(address.city), region: n(address.region), postal_code: n(address.postal_code), country: n(address.country) },
    tax_id: n(values.tax_id),
    default_currency: n(values.default_currency),
    default_payment_terms: n(values.default_payment_terms),
    default_tax_settings: n(values.default_tax_rate) ? { tax_rate: n(values.default_tax_rate) } : null,
    notes: n(values.notes),
  }
}

/**
 * A new contact pre-filled from an invoice's recipient, for "Save as contact". The free-text address goes into the
 * first street line; the user can split it up afterwards.
 */
export function contactFromRecipient(recipient: RecipientDetails): ContactFormValues {
  const name = s(recipient.name).trim()
  const company = s(recipient.company).trim()
  const [first, ...rest] = name.split(/\s+/)
  const lines = s(recipient.address).split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  return {
    ...emptyContact(!name && company ? 'company' : 'individual'),
    first_name: name ? first : '',
    last_name: name ? rest.join(' ') : '',
    company_name: company,
    primary_email: s(recipient.email).trim(),
    phone: s(recipient.phone).trim(),
    tax_id: s(recipient.tax_id).trim(),
    billing_address: { line1: lines[0] ?? '', line2: lines.slice(1).join(', '), city: '', region: '', postal_code: '', country: '' },
  }
}

/**
 * Put the API's validation messages on the matching fields; returns a message for anything that has no field.
 */
export function applyContactErrors(error: unknown, setError: UseFormSetError<ContactFormValues>): string | null {
  if (!(error instanceof ApiError) || !error.isValidation) return errorMessage(error)
  let unmatched: string | null = null
  for (const [key, messages] of Object.entries(error.errors)) {
    const field = key === 'display_name' && messages[0]?.startsWith('Enter a name') ? 'first_name' : key === 'default_tax_settings.tax_rate' ? 'default_tax_rate' : key
    if (/^(contact_type|first_name|last_name|company_name|display_name|primary_email|phone|tax_id|default_currency|default_payment_terms|default_tax_rate|notes|billing_address\.\w+|emails\.\d+\.(email|label))$/.test(field)) {
      setError(field as Path<ContactFormValues>, { message: messages[0] })
    } else {
      unmatched ??= messages[0]
    }
  }
  return unmatched ?? 'Some fields need attention.'
}
