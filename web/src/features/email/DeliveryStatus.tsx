import { Badge } from '@/components/ui/badge'
import type { Tone } from '@/lib/types'
import type { EmailDelivery, EmailDeliveryStatus } from './types'

export const DELIVERY_LABEL: Record<EmailDeliveryStatus, string> = {
  pending: 'Scheduled',
  queued: 'Queued',
  sending: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered',
  failed: 'Failed',
  canceled: 'Canceled',
}

const TONE: Record<EmailDeliveryStatus, Tone> = { pending: 'neutral', queued: 'neutral', sending: 'info', sent: 'success', delivered: 'success', failed: 'danger', canceled: 'neutral' }

/** An email's own status. "Sent" means the mail server accepted it, not that it reached the inbox. */
export function DeliveryStatusBadge({ status }: { status: EmailDeliveryStatus }) {
  return (
    <Badge tone={TONE[status]} dot={status === 'queued' || status === 'sending'}>
      {DELIVERY_LABEL[status]}
    </Badge>
  )
}

/** Whether a queued email has waited long enough that the queue worker is probably not running. */
export function waitingForWorker(delivery: Pick<EmailDelivery, 'status' | 'queued_at' | 'attempt_count'>, now = Date.now()): boolean {
  return delivery.status === 'queued' && delivery.attempt_count === 0 && delivery.queued_at !== null && now - new Date(delivery.queued_at).getTime() > 60_000
}

export const WORKER_HINT = 'Still waiting to be sent. Emails go out from the background queue; make sure the queue worker is running (php artisan queue:work).'
