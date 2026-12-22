import type { EmailDeliveryStatus } from '@/features/email/types'

export interface AutomationSettings {
  timezone: string
  send_on_finalize: boolean
  /** Minutes between finalizing and the email going out; 0 sends at once. */
  finalize_send_delay: number
  /** Missed recurring dates older than this many days are skipped instead of made. */
  catch_up_days: number
  notify_review: boolean
  notify_failures: boolean
  notify_by_email: boolean
  /** False until the settings are first saved. */
  saved: boolean
}

export type AutomationSettingsInput = Omit<AutomationSettings, 'saved'>

export interface ReviewItem {
  run_id: number
  made_at: string | null
  rule: { id: number; name: string }
  invoice: {
    id: number
    invoice_number: string
    invoice_date: string | null
    due_date: string | null
    currency: string
    grand_total: string
    recipient_name: string | null
    recipient_email: string | null
  }
}

export type AutomationOutcome = 'success' | 'failure' | 'waiting' | 'info'

export type AutomationEventType =
  | 'invoice_generated'
  | 'generation_failed'
  | 'generation_skipped'
  | 'review_requested'
  | 'review_approved'
  | 'review_dismissed'
  | 'email_scheduled'
  | 'email_queued'
  | 'email_sent'
  | 'email_failed'
  | 'email_canceled'
  | 'email_not_sent'

export interface AutomationEvent {
  id: number
  type: AutomationEventType
  outcome: AutomationOutcome
  message: string
  rule: { id: number; name: string; deleted: boolean } | null
  invoice: { id: number; invoice_number: string; deleted: boolean } | null
  email: { id: number; status: EmailDeliveryStatus; recipient_email: string } | null
  created_at: string
}

export interface AutomationStatus {
  scheduler_last_run: string | null
  scheduler_running: boolean
  oldest_job_waiting_seconds: number | null
  /** Null when the queue is empty, so nothing shows whether a worker is running. */
  worker_running: boolean | null
  failed_jobs: number
}

export interface AppNotification {
  id: string
  kind: 'review' | 'failure'
  title: string
  message: string
  /** The app path where it can be dealt with. */
  url: string
  read_at: string | null
  created_at: string
}
