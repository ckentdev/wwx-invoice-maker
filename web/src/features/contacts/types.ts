import type { RecipientDetails } from '@/features/invoices/types'
import type { TaxMode } from '@/lib/invoice-calc'

export type ContactType = 'individual' | 'company'

export interface ContactAddress {
  line1: string | null
  line2: string | null
  city: string | null
  region: string | null
  postal_code: string | null
  country: string | null
}

export interface ContactEmail {
  id: number
  email: string
  label: string | null
  is_primary: boolean
}

export interface Contact {
  id: number
  contact_type: ContactType
  first_name: string | null
  last_name: string | null
  company_name: string | null
  display_name: string
  primary_email: string | null
  emails?: ContactEmail[]
  phone: string | null
  billing_address: ContactAddress
  tax_id: string | null
  default_currency: string | null
  default_payment_terms: string | null
  default_tax_settings: { tax_rate?: string | null; tax_mode?: TaxMode | null } | null
  notes: string | null
  invoices_count?: number
  last_invoice_date?: string | null
  /** What an invoice copies when this contact is chosen as its recipient. */
  recipient: Required<{ [K in keyof RecipientDetails]: string | null }>
  created_at: string
  updated_at: string
}

/** The body of POST /contacts and PUT /contacts/{id}. */
export interface ContactInput {
  contact_type: ContactType
  first_name: string | null
  last_name: string | null
  company_name: string | null
  display_name: string | null
  primary_email: string | null
  emails: { email: string; label: string | null }[]
  phone: string | null
  billing_address: ContactAddress
  tax_id: string | null
  default_currency: string | null
  default_payment_terms: string | null
  default_tax_settings: { tax_rate: string | null } | null
  notes: string | null
}

export interface ImportRow {
  row: number
  status: 'valid' | 'invalid' | 'duplicate'
  display_name: string
  email: string | null
  errors: string[]
}

export interface ImportResult {
  rows: ImportRow[]
  ignored_columns: string[]
  summary: { total: number; valid: number; invalid: number; duplicate: number; created: number }
}
