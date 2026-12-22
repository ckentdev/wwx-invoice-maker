// Invoice statuses and the changes a user may make by hand. Mirrors InvoiceStatus::canBecome in the API: an
// invoice becomes Sent by being emailed (or by marking a final invoice sent), and a canceled one can only be
// reopened as a draft. Scheduled is reached only by scheduling an email and left by sending or canceling it.
// Email delivery has its own statuses; only sending, scheduling and canceling an email move these.
import type { Tone } from '@/lib/types'
import type { InvoiceStatus } from './types'

export const STATUS_LABEL: Record<InvoiceStatus, string> = { draft: 'Draft', finalized: 'Finalized', scheduled: 'Scheduled', sent: 'Sent', canceled: 'Canceled' }

export const STATUS_TONE: Record<InvoiceStatus, Tone> = { draft: 'neutral', finalized: 'success', scheduled: 'warning', sent: 'info', canceled: 'danger' }

const NEXT: Record<InvoiceStatus, InvoiceStatus[]> = {
  draft: ['finalized', 'canceled'],
  finalized: ['draft', 'sent', 'canceled'],
  scheduled: ['canceled'],
  sent: ['canceled'],
  canceled: ['draft'],
}

/** The statuses to offer for an invoice whose saved status is `saved` (null for a new invoice). */
export function statusOptions(saved: InvoiceStatus | null): InvoiceStatus[] {
  if (saved === null) return ['draft', 'finalized']
  return [saved, ...NEXT[saved]]
}
