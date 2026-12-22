import { CalendarClock, CheckCircle2, Clock, Mail, Paperclip, Send } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { InlineAlert, PageLoader, Spinner } from '@/components/ui/feedback'
import { Checkbox, Field, Input, Select, TagInput, Textarea } from '@/components/ui/form'
import { Segmented } from '@/components/ui/menu'
import { useAccountTimeZone } from '@/features/automation/api'
import { SendTimeField } from '@/features/automation/SendTimeField'
import { defaultSendTime, sendTimeError, zonedToIso } from '@/features/automation/time'
import { formatRunTime } from '@/features/recurring/schedule'
import { ApiError, errorMessage } from '@/lib/api'
import { emailKeys, useComposeDefaults, useDelivery, useRetryDelivery, useScheduleInvoiceEmail, useSendInvoiceEmail } from './api'
import { DeliveryStatusBadge, waitingForWorker, WORKER_HINT } from './DeliveryStatus'
import { renderPlaceholders, renderSubject, unknownPlaceholders } from './placeholders'
import type { ComposeDefaults } from './types'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Email an invoice now or at a chosen time. Open it with the id of a saved invoice (null closes it). Three steps:
 * write the email, check the summary (recipient, subject, amount, attachment, when), then follow it while it is
 * sent in the background, or see when it is scheduled to go out.
 */
export function SendInvoiceDialog({ invoiceId, invoiceNumber, onClose }: { invoiceId: number | null; invoiceNumber: string; onClose: () => void }) {
  const compose = useComposeDefaults(invoiceId)

  return (
    <Dialog open={invoiceId !== null} onOpenChange={(open) => !open && onClose()} size="lg" title={`Email ${invoiceNumber}`} description="The email is sent from the background queue, and its progress shows here and in Emails.">
      {compose.isPending ? (
        <PageLoader />
      ) : compose.isError ? (
        <InlineAlert tone="danger">{errorMessage(compose.error)}</InlineAlert>
      ) : (
        invoiceId !== null && <Composer key={invoiceId} invoiceId={invoiceId} invoiceNumber={invoiceNumber} defaults={compose.data} onClose={onClose} />
      )}
    </Dialog>
  )
}

