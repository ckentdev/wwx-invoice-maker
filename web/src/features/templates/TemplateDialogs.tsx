import { useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog, Dialog } from '@/components/ui/dialog'
import { ErrorState, SkeletonRows } from '@/components/ui/feedback'
import { Field, Input, Textarea } from '@/components/ui/form'
import type { Layout } from '@/features/designer/spec'
import type { InvoiceTemplate } from '@/features/invoices/types'
import { ApiError, errorMessage } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useCreateTemplate, useTemplates } from './api'
import { TemplateThumbnail } from './TemplateThumbnail'

/**
 * Pick a template for the invoice being designed. Applying asks first, because it replaces the current design;
 * the invoice content is never touched and the change can be undone.
 */
export function TemplatePickerDialog({ open, onOpenChange, currentTemplateId, onApply }: { open: boolean; onOpenChange: (open: boolean) => void; currentTemplateId: number | null; onApply: (template: InvoiceTemplate) => void }) {
  const templates = useTemplates()
  const [chosen, setChosen] = useState<InvoiceTemplate | null>(null)

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange} title="Choose a template" description="Applying a template changes the design only. Your invoice content stays as it is." size="lg">
        {templates.isPending ? (
          <SkeletonRows rows={3} />
        ) : templates.isError ? (
          <ErrorState error={templates.error} onRetry={() => void templates.refetch()} />
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
            {templates.data.map((template) => (
              <li key={template.id}>
                <button
                  type="button"
                  onClick={() => setChosen(template)}
                  className={cn('flex w-full flex-col items-center gap-2 rounded-md border border-border p-2 text-left transition-colors hover:border-primary hover:bg-surface-hover', currentTemplateId === template.id && 'border-primary')}
                >
                  <span className="overflow-hidden rounded-sm ring-1 ring-border">
                    <TemplateThumbnail layout={template.layout_config} width={128} />
                  </span>
                  <span className="flex w-full items-center justify-between gap-1">
                    <span className="truncate text-body-sm font-medium">{template.name}</span>
                    {currentTemplateId === template.id && <Badge tone="info">Current</Badge>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
      <ConfirmDialog
        open={chosen !== null}
        onOpenChange={(next) => !next && setChosen(null)}
        title={`Apply “${chosen?.name}”?`}
        description="This replaces the current design of this invoice. Your invoice content is kept, and you can undo it."
        confirmLabel="Apply template"
        tone="primary"
        onConfirm={() => {
          if (chosen) onApply(chosen)
          setChosen(null)
          onOpenChange(false)
        }}
      />
    </>
  )
}

/** Save a design as a reusable template, or (with `onSaved` and a title) start a new one. */
export function SaveTemplateDialog({
  open,
  onOpenChange,
  layout,
  onSaved,
  title = 'Save as template',
  description: intro = 'Saves this design, not the invoice content, so you can start other invoices from it.',
  confirmLabel = 'Save template',
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  layout: Layout
  onSaved?: (template: InvoiceTemplate) => void
  title?: string
  description?: string
  confirmLabel?: string
}) {
  const create = useCreateTemplate()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)

  const close = (next: boolean) => {
    if (!next) {
      setName('')
      setDescription('')
      setError(null)
    }
    onOpenChange(next)
  }

  const save = () => {
    if (!name.trim()) {
      setError('Give the template a name.')
      return
    }
    create.mutate(
      { name: name.trim(), description: description.trim() || null, layout_config: layout },
      {
        onSuccess: (template) => {
          toast.success(`Saved “${template?.name ?? name.trim()}” to your templates`)
          close(false)
          if (template) onSaved?.(template)
        },
        onError: (failure) => setError(failure instanceof ApiError && failure.isValidation ? (Object.values(failure.errors)[0]?.[0] ?? failure.message) : errorMessage(failure)),
      },
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title={title}
      description={intro}
      footer={
        <>
          <Button onClick={() => close(false)}>Cancel</Button>
          <Button variant="primary" loading={create.isPending} onClick={save}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Field label="Name" error={error ?? undefined} required>
        <Input autoFocus maxLength={80} value={name} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && save()} />
      </Field>
      <Field label="Description" optional>
        <Textarea rows={2} maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} />
      </Field>
    </Dialog>
  )
}
