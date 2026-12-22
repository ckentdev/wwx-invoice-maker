import type { EmailDeliveryStatus } from '@/features/email/types'
import type { RecipientDetails } from '@/features/invoices/types'

export type RecurrenceType = 'daily' | 'weekly' | 'every_two_weeks' | 'monthly' | 'every_two_months' | 'quarterly' | 'every_six_months' | 'yearly' | 'custom'
export type RecurrenceUnit = 'day' | 'week' | 'month' | 'year'
export type RuleStatus = 'active' | 'paused' | 'completed' | 'canceled'
export type RunStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped'

export interface RecurringItem {
  item_code: string | null
  description: string
  quantity: string
  unit: string | null
  unit_price: string
  discount_type: 'percent' | 'fixed' | null
  discount_value: string | null
  tax_rate: string | null
}

export interface RecurringRun {
  id: number
  scheduled_for: string
  kind: 'scheduled' | 'manual'
  status: RunStatus
  invoice: { id: number; invoice_number: string; deleted: boolean } | null
  email: { id: number; status: EmailDeliveryStatus; recipient_email: string } | null
  attempt_count: number
  started_at: string | null
  completed_at: string | null
  error_message: string | null
  note: string | null
  can_retry: boolean
  /** Set when the rule asks for review before emailing: waiting, approved (emailed) or dismissed (kept as a draft). */
  approval_status: 'awaiting' | 'approved' | 'dismissed' | null
  approved_at: string | null
}

export interface RecurringRule {
  id: number
  name: string
  status: RuleStatus
  contact: { id: number; display_name: string; deleted: boolean } | null
  template_id: number | null
  source_invoice_id: number | null
  recurrence_type: RecurrenceType
  recurrence_interval: number
  unit: RecurrenceUnit | null
  time: string
  day_of_month: number | null
  timezone: string
  start_at: string
  end_at: string | null
  end_after_count: number | null
  summary: string
  next_run_at: string | null
  last_run_at: string | null
  generated_count: number
  auto_send: boolean
  requires_approval: boolean
  invoice: {
    recipient_details: RecipientDetails
    currency: string | null
    payment_terms: string | null
    notes: string | null
    due_days: number | null
    items: RecurringItem[]
    total: string | null
  }
  latest_run?: RecurringRun | null
  upcoming?: string[]
  created_at: string
  updated_at: string
}

/** The schedule part of a create or update request. */
export interface ScheduleInput {
  recurrence_type: RecurrenceType
  recurrence_interval: number | null
  unit: RecurrenceUnit | null
  time: string
  day_of_month: number | null
  timezone: string
  start_at: string
  end_at: string | null
  end_after_count: number | null
}

export interface RuleInput extends ScheduleInput {
  source_invoice_id?: number
  name: string
  auto_send: boolean
  requires_approval: boolean
  contact_id?: number | null
  refresh_recipient?: boolean
  invoice?: {
    currency?: string
    payment_terms?: string | null
    due_days?: number | null
    notes?: string | null
    recipient_details?: RecipientDetails
    items?: RecurringItem[]
  }
}