function Composer({ invoiceId, invoiceNumber, defaults, onClose }: { invoiceId: number; invoiceNumber: string; defaults: ComposeDefaults; onClose: () => void }) {
  const id = useId()
  const send = useSendInvoiceEmail()
  const schedule = useScheduleInvoiceEmail()
  const timeZone = useAccountTimeZone()
  const [when, setWhen] = useState<'now' | 'later'>('now')
  const [sendAt, setSendAt] = useState(() => defaultSendTime(timeZone))
  const [scheduledAt, setScheduledAt] = useState<string | null>(null)
  // One key per composed email: resending the same request can never queue it twice.
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  const [step, setStep] = useState<'edit' | 'review' | 'progress' | 'scheduled'>('edit')
  const [to, setTo] = useState(defaults.to ?? '')
  const [cc, setCc] = useState<string[]>([])
  const [bcc, setBcc] = useState<string[]>([])
  const [copies, setCopies] = useState(false)
  const [templateId, setTemplateId] = useState<number | null>(defaults.template.id)
  const [subject, setSubject] = useState(defaults.template.subject)
  const [body, setBody] = useState(defaults.template.body)
  const [attachPdf, setAttachPdf] = useState(true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [deliveryId, setDeliveryId] = useState<number | null>(null)

  const known = Object.keys(defaults.values)
  const pdfName = `${invoiceNumber.replace(/[^A-Za-z0-9._-]+/g, '-')}.pdf`
  const blocked = !defaults.ready ? 'settings' : defaults.invoice_status === 'canceled' ? 'canceled' : null

  const check = (): boolean => {
    const next: Record<string, string> = {}
    if (!EMAIL.test(to.trim())) next.to = 'Enter the recipient’s email address.'
    const badCopy = [...cc, ...bcc].find((address) => !EMAIL.test(address))
    if (badCopy) next.copies = `“${badCopy}” is not an email address.`
    if (!subject.trim()) next.subject = 'Add a subject.'
    if (!body.trim()) next.body = 'Write a message.'
    const timeProblem = when === 'later' ? sendTimeError(sendAt, timeZone) : null
    if (timeProblem) next.send_at = timeProblem
    for (const [field, text] of [['subject', subject], ['body', body]] as const) {
      const unknown = unknownPlaceholders(text, known)
      if (unknown.length && !next[field]) next[field] = `Unknown placeholder: ${unknown.map((name) => `{{${name}}}`).join(', ')}.`
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const submit = () => {
    setFormError(null)
    const input = { to: to.trim(), cc, bcc, subject, body, attach_pdf: attachPdf, template_id: templateId, idempotency_key: idempotencyKey }
    const onError = (error: Error) => {
      setStep('edit')
      setFormError(error instanceof ApiError && error.isValidation ? Object.values(error.errors).flat()[0] ?? error.message : errorMessage(error))
    }
    if (when === 'later') {
      schedule.mutate(
        { invoiceId, input: { ...input, send_at: zonedToIso(sendAt, timeZone) ?? '' } },
        {
          onSuccess: (delivery) => {
            setScheduledAt(delivery.scheduled_at)
            setStep('scheduled')
          },
          onError,
        },
      )
      return
    }
    send.mutate(
      { invoiceId, input },
      {
        onSuccess: (delivery) => {
          setDeliveryId(delivery.id)
          setStep('progress')
        },
        onError,
      },
    )
  }

  if (step === 'progress' && deliveryId !== null) return <Progress deliveryId={deliveryId} onClose={onClose} />
  if (step === 'scheduled' && scheduledAt !== null) {
    return (
      <div className="space-y-4">
        <div role="status" className="flex items-start gap-2 text-body-md">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          <p>
            Scheduled for <strong className="font-medium">{formatRunTime(scheduledAt, timeZone)}</strong> to {to.trim()}. The invoice is marked Scheduled until then. You can change, send early or cancel it in{' '}
            <Link to="/automations/sending" className="font-medium underline underline-offset-2" onClick={onClose}>
              Automated sending
            </Link>
            .
          </p>
        </div>
        <div className="flex justify-end border-t border-border pt-4">
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    )
  }

  const renderedSubject = renderSubject(subject, defaults.values)
  const renderedBody = renderPlaceholders(body, defaults.values)

  if (step === 'review') {
    return (
      <div className="space-y-4">
        <p className="text-body-md">{when === 'later' ? 'Check the details, then schedule.' : 'Check the details, then send.'}</p>
        <dl className="divide-y divide-border rounded-md border border-border text-body-md">
          <SummaryRow label="To">{to.trim()}</SummaryRow>
          {cc.length > 0 && <SummaryRow label="CC">{cc.join(', ')}</SummaryRow>}
          {bcc.length > 0 && <SummaryRow label="BCC">{bcc.join(', ')}</SummaryRow>}
          <SummaryRow label="Subject">{renderedSubject}</SummaryRow>
          <SummaryRow label="Amount">{defaults.values.invoice_total}</SummaryRow>
          <SummaryRow label="When">
            {when === 'later' ? (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="size-4" aria-hidden />
                {formatRunTime(zonedToIso(sendAt, timeZone) ?? '', timeZone)}
              </span>
            ) : (
              'Now'
            )}
          </SummaryRow>
          <SummaryRow label="Attachment">
            {attachPdf ? (
              <span className="inline-flex items-center gap-1.5">
                <Paperclip className="size-4" aria-hidden />
                {pdfName}
              </span>
            ) : (
              'No attachment'
            )}
          </SummaryRow>
        </dl>
        <div>
          <p className="mb-1 text-xs font-medium text-text-muted">Message</p>
          <div tabIndex={0} role="region" aria-label="Message preview" className="scrollbar-thin max-h-56 overflow-auto rounded-md border border-border bg-canvas p-3 text-body-md whitespace-pre-wrap focus-visible:outline-2 focus-visible:outline-primary">
            {renderedBody}
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button onClick={() => setStep('edit')}>Back</Button>
          {when === 'later' ? (
            <Button variant="primary" loading={schedule.isPending} onClick={submit}>
              <CalendarClock aria-hidden />
              Schedule email
            </Button>
          ) : (
            <Button variant="primary" loading={send.isPending} onClick={submit}>
              <Send aria-hidden />
              Send now
            </Button>
          )}
        </div>
      </div>
    )
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        if (check()) setStep('review')
      }}
    >
      {blocked === 'settings' && (
        <InlineAlert tone="warning">
          Email sending is not set up yet.{' '}
          <Link to="/settings/email" className="font-medium underline underline-offset-2" onClick={onClose}>
            Set it up in Settings › Email
          </Link>
          .
        </InlineAlert>
      )}
      {blocked === 'canceled' && <InlineAlert tone="warning">This invoice is canceled. Reopen it as a draft before emailing it.</InlineAlert>}
      {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}

      <Field label="To" error={errors.to} required>
        <Input type="email" autoComplete="off" list={`${id}-to`} value={to} onChange={(event) => setTo(event.target.value)} />
      </Field>
      <datalist id={`${id}-to`}>
        {defaults.to_options.map((option) => (
          <option key={option.email} value={option.email} label={option.label} />
        ))}
      </datalist>
      {defaults.to_options.length > 1 && (
        <div className="-mt-2 flex flex-wrap gap-1.5" aria-label="Saved addresses">
          {defaults.to_options.map((option) => (
            <Button key={option.email} size="xs" variant={option.email === to ? 'primary' : 'secondary'} aria-pressed={option.email === to} onClick={() => setTo(option.email)}>
              {option.email}
              <span className="opacity-70">· {option.label}</span>
            </Button>
          ))}
        </div>
      )}
      {copies ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="CC" optional error={errors.copies}>
            <TagInput value={cc} onChange={setCc} placeholder="Add an address, then Enter" />
          </Field>
          <Field label="BCC" optional>
            <TagInput value={bcc} onChange={setBcc} placeholder="Add an address, then Enter" />
          </Field>
        </div>
      ) : (
        <Button size="sm" variant="ghost" className="-mt-2" onClick={() => setCopies(true)}>
          Add CC or BCC
        </Button>
      )}

      <Field label="Template">
        <Select
          value={templateId ?? ''}
          onChange={(event) => {
            const template = defaults.templates.find((item) => item.id === Number(event.target.value))
            if (!template) return
            setTemplateId(template.id)
            setSubject(template.subject)
            setBody(template.body)
          }}
        >
          {defaults.templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.name}
              {template.is_default ? ' (default)' : ''}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Subject" error={errors.subject} required>
        <Input autoComplete="off" maxLength={255} value={subject} onChange={(event) => setSubject(event.target.value)} />
      </Field>
      <Field label="Message" error={errors.body} required hint="Placeholders such as {{invoice_total}} are filled in from the saved invoice when the email is sent.">
        <Textarea rows={9} maxLength={10000} value={body} onChange={(event) => setBody(event.target.value)} />
      </Field>
      <label className="flex items-center gap-2 text-body-md">
        <Checkbox checked={attachPdf} onCheckedChange={(checked) => setAttachPdf(checked === true)} />
        Attach the invoice PDF ({pdfName})
      </label>

      <div className="space-y-3 rounded-md border border-border p-3">
        <p className="text-label-md" id={`${id}-when`}>
          When
        </p>
        <div aria-labelledby={`${id}-when`}>
          <Segmented
            value={when}
            onChange={setWhen}
            options={[
              { value: 'now', label: 'Send now', icon: <Send aria-hidden /> },
              { value: 'later', label: 'Schedule', icon: <CalendarClock aria-hidden /> },
            ]}
          />
        </div>
        {when === 'later' && <SendTimeField value={sendAt} onChange={setSendAt} timeZone={timeZone} error={errors.send_at} />}
      </div>

      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={blocked !== null}>
          <Mail aria-hidden />
          Review email
        </Button>
      </div>
    </form>
  )
}

