import { Pencil, Plus, RotateCcw, Star, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog, Dialog } from '@/components/ui/dialog'
import { ErrorState, InlineAlert, SkeletonRows } from '@/components/ui/feedback'
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form'
import { LinkTabs, Tooltip } from '@/components/ui/menu'
import { useDeleteEmailTemplate, useEmailTemplates, useRestoreEmailTemplate, useSaveEmailTemplate } from '@/features/email/api'
import { insertAt, renderPlaceholders, renderSubject, unknownPlaceholders } from '@/features/email/placeholders'
import type { EmailTemplate, Placeholder } from '@/features/email/types'
import { ApiError, errorMessage } from '@/lib/api'
import { EMAIL_TABS } from './EmailSettingsPage'

/** What the preview fills placeholders with; the API uses the same sample when no invoice is given. */
function sampleValues(senderName: string): Record<string, string> {
  return {
    invoice_number: 'INV-2026-0042',
    invoice_total: '$2,640.00',
    invoice_date: 'Oct 27, 2026',
    due_date: 'Nov 26, 2026',
    invoice_title: 'Invoice',
    sender_name: senderName,
    recipient_name: 'Ada Lovelace',
    recipient_company: 'Acme Corporation',
    payment_terms: 'Net 30',
  }
}

export function EmailTemplatesPage() {
  const templates = useEmailTemplates()
  const restore = useRestoreEmailTemplate()
  const save = useSaveEmailTemplate()
  const [editing, setEditing] = useState<EmailTemplate | 'new' | null>(null)
  const [deleting, setDeleting] = useState<EmailTemplate | null>(null)
  const remove = useDeleteEmailTemplate()
  const list = templates.data?.data ?? []

  return (
    <div className="w-full max-w-4xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-headline-lg">Email</h1>
          <p className="mt-1 text-body-md text-text-muted">The subject and message used when you email an invoice. You can still change them for each email.</p>
        </div>
        <Button variant="primary" onClick={() => setEditing('new')}>
          <Plus aria-hidden />
          New template
        </Button>
      </div>
      <LinkTabs tabs={EMAIL_TABS} />

      {templates.isPending ? (
        <SkeletonRows rows={3} />
      ) : templates.isError ? (
        <ErrorState error={templates.error} onRetry={() => void templates.refetch()} />
      ) : (
        <ul className="space-y-3">
          {list.map((template) => (
            <li key={template.id}>
              <Card className="flex flex-wrap items-start gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-label-md">{template.name}</h2>
                    {template.is_default && <Badge tone="success">Default</Badge>}
                    {!template.is_standard && <Badge>Customized</Badge>}
                  </div>
                  <p className="mt-1 truncate text-body-sm text-text-muted">{template.subject}</p>
                  <p className="line-clamp-2 text-body-sm whitespace-pre-line text-text-muted">{template.body}</p>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" aria-label={`Edit ${template.name}`} onClick={() => setEditing(template)}>
                    <Pencil aria-hidden />
                    Edit
                  </Button>
                  {!template.is_default && (
                    <Tooltip content="Use this template by default">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Make ${template.name} the default`}
                        onClick={() =>
                          save.mutate(
                            { id: template.id, input: { name: template.name, subject: template.subject, body: template.body, is_default: true } },
                            { onSuccess: () => toast.success(`“${template.name}” is now the default`), onError: (error) => toast.error(errorMessage(error)) },
                          )
                        }
                      >
                        <Star />
                      </Button>
                    </Tooltip>
                  )}
                  {!template.is_standard && (
                    <Tooltip content="Restore the standard subject and message">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Restore ${template.name}`}
                        onClick={() => restore.mutate(template.id, { onSuccess: () => toast.success('Standard wording restored'), onError: (error) => toast.error(errorMessage(error)) })}
                      >
                        <RotateCcw />
                      </Button>
                    </Tooltip>
                  )}
                  <Tooltip content={list.length <= 1 ? 'Keep at least one template' : 'Delete'}>
                    <Button size="icon" variant="ghost" aria-label={`Delete ${template.name}`} disabled={list.length <= 1} onClick={() => setDeleting(template)}>
                      <Trash2 />
                    </Button>
                  </Tooltip>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {editing && templates.data && (
        <TemplateEditor
          key={editing === 'new' ? 'new' : editing.id}
          template={editing === 'new' ? null : editing}
          placeholders={templates.data.meta.placeholders}
          standard={templates.data.meta.standard}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete email template?"
        description={`“${deleting?.name}” will be removed. Emails already sent keep their wording.`}
        confirmLabel="Delete template"
        loading={remove.isPending}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => {
              toast.success('Template deleted')
              setDeleting(null)
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      />
    </div>
  )
}

function TemplateEditor({ template, placeholders, standard, onClose }: { template: EmailTemplate | null; placeholders: Placeholder[]; standard: { subject: string; body: string }; onClose: () => void }) {
  const { user } = useAuth()
  const save = useSaveEmailTemplate()
  const [name, setName] = useState(template?.name ?? '')
  const [subject, setSubject] = useState(template?.subject ?? standard.subject)
  const [body, setBody] = useState(template?.body ?? standard.body)
  const [isDefault, setIsDefault] = useState(template?.is_default ?? false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const subjectRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const lastField = useRef<'subject' | 'body'>('body')
  const keys = placeholders.map((placeholder) => placeholder.key)
  const values = sampleValues(user?.name ?? 'Your business')

  const insert = (key: string) => {
    const field = lastField.current === 'subject' ? subjectRef.current : bodyRef.current
    const text = lastField.current === 'subject' ? subject : body
    const start = field?.selectionStart ?? text.length
    const end = field?.selectionEnd ?? text.length
    const next = insertAt(text, start, end, key)
    if (lastField.current === 'subject') setSubject(next.text)
    else setBody(next.text)
    window.requestAnimationFrame(() => {
      field?.focus()
      field?.setSelectionRange(next.cursor, next.cursor)
    })
  }

  const submit = () => {
    const next: Record<string, string> = {}
    if (!name.trim()) next.name = 'Give the template a name.'
    if (!subject.trim()) next.subject = 'Add a subject.'
    if (!body.trim()) next.body = 'Write a message.'
    for (const [field, text] of [['subject', subject], ['body', body]] as const) {
      const unknown = unknownPlaceholders(text, keys)
      if (unknown.length && !next[field]) next[field] = `Unknown placeholder: ${unknown.map((key) => `{{${key}}}`).join(', ')}.`
    }
    setErrors(next)
    if (Object.keys(next).length) return
    save.mutate(
      { id: template?.id ?? null, input: { name: name.trim(), subject, body, is_default: isDefault } },
      {
        onSuccess: () => {
          toast.success(template ? 'Template saved' : 'Template added')
          onClose()
        },
        onError: (error) => setErrors(error instanceof ApiError && error.isValidation ? Object.fromEntries(Object.entries(error.errors).map(([key, messages]) => [key, messages[0]])) : { form: errorMessage(error) }),
      },
    )
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      size="lg"
      title={template ? `Edit “${template.name}”` : 'New email template'}
      description="Click a placeholder to insert it where the cursor is. It is filled in from the invoice when the email is sent."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={save.isPending} onClick={submit}>
            Save template
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {errors.form && <InlineAlert tone="danger">{errors.form}</InlineAlert>}
        <Field label="Name" error={errors.name} required>
          <Input autoFocus={!template} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Subject" error={errors.subject} required>
          <Input ref={subjectRef} maxLength={255} value={subject} onFocus={() => (lastField.current = 'subject')} onChange={(event) => setSubject(event.target.value)} />
        </Field>
        <Field label="Message" error={errors.body} required>
          <Textarea ref={bodyRef} rows={9} maxLength={10000} value={body} onFocus={() => (lastField.current = 'body')} onChange={(event) => setBody(event.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-1.5" aria-label="Placeholders">
          {placeholders.map((placeholder) => (
            <Tooltip key={placeholder.key} content={placeholder.label}>
              <Button size="xs" variant="ghost" className="font-mono" onMouseDown={(event) => event.preventDefault()} onClick={() => insert(placeholder.key)}>
                {`{{${placeholder.key}}}`}
              </Button>
            </Tooltip>
          ))}
        </div>
        <label className="flex items-center gap-2 text-body-md">
          <Checkbox checked={isDefault} disabled={template?.is_default} onCheckedChange={(checked) => setIsDefault(checked === true)} />
          Use this template by default
        </label>
        <div>
          <p className="mb-1 text-xs font-medium text-text-muted">Preview with sample values</p>
          <div className="space-y-2 rounded-md border border-border bg-canvas p-3">
            <p className="text-body-md font-medium">{renderSubject(subject, values) || 'No subject'}</p>
            <p className="text-body-md whitespace-pre-wrap">{renderPlaceholders(body, values)}</p>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
