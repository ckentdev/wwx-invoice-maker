import { Mail, Paperclip, Pencil, RotateCcw, Send, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog, Dialog } from '@/components/ui/dialog'
import { EmptyState, ErrorState, InlineAlert, SkeletonRows } from '@/components/ui/feedback'
import { Field, Input, SearchInput, Select } from '@/components/ui/form'
import { Tooltip } from '@/components/ui/menu'
import { Pagination, Table, TBody, TD, TH, THead, TR } from '@/components/ui/table'
import { HealthBanner } from '@/features/automation/HealthBanner'
import { useCancelDelivery, useDeliveries, useRetryDelivery, useSendDeliveryNow, type DeliveryListParams } from '@/features/email/api'
import { EditScheduledEmailDialog } from '@/features/email/EditScheduledEmailDialog'
import { DELIVERY_LABEL, DeliveryStatusBadge, waitingForWorker, WORKER_HINT } from '@/features/email/DeliveryStatus'
import type { EmailDelivery, EmailDeliveryStatus } from '@/features/email/types'
import { errorMessage } from '@/lib/api'

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null)
const STATUSES: EmailDeliveryStatus[] = ['pending', 'queued', 'sending', 'sent', 'failed', 'canceled']

/** Every invoice email the account has sent or tried to send, with what happened to each. */
export function EmailsPage() {
  const [filters, setFilters] = useState<Omit<DeliveryListParams, 'page'>>({ status: '', from: '', to: '', recipient: '', invoice: '' })
  const [typed, setTyped] = useState({ recipient: '', invoice: '' })
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<EmailDelivery | null>(null)
  const deliveries = useDeliveries({ ...filters, page })
  const retry = useRetryDelivery()
  const cancel = useCancelDelivery()
  const sendNow = useSendDeliveryNow()
  const [editing, setEditing] = useState<EmailDelivery | null>(null)
  const [sendingEarly, setSendingEarly] = useState<EmailDelivery | null>(null)
  const rows = deliveries.data?.data ?? []
  const meta = deliveries.data?.meta
  const filtered = Object.values(filters).some(Boolean)

  // Search as the user types, without a request per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((current) => (current.recipient === typed.recipient.trim() && current.invoice === typed.invoice.trim() ? current : { ...current, recipient: typed.recipient.trim(), invoice: typed.invoice.trim() }))
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [typed])

  const set = (key: 'status' | 'from' | 'to', value: string) => {
    setFilters((current) => ({ ...current, [key]: value }))
    setPage(1)
  }
  const act = (mutation: typeof retry, delivery: EmailDelivery, done: string) =>
    mutation.mutate(delivery.id, { onSuccess: (updated) => (toast.success(done), open?.id === updated.id && setOpen(updated)), onError: (error) => toast.error(errorMessage(error)) })

  return (
    <div className="w-full space-y-4">
      <div>
        <h1 className="text-headline-lg">Emails</h1>
        <p className="mt-1 text-body-md text-text-muted">Every invoice email and what happened to it. “Sent” means the mail server accepted it.</p>
      </div>
      <HealthBanner />

      <Card>
        <div className="flex flex-wrap items-end gap-2 border-b border-border p-3">
          <Field label="Status" className="w-40">
            <Select value={filters.status} onChange={(event) => set('status', event.target.value)}>
              <option value="">All statuses</option>
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {DELIVERY_LABEL[status]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="From" className="w-40">
            <Input type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => set('from', event.target.value)} />
          </Field>
          <Field label="To" className="w-40">
            <Input type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => set('to', event.target.value)} />
          </Field>
          <SearchInput value={typed.recipient} onChange={(recipient) => setTyped((current) => ({ ...current, recipient }))} placeholder="Recipient" className="w-full max-w-56" />
          <SearchInput value={typed.invoice} onChange={(invoice) => setTyped((current) => ({ ...current, invoice }))} placeholder="Invoice number" className="w-full max-w-48" />
        </div>

        {deliveries.isPending ? (
          <SkeletonRows rows={5} className="p-4" />
        ) : deliveries.isError ? (
          <ErrorState error={deliveries.error} onRetry={() => void deliveries.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={Mail} title={filtered ? 'No matching emails' : 'No emails yet'} hint={filtered ? 'Try other filters.' : 'Use “Email” on an invoice to send it to your client.'} />
        ) : (
          <>
            <Table>
              <THead>
                <TH>Invoice</TH>
                <TH>Recipient</TH>
                <TH className="max-lg:hidden">Subject</TH>
                <TH className="max-md:hidden">Scheduled</TH>
                <TH className="max-md:hidden">Sent</TH>
                <TH>Status</TH>
                <TH className="w-28 text-right">
                  <span className="sr-only">Actions</span>
                </TH>
              </THead>
              <TBody>
                {rows.map((delivery) => (
                  <TR key={delivery.id} className="cursor-pointer" onClick={() => setOpen(delivery)}>
                    <TD className="whitespace-nowrap">
                      {delivery.invoice && !delivery.invoice.deleted ? (
                        <Link to={`/invoices/${delivery.invoice.id}`} onClick={(event) => event.stopPropagation()} className="font-mono text-[13px] font-medium hover:text-primary hover:underline">
                          {delivery.invoice.invoice_number}
                        </Link>
                      ) : (
                        <span className="font-mono text-[13px] text-text-muted">{delivery.invoice?.invoice_number ?? 'Deleted invoice'}</span>
                      )}
                    </TD>
                    <TD className="max-w-56 truncate">{delivery.recipient_email}</TD>
                    <TD className="max-w-72 truncate max-lg:hidden">
                      {delivery.attach_pdf && <Paperclip className="mr-1 inline size-3.5 text-text-muted" aria-label="PDF attached" />}
                      {delivery.subject}
                    </TD>
                    <TD className="whitespace-nowrap text-text-muted max-md:hidden">{when(delivery.scheduled_at) ?? '—'}</TD>
                    <TD className="whitespace-nowrap max-md:hidden">{when(delivery.sent_at) ?? <span className="text-text-muted">—</span>}</TD>
                    <TD>
                      <Tooltip content={delivery.status === 'failed' ? (delivery.last_error ?? 'Failed') : waitingForWorker(delivery) ? WORKER_HINT : DELIVERY_LABEL[delivery.status]}>
                        <span>
                          <DeliveryStatusBadge status={delivery.status} />
                        </span>
                      </Tooltip>
                    </TD>
                    <TD className="text-right whitespace-nowrap" onClick={(event) => event.stopPropagation()}>
                      {delivery.can_edit && (
                        <>
                          <Tooltip content="Change">
                            <Button size="icon" variant="ghost" aria-label={`Change scheduled email to ${delivery.recipient_email}`} onClick={() => setEditing(delivery)}>
                              <Pencil />
                            </Button>
                          </Tooltip>
                          <Tooltip content="Send now">
                            <Button size="icon" variant="ghost" aria-label={`Send email to ${delivery.recipient_email} now`} onClick={() => setSendingEarly(delivery)}>
                              <Send />
                            </Button>
                          </Tooltip>
                        </>
                      )}
                      {delivery.can_retry && (
                        <Button size="sm" aria-label={`Retry email to ${delivery.recipient_email}`} loading={retry.isPending && retry.variables === delivery.id} onClick={() => act(retry, delivery, 'Trying again')}>
                          <RotateCcw aria-hidden />
                          Retry
                        </Button>
                      )}
                      {delivery.can_cancel && (
                        <Button size="sm" variant="ghost" aria-label={`Cancel email to ${delivery.recipient_email}`} loading={cancel.isPending && cancel.variables === delivery.id} onClick={() => act(cancel, delivery, 'Email canceled')}>
                          <XCircle aria-hidden />
                          Cancel
                        </Button>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            {meta && <Pagination page={meta.current_page} lastPage={meta.last_page} from={meta.from} to={meta.to} total={meta.total} onPage={setPage} />}
          </>
        )}
      </Card>

      <EditScheduledEmailDialog delivery={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={sendingEarly !== null}
        onOpenChange={(next) => !next && setSendingEarly(null)}
        tone="primary"
        title="Send this email now?"
        description={sendingEarly ? `“${sendingEarly.subject}” goes to ${sendingEarly.recipient_email} now instead of ${when(sendingEarly.scheduled_at)}.` : undefined}
        confirmLabel="Send now"
        loading={sendNow.isPending}
        onConfirm={() =>
          sendingEarly &&
          sendNow.mutate(sendingEarly.id, {
            onSuccess: () => {
              toast.success('Sending now')
              setSendingEarly(null)
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      />

      {open && (
        <Dialog open onOpenChange={(next) => !next && setOpen(null)} size="lg" title={open.subject} description={`To ${open.recipient_email}`}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <DeliveryStatusBadge status={open.status} />
              <span className="text-body-sm text-text-muted">
                {open.attempt_count} {open.attempt_count === 1 ? 'attempt' : 'attempts'}
                {open.sent_at ? ` · sent ${when(open.sent_at)}` : open.failed_at ? ` · failed ${when(open.failed_at)}` : ` · queued ${when(open.queued_at ?? open.created_at)}`}
              </span>
            </div>
            {open.status === 'failed' && open.last_error && <InlineAlert tone="danger">{open.last_error}</InlineAlert>}
            {waitingForWorker(open) && <InlineAlert tone="info">{WORKER_HINT}</InlineAlert>}
            <dl className="grid grid-cols-[80px_minmax(0,1fr)] gap-x-3 gap-y-1 text-body-sm">
              {open.cc.length > 0 && (
                <>
                  <dt className="text-text-muted">CC</dt>
                  <dd>{open.cc.join(', ')}</dd>
                </>
              )}
              {open.bcc.length > 0 && (
                <>
                  <dt className="text-text-muted">BCC</dt>
                  <dd>{open.bcc.join(', ')}</dd>
                </>
              )}
              <dt className="text-text-muted">Attachment</dt>
              <dd>{open.attach_pdf ? 'Invoice PDF' : 'None'}</dd>
            </dl>
            <div tabIndex={0} role="region" aria-label="Message" className="scrollbar-thin max-h-72 overflow-auto rounded-md border border-border bg-canvas p-3 text-body-md whitespace-pre-wrap focus-visible:outline-2 focus-visible:outline-primary">
              {open.rendered_body}
            </div>
            <div className="flex justify-end gap-2">
              {open.can_cancel && (
                <Button loading={cancel.isPending} onClick={() => act(cancel, open, 'Email canceled')}>
                  Cancel email
                </Button>
              )}
              {open.can_retry && (
                <Button variant="primary" loading={retry.isPending} onClick={() => act(retry, open, 'Trying again')}>
                  Retry
                </Button>
              )}
            </div>
          </div>
        </Dialog>
      )}
    </div>
  )
}