function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 px-3 py-2">
      <dt className="text-text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

/** Follows the queued email until it is sent or fails, with a retry for failures. */
function Progress({ deliveryId, onClose }: { deliveryId: number; onClose: () => void }) {
  const delivery = useDelivery(deliveryId)
  const retry = useRetryDelivery()
  const queryClient = useQueryClient()
  const data = delivery.data
  const status = data?.status
  const invoiceId = data?.invoice_id

  // Once it is sent (which marks the invoice sent) or has failed, refresh the invoice, its lists and its activity.
  useEffect(() => {
    if (invoiceId !== undefined && (status === 'sent' || status === 'failed')) {
      void queryClient.invalidateQueries({ queryKey: ['invoices'] })
      void queryClient.invalidateQueries({ queryKey: emailKeys.history(invoiceId) })
      void queryClient.invalidateQueries({ queryKey: emailKeys.deliveries })
    }
  }, [status, invoiceId, queryClient])

  return (
    <div className="space-y-4">
      {!data ? (
        <div className="flex items-center gap-2 text-body-md">
          <Spinner className="size-4" /> Queuing the email…
        </div>
      ) : (
        <div role="status" className="space-y-2">
          <div className="flex items-center gap-2">
            <DeliveryStatusBadge status={data.status} />
            <span className="text-body-md">to {data.recipient_email}</span>
          </div>
          {(data.status === 'queued' || data.status === 'sending') && (
            <p className="flex items-center gap-2 text-body-md text-text-muted">
              <Spinner className="size-4" />
              {waitingForWorker(data) ? WORKER_HINT : data.status === 'sending' ? 'Sending now…' : data.last_error ? `Trying again soon. ${data.last_error}` : 'Waiting its turn to be sent…'}
            </p>
          )}
          {data.status === 'sent' && (
            <p className="flex items-center gap-2 text-body-md">
              <CheckCircle2 className="size-4 text-success" aria-hidden />
              The mail server accepted the email{data.attach_pdf ? ' with the PDF attached' : ''}. The invoice is now marked sent.
            </p>
          )}
          {data.status === 'failed' && <InlineAlert tone="danger">{data.last_error ?? 'The email could not be sent.'}</InlineAlert>}
          {data.status === 'canceled' && <p className="text-body-md text-text-muted">This email was canceled before it was sent.</p>}
        </div>
      )}
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        {data?.can_retry && (
          <Button
            loading={retry.isPending}
            onClick={() =>
              retry.mutate(data.id, {
                onSuccess: () => toast.success('Trying again'),
                onError: (error) => toast.error(errorMessage(error)),
              })
            }
          >
            Retry
          </Button>
        )}
        <Button variant="primary" onClick={onClose}>
          {data && (data.status === 'queued' || data.status === 'sending') ? 'Close (keeps sending)' : 'Done'}
        </Button>
      </div>
    </div>
  )
}
