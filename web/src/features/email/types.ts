import type { InvoiceStatus } from '@/features/invoices/types'

export type EmailProvider = 'system' | 'smtp'
export type SmtpEncryption = 'tls' | 'ssl' | 'none'
export type EmailDeliveryStatus = 'pending' | 'queued' | 'sending' | 'sent' | 'delivered' | 'failed' | 'canceled'
/** What started the email: the user, a recurring invoice, or finalizing the invoice. */
export type EmailSource = 'manual' | 'recurring' | 'finalized'

export interface EmailSettings {
  provider: EmailProvider
  from_name: string | null
  from_email: string | null
  reply_to: string | null
  smtp_host: string | null
  smtp_port: number | null
  smtp_encryption: SmtpEncryption | null
  smtp_username: string | null
  /** The password itself is never sent to the browser. */
  smtp_password_set: boolean
  ready: boolean
  system_from_address: string
  last_tested_at: string | null
  last_test_succeeded: boolean | null
  last_test_error: string | null
}

export interface EmailSettingsInput {
  provider: EmailProvider
  from_name: string | null
  from_email: string | null
  reply_to: string | null
  smtp_host: string | null
  smtp_port: number | null
  smtp_encryption: SmtpEncryption | null
  smtp_username: string | null
  /** Leave null to keep the saved password. */
  smtp_password: string | null
  clear_password?: boolean
}

export interface EmailTemplate {
  id: number
  name: string
  subject: string
  body: string
  is_default: boolean
  is_standard: boolean
  updated_at: string
}

export interface Placeholder {
  key: string
  label: string
}

export interface EmailDelivery {
  id: number
  invoice_id: number
  invoice?: { id: number; invoice_number: string; name: string | null; deleted: boolean } | null
  recipient_email: string
  cc: string[]
  bcc: string[]
  subject: string
  rendered_body: string
  /** A scheduled email keeps its placeholders until it is sent; these are its subject and message as written. */
  subject_template: string | null
  body_template: string | null
  source: EmailSource
  attach_pdf: boolean
  status: EmailDeliveryStatus
  scheduled_at: string | null
  queued_at: string | null
  sent_at: string | null
  delivered_at: string | null
  failed_at: string | null
  canceled_at: string | null
  attempt_count: number
  last_error: string | null
  can_retry: boolean
  can_cancel: boolean
  /** Only a scheduled email that has not been released can be changed. */
  can_edit: boolean
  created_at: string
}

export interface ComposeDefaults {
  to: string | null
  to_options: { email: string; label: string }[]
  template: EmailTemplate
  templates: EmailTemplate[]
  values: Record<string, string>
  ready: boolean
  provider: EmailProvider
  invoice_status: InvoiceStatus
}

export interface SendEmailInput {
  to: string
  cc: string[]
  bcc: string[]
  subject: string
  body: string
  attach_pdf: boolean
  template_id: number | null
  idempotency_key: string
}

/** A scheduled email: the same as sending, plus when (an ISO time with its offset). */
export interface ScheduleEmailInput extends SendEmailInput {
  send_at: string
}

export interface UpdateScheduledEmailInput {
  to: string
  cc: string[]
  bcc: string[]
  subject: string
  body: string
  attach_pdf: boolean
  send_at: string
}

export interface ActivityEntry {
  id: number
  event_type: string
  description: string
  metadata: Record<string, unknown>
  created_at: string
}
