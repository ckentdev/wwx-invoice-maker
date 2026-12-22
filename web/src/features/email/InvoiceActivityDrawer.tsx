import { AlertTriangle, CheckCircle2, Copy, FilePen, FilePlus2, FileText, Mail, MailX, RotateCcw, Tag, XCircle, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Drawer } from '@/components/ui/dialog'
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/feedback'
import { errorMessage } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useCancelDelivery, useInvoiceActivity, useInvoiceEmails, useRetryDelivery } from './api'
import { DeliveryStatusBadge, waitingForWorker, WORKER_HINT } from './DeliveryStatus'

const ICONS: Record<string, { icon: LucideIcon; tone?: string }> = {
  created: { icon: FilePlus2 },
  edited: { icon: FilePen },
  duplicated: { icon: Copy },
  status_changed: { icon: Tag },
  pdf_generated: { icon: FileText },
  email_queued: { icon: Mail },
  email_sent: { icon: CheckCircle2, tone: 'text-success' },
  email_delivered: { icon: CheckCircle2, tone: 'text-success' },
  email_failed: { icon: AlertTriangle, tone: 'text-danger' },
  email_retried: { icon: RotateCcw },
  email_canceled: { icon: MailX },
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** The invoice's emails (with retry and cancel) and its activity timeline, newest first. */
export function InvoiceActivityDrawer({ invoiceId, open, onOpenChange }: { invoiceId: number; open: boolean; onOpenChange: (open: boolean) => void }) {
  const activity = useInvoiceActivity(invoiceId, open)
  const emails = useInvoiceEmails(invoiceId)
  const retry = useRetryDelivery()
  const cancel = useCancelDelivery()
  const act = (mutation: typeof retry, id: number, done: string) => mutation.mutate(id, { onSuccess: () => toast.success(done), onError: (error) => toast.error(errorMessage(error)) })

  return (
    <Drawer open={open} onOpenChange={onOpenChange} title="Invoice activity" header={<span className="font-semibold">Activity</span>} width="max-w-md">
      <div className="space-y-6 p-4">
        {emails.data && emails.data.length > 0 && (
          <section aria-labelledby="emails-heading" className="space-y-2">
            <h2 id="emails-heading" className="text-label-md">
              Emails
            </h2>
            <ul className="divide-y divide-border rounded-md border border-border">
              {emails.data.map((email) => (
                <li key={email.id} className="space-y-1 px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <DeliveryStatusBadge status={email.status} />
                    <span className="min-w-0 flex-1 truncate text-body-md">{email.recipient_email}</span>
                    {email.can_retry && (
                      <Button size="xs" loading={retry.isPending} onClick={() => act(retry, email.id, 'Trying again')}>
                        Retry
                      </Button>
                    )}
                    {email.can_cancel && (
                      <Button size="xs" variant="ghost" loading={cancel.isPending} onClick={() => act(cancel, email.id, 'Email canceled')}>
                        Cancel
                      </Button>
                    )}
                  </div>
                  <p className="truncate text-body-sm text-text-muted">{email.subject}</p>
                  <p className="text-body-sm text-text-muted">
                    {email.sent_at ? `Sent ${when(email.sent_at)}` : email.failed_at ? `Failed ${when(email.failed_at)}` : `Queued ${when(email.created_at)}`}
                    {email.attempt_count > 1 ? ` · ${email.attempt_count} attempts` : ''}
                  </p>
                  {email.status === 'failed' && email.last_error && <p className="text-body-sm text-danger">{email.last_error}</p>}
                  {waitingForWorker(email) && <p className="text-body-sm text-text-muted">{WORKER_HINT}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="timeline-heading" className="space-y-2">
          <h2 id="timeline-heading" className="text-label-md">
            Timeline
          </h2>
          {activity.isPending ? (
            <SkeletonRows rows={4} />
          ) : activity.isError ? (
            <ErrorState error={activity.error} onRetry={() => void activity.refetch()} />
          ) : activity.data.length === 0 ? (
            <EmptyState icon={XCircle} title="No activity yet" />
          ) : (
            <ol className="relative space-y-4 border-l border-border pl-5">
              {activity.data.map((entry) => {
                const { icon: Icon, tone } = ICONS[entry.event_type] ?? { icon: FileText }
                const error = typeof entry.metadata.error === 'string' ? entry.metadata.error : null
                const saves = typeof entry.metadata.saves === 'number' ? entry.metadata.saves : null
                return (
                  <li key={entry.id} className="relative">
                    <span className="absolute top-0.5 -left-[29px] flex size-[18px] items-center justify-center rounded-full border border-border bg-surface">
                      <Icon className={cn('size-3', tone ?? 'text-text-muted')} aria-hidden />
                    </span>
                    <p className="text-body-md">
                      {entry.description}
                      {saves ? <span className="text-text-muted"> · {saves} saves</span> : null}
                    </p>
                    {error && <p className="text-body-sm text-danger">{error}</p>}
                    <time className="text-body-sm text-text-muted" dateTime={entry.created_at}>
                      {when(entry.created_at)}
                    </time>
                  </li>
                )
              })}
            </ol>
          )}
        </section>
      </div>
    </Drawer>
  )
}
