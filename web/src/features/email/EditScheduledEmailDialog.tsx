import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { InlineAlert } from '@/components/ui/feedback'
import { Checkbox, Field, Input, TagInput, Textarea } from '@/components/ui/form'
import { useAccountTimeZone } from '@/features/automation/api'
import { SendTimeField } from '@/features/automation/SendTimeField'
import { isoToZoned, sendTimeError, zonedToIso } from '@/features/automation/time'
import { ApiError, errorMessage } from '@/lib/api'
import { useUpdateScheduledEmail } from './api'
import type { EmailDelivery } from './types'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Change a scheduled email before it goes out: recipients, wording (placeholders are filled in when it is sent),
 * attachment and time. Pass null to close.
 */
export function EditScheduledEmailDialog({ delivery, onClose }: { delivery: EmailDelivery | null; onClose: () => void }) {
  return (
    <Dialog open={delivery !== null} onOpenChange={(open) => !open && onClose()} size="lg" title="Change scheduled email" description={delivery?.invoice ? `For invoice ${delivery.invoice.invoice_number}` : undefined}>
      {delivery && <Editor key={delivery.id} delivery={delivery} onClose={onClose} />}
    </Dialog>
  )
}

function Editor({ delivery, onClose }: { delivery: EmailDelivery; onClose: () => void }) {
  const timeZone = useAccountTimeZone()
  const update = useUpdateScheduledEmail()
  const [to, setTo] = useState(delivery.recipient_email)
  const [cc, setCc] = useState(delivery.cc)
  const [bcc, setBcc] = useState(delivery.bcc)
  const [subject, setSubject] = useState(delivery.subject_template ?? delivery.subject)
  const [body, setBody] = useState(delivery.body_template ?? delivery.rendered_body)
  const [attachPdf, setAttachPdf] = useState(delivery.attach_pdf)
  const [sendAt, setSendAt] = useState(() => isoToZoned(delivery.scheduled_at ?? new Date().toISOString(), timeZone))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const save = () => {
    const next: Record<string, string> = {}
    if (!EMAIL.test(to.trim())) next.to = 'Enter the recipient’s email address.'
    if (!subject.trim()) next.subject = 'Add a subject.'
    if (!body.trim()) next.body = 'Write a message.'
    const timeProblem = sendTimeError(sendAt, timeZone)
    if (timeProblem) next.send_at = timeProblem
    setErrors(next)
    if (Object.keys(next).length) return
    setFormError(null)
    update.mutate(
      { id: delivery.id, input: { to: to.trim(), cc, bcc, subject, body, attach_pdf: attachPdf, send_at: zonedToIso(sendAt, timeZone) ?? '' } },
      {
        onSuccess: () => {
          toast.success('Scheduled email changed')
          onClose()
        },
        onError: (error) => {
          if (error instanceof ApiError && error.isValidation) {
            setErrors(Object.fromEntries(Object.entries(error.errors).map(([key, messages]) => [key, messages[0]])))
            setFormError(Object.values(error.errors).flat()[0] ?? error.message)
          } else {
            setFormError(errorMessage(error))
          }
        },
      },
    )
  }

  return (
    <div className="space-y-4">
      {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}
      <SendTimeField value={sendAt} onChange={setSendAt} timeZone={timeZone} error={errors.send_at} />
      <Field label="To" error={errors.to} required>
        <Input type="email" value={to} onChange={(event) => setTo(event.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="CC" optional>
          <TagInput value={cc} onChange={setCc} placeholder="Add an address, then Enter" />
        </Field>
        <Field label="BCC" optional>
          <TagInput value={bcc} onChange={setBcc} placeholder="Add an address, then Enter" />
        </Field>
      </div>
      <Field label="Subject" error={errors.subject} required>
        <Input maxLength={255} value={subject} onChange={(event) => setSubject(event.target.value)} />
      </Field>
      <Field label="Message" error={errors.body} required hint="Placeholders such as {{invoice_total}} are filled in from the invoice when the email is sent.">
        <Textarea rows={8} maxLength={10000} value={body} onChange={(event) => setBody(event.target.value)} />
      </Field>
      <label className="flex items-center gap-2 text-body-md">
        <Checkbox checked={attachPdf} onCheckedChange={(checked) => setAttachPdf(checked === true)} />
        Attach the invoice PDF
      </label>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={update.isPending} onClick={save}>
          Save changes
        </Button>
      </div>
    </div>
  )
}
