import { CalendarClock, ClipboardCheck, MailCheck, Paperclip, Pencil, Send, Settings2, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { ConfirmDialog, Dialog } from '@/components/ui/dialog'
import { EmptyState, ErrorState, InlineAlert, SkeletonRows } from '@/components/ui/feedback'
import { Segmented, Tooltip } from '@/components/ui/menu'
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table'
import { useAccountTimeZone, useApproveRun, useAutomationSettings, useDismissRun, useReviewQueue } from '@/features/automation/api'
import { HealthBanner } from '@/features/automation/HealthBanner'
import { SendTimeField } from '@/features/automation/SendTimeField'
import { defaultSendTime, sendTimeError, zonedToIso } from '@/features/automation/time'
import type { ReviewItem } from '@/features/automation/types'
import { useCancelDelivery, useDeliveries, useSendDeliveryNow } from '@/features/email/api'
import { EditScheduledEmailDialog } from '@/features/email/EditScheduledEmailDialog'
import type { EmailDelivery, EmailSource } from '@/features/email/types'
import { formatRunTime } from '@/features/recurring/schedule'
import { errorMessage } from '@/lib/api'
import { formatMoney } from '@/lib/format'
import { timeAgo } from '@/lib/utils'

const ORIGIN: Record<EmailSource, string> = { manual: 'Scheduled by you', recurring: 'Recurring invoice', finalized: 'On finalizing' }

/** Everything about sending without being there: invoices waiting for approval, emails waiting for their time, and the automatic triggers. */
export function AutomatedSendingPage() {
  return (
    <div className="w-full space-y-4">
      <div>
        <h1 className="text-headline-lg">Automated sending</h1>
        <p className="mt-1 text-body-md text-text-muted">Invoices waiting for your approval, emails scheduled to go out, and what sends invoices automatically.</p>
      </div>
      <HealthBanner />
      <ReviewCard />
      <ScheduledCard />
      <TriggersCard />
    </div>
  )
}

function ReviewCard() {
  const review = useReviewQueue()
  const [reviewing, setReviewing] = useState<ReviewItem | null>(null)
  const rows = review.data ?? []

  return (
    <Card>
      <CardHeader title="Waiting for your review" meta="Made by recurring invoices that ask for approval before emailing" />
      {review.isPending ? (
        <SkeletonRows rows={2} className="p-4" />
      ) : review.isError ? (
        <ErrorState error={review.error} onRetry={() => void review.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="Nothing to review" hint="When a recurring invoice set to “review before emailing” makes an invoice, it waits here for you." />
      ) : (
        <Table>
          <THead>
            <TH>Invoice</TH>
            <TH className="max-md:hidden">Recurring invoice</TH>
            <TH>Client</TH>
            <TH className="text-right">Amount</TH>
            <TH className="max-lg:hidden">Made</TH>
            <TH className="w-28 text-right">
              <span className="sr-only">Actions</span>
            </TH>
          </THead>
          <TBody>
            {rows.map((item) => (
              <TR key={item.run_id}>
                <TD className="whitespace-nowrap">
                  <Link to={`/invoices/${item.invoice.id}`} className="font-mono text-[13px] font-medium hover:text-primary hover:underline">
                    {item.invoice.invoice_number}
                  </Link>
                </TD>
                <TD className="max-w-48 truncate max-md:hidden">
                  <Link to={`/automations/recurring/${item.rule.id}`} className="hover:text-primary hover:underline">
                    {item.rule.name}
                  </Link>
                </TD>
                <TD className="max-w-56 truncate">{item.invoice.recipient_email ?? <span className="text-danger">No email address</span>}</TD>
                <TD className="text-right whitespace-nowrap tabular-nums">{formatMoney(item.invoice.grand_total, item.invoice.currency, 2)}</TD>
                <TD className="whitespace-nowrap text-text-muted max-lg:hidden">{timeAgo(item.made_at)}</TD>
                <TD className="text-right">
                  <Button size="sm" variant="primary" aria-label={`Review ${item.invoice.invoice_number}`} onClick={() => setReviewing(item)}>
                    Review
                  </Button>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <ApproveDialog item={reviewing} onClose={() => setReviewing(null)} />
    </Card>
  )
}

/** Confirm what will be sent, then email it now, schedule it, or keep it as a draft without emailing. */
function ApproveDialog({ item, onClose }: { item: ReviewItem | null; onClose: () => void }) {
  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()} title={item ? `Review ${item.invoice.invoice_number}` : 'Review'} description={item ? `Made by “${item.rule.name}”.` : undefined}>
      {item && <Approve key={item.run_id} item={item} onClose={onClose} />}
    </Dialog>
  )
}

function Approve({ item, onClose }: { item: ReviewItem; onClose: () => void }) {
  const timeZone = useAccountTimeZone()
  const approve = useApproveRun()
  const dismiss = useDismissRun()
  const [when, setWhen] = useState<'now' | 'later'>('now')
  const [sendAt, setSendAt] = useState(() => defaultSendTime(timeZone))
  const [error, setError] = useState<string | null>(null)
  const timeProblem = when === 'later' ? sendTimeError(sendAt, timeZone) : null

  const submit = () => {
    if (timeProblem) return setError(timeProblem)
    approve.mutate(
      { runId: item.run_id, sendAt: when === 'later' ? zonedToIso(sendAt, timeZone) : null },
      {
        onSuccess: () => {
          toast.success(when === 'later' ? `${item.invoice.invoice_number} approved and scheduled` : `${item.invoice.invoice_number} approved and on its way`)
          onClose()
        },
        onError: (failure) => setError(errorMessage(failure)),
      },
    )
  }

  return (
    <div className="space-y-4">
      {!item.invoice.recipient_email && <InlineAlert tone="warning">This invoice has no recipient email address. Open it and add one before approving.</InlineAlert>}
      {error && <InlineAlert tone="danger">{error}</InlineAlert>}
      <dl className="divide-y divide-border rounded-md border border-border text-body-md">
        <Row label="To">{item.invoice.recipient_email ?? '—'}</Row>
        <Row label="Amount">{formatMoney(item.invoice.grand_total, item.invoice.currency, 2)}</Row>
        <Row label="Attachment">
          <span className="inline-flex items-center gap-1.5">
            <Paperclip className="size-4" aria-hidden />
            Invoice PDF
          </span>
        </Row>
        <Row label="Email">Your default email template</Row>
      </dl>
      <Segmented
        value={when}
        onChange={setWhen}
        options={[
          { value: 'now', label: 'Send now', icon: <Send aria-hidden /> },
          { value: 'later', label: 'Schedule', icon: <CalendarClock aria-hidden /> },
        ]}
      />
      {when === 'later' && <SendTimeField value={sendAt} onChange={setSendAt} timeZone={timeZone} error={timeProblem} />}
      <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
        <Button
          variant="ghost"
          loading={dismiss.isPending}
          onClick={() =>
            dismiss.mutate(item.run_id, {
              onSuccess: () => {
                toast.success(`${item.invoice.invoice_number} kept as a draft`)
                onClose()
              },
              onError: (failure) => setError(errorMessage(failure)),
            })
          }
        >
          Keep as draft, don’t email
        </Button>
        <div className="flex gap-2">
          <Button asChild>
            <Link to={`/invoices/${item.invoice.id}`} onClick={onClose}>
              Open invoice
            </Link>
          </Button>
          <Button variant="primary" loading={approve.isPending} disabled={!item.invoice.recipient_email} onClick={submit}>
            <MailCheck aria-hidden />
            {when === 'later' ? 'Approve and schedule' : 'Approve and send'}
          </Button>
        </div>
      </div>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 px-3 py-2">
      <dt className="text-text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

function ScheduledCard() {
  const timeZone = useAccountTimeZone()
  const scheduled = useDeliveries({ status: 'pending', from: '', to: '', recipient: '', invoice: '', page: 1 })
  const sendNow = useSendDeliveryNow()
  const cancel = useCancelDelivery()
  const [editing, setEditing] = useState<EmailDelivery | null>(null)
  const [confirm, setConfirm] = useState<{ action: 'send' | 'cancel'; delivery: EmailDelivery } | null>(null)
  const rows = scheduled.data?.data ?? []
  const total = scheduled.data?.meta.total ?? 0

  return (
    <Card>
      <CardHeader
        title="Scheduled emails"
        meta={`Times in ${timeZone.replaceAll('_', ' ')}`}
        actions={
          total > rows.length ? (
            <Link to="/emails" className="text-body-sm text-primary hover:underline">
              All {total} in Emails
            </Link>
          ) : undefined
        }
      />
      {scheduled.isPending ? (
        <SkeletonRows rows={2} className="p-4" />
      ) : scheduled.isError ? (
        <ErrorState error={scheduled.error} onRetry={() => void scheduled.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState icon={CalendarClock} title="No emails scheduled" hint="Choose “Schedule” when emailing an invoice to send it at a set time." />
      ) : (
        <Table>
          <THead>
            <TH>Goes out</TH>
            <TH>Invoice</TH>
            <TH className="max-md:hidden">To</TH>
            <TH className="max-lg:hidden">Started by</TH>
            <TH className="w-32 text-right">
              <span className="sr-only">Actions</span>
            </TH>
          </THead>
          <TBody>
            {rows.map((delivery) => (
              <TR key={delivery.id}>
                <TD className="whitespace-nowrap tabular-nums">{delivery.scheduled_at ? formatRunTime(delivery.scheduled_at, timeZone) : '—'}</TD>
                <TD className="whitespace-nowrap">
                  {delivery.invoice && !delivery.invoice.deleted ? (
                    <Link to={`/invoices/${delivery.invoice.id}`} className="font-mono text-[13px] font-medium hover:text-primary hover:underline">
                      {delivery.invoice.invoice_number}
                    </Link>
                  ) : (
                    <span className="text-text-muted">Deleted invoice</span>
                  )}
                </TD>
                <TD className="max-w-56 truncate max-md:hidden">{delivery.recipient_email}</TD>
                <TD className="whitespace-nowrap text-text-muted max-lg:hidden">{ORIGIN[delivery.source]}</TD>
                <TD className="text-right whitespace-nowrap">
                  <Tooltip content="Change">
                    <Button size="icon" variant="ghost" aria-label={`Change scheduled email to ${delivery.recipient_email}`} onClick={() => setEditing(delivery)}>
                      <Pencil />
                    </Button>
                  </Tooltip>
                  <Tooltip content="Send now">
                    <Button size="icon" variant="ghost" aria-label={`Send email to ${delivery.recipient_email} now`} onClick={() => setConfirm({ action: 'send', delivery })}>
                      <Send />
                    </Button>
                  </Tooltip>
                  <Tooltip content="Cancel">
                    <Button size="icon" variant="ghost" aria-label={`Cancel scheduled email to ${delivery.recipient_email}`} onClick={() => setConfirm({ action: 'cancel', delivery })}>
                      <XCircle />
                    </Button>
                  </Tooltip>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <EditScheduledEmailDialog delivery={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        tone={confirm?.action === 'send' ? 'primary' : 'danger'}
        title={confirm?.action === 'send' ? 'Send this email now?' : 'Cancel this scheduled email?'}
        description={
          confirm
            ? confirm.action === 'send'
              ? `It goes to ${confirm.delivery.recipient_email} now instead of at its scheduled time.`
              : `It will not be sent to ${confirm.delivery.recipient_email}. The invoice goes back to its previous status.`
            : undefined
        }
        confirmLabel={confirm?.action === 'send' ? 'Send now' : 'Cancel email'}
        loading={sendNow.isPending || cancel.isPending}
        onConfirm={() => {
          if (!confirm) return
          const mutation = confirm.action === 'send' ? sendNow : cancel
          mutation.mutate(confirm.delivery.id, {
            onSuccess: () => {
              toast.success(confirm.action === 'send' ? 'Sending now' : 'Scheduled email canceled')
              setConfirm(null)
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }}
      />
    </Card>
  )
}

function TriggersCard() {
  const settings = useAutomationSettings()
  const data = settings.data

  return (
    <Card>
      <CardHeader
        title="Automatic sending"
        actions={
          <Button size="sm" asChild>
            <Link to="/settings/automation">
              <Settings2 aria-hidden />
              Automation settings
            </Link>
          </Button>
        }
      />
      <ul className="divide-y divide-border text-body-md">
        <li className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <span>Email invoices when they are finalized</span>
          <span className="text-text-muted">{data ? (data.send_on_finalize ? (data.finalize_send_delay > 0 ? `On, ${data.finalize_send_delay} minutes after finalizing` : 'On, at once') : 'Off') : '…'}</span>
        </li>
        <li className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <span>Email invoices made by recurring invoices</span>
          <Link to="/automations/recurring" className="text-primary hover:underline">
            Set on each recurring invoice
          </Link>
        </li>
        <li className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <span>Emails you schedule</span>
          <span className="text-text-muted">Choose “Schedule” when emailing an invoice</span>
        </li>
      </ul>
    </Card>
  )
}
