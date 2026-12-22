import { Check, Copy, FilePlus2, LayoutTemplate, Pencil, PenLine, Plus, RotateCcw, SwatchBook, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/dialog'
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/feedback'
import { Input } from '@/components/ui/form'
import { Tooltip } from '@/components/ui/menu'
import type { InvoiceTemplate } from '@/features/invoices/types'
import { useDeleteTemplate, useDuplicateTemplate, useRestoreTemplate, useTemplates, useUpdateTemplate } from '@/features/templates/api'
import { defaultLayout } from '@/features/designer/spec'
import { SaveTemplateDialog } from '@/features/templates/TemplateDialogs'
import { TemplateThumbnail } from '@/features/templates/TemplateThumbnail'
import { errorMessage } from '@/lib/api'

export function TemplatesPage() {
  const templates = useTemplates()
  const builtIn = templates.data?.filter((template) => template.is_system) ?? []
  const custom = templates.data?.filter((template) => !template.is_system) ?? []
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-headline-lg">Templates</h1>
          <p className="mt-1 text-body-md text-text-muted">Start an invoice from a design, or make your own. Templates only hold the design; your invoice content stays separate, and your templates belong to your account.</p>
        </div>
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Plus aria-hidden />
          New template
        </Button>
      </div>
      <SaveTemplateDialog
        open={creating}
        onOpenChange={setCreating}
        layout={defaultLayout()}
        title="New template"
        description="Starts from the standard layout. You can change everything in the designer next."
        confirmLabel="Create and design"
        onSaved={(template) => navigate(`/templates/${template.id}/edit`)}
      />

      {templates.isPending ? (
        <SkeletonRows rows={4} />
      ) : templates.isError ? (
        <ErrorState error={templates.error} onRetry={() => void templates.refetch()} />
      ) : (
        <>
          <section aria-labelledby="built-in-heading" className="space-y-3">
            <h2 id="built-in-heading" className="text-headline-md">
              Built-in
            </h2>
            <TemplateGrid templates={builtIn} />
          </section>
          <section aria-labelledby="custom-heading" className="space-y-3">
            <h2 id="custom-heading" className="text-headline-md">
              Your templates
            </h2>
            {custom.length === 0 ? (
              <Card>
                <EmptyState icon={LayoutTemplate} title="No templates of your own yet" hint="Customize a built-in template to get your own editable copy, create a new one, or use “Save as template” in an invoice’s Design view." />
              </Card>
            ) : (
              <TemplateGrid templates={custom} />
            )}
          </section>
        </>
      )}
    </div>
  )
}

function TemplateGrid({ templates }: { templates: InvoiceTemplate[] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(232px,1fr))] gap-4">
      {templates.map((template) => (
        <li key={template.id}>
          <TemplateCard template={template} />
        </li>
      ))}
    </ul>
  )
}

function TemplateCard({ template }: { template: InvoiceTemplate }) {
  const navigate = useNavigate()
  const duplicate = useDuplicateTemplate()
  const update = useUpdateTemplate()
  const remove = useDeleteTemplate()
  const restore = useRestoreTemplate()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(template.name)
  const [confirm, setConfirm] = useState<'delete' | 'restore' | null>(null)

  const saveName = () => {
    const next = name.trim()
    if (!next || next === template.name) {
      setName(template.name)
      setRenaming(false)
      return
    }
    update.mutate(
      { id: template.id, name: next },
      {
        onSuccess: () => {
          setRenaming(false)
          toast.success('Template renamed')
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    )
  }

  return (
    <Card className="flex h-full flex-col overflow-hidden">
      <button
        type="button"
        onClick={() => navigate(`/invoices/new?template=${template.id}`)}
        className="flex justify-center border-b border-border bg-canvas p-3 transition-colors hover:bg-surface-hover"
        aria-label={`New invoice from ${template.name}`}
      >
        <span className="overflow-hidden rounded-sm shadow-sm ring-1 ring-border">
          <TemplateThumbnail layout={template.layout_config} width={196} />
        </span>
      </button>
      <div className="flex flex-1 flex-col gap-2 p-3">
        {renaming ? (
          <div className="flex gap-1">
            <Input
              autoFocus
              aria-label="Template name"
              value={name}
              maxLength={80}
              className="h-8"
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') saveName()
                if (event.key === 'Escape') {
                  setName(template.name)
                  setRenaming(false)
                }
              }}
            />
            <Button size="icon" aria-label="Save name" loading={update.isPending} onClick={saveName}>
              <Check />
            </Button>
            <Button size="icon" variant="ghost" aria-label="Cancel renaming" onClick={() => (setName(template.name), setRenaming(false))}>
              <X />
            </Button>
          </div>
        ) : (
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-label-md">{template.name}</h3>
            {template.is_system ? <Badge>Built-in</Badge> : template.based_on ? <Badge tone="info">Customized</Badge> : null}
          </div>
        )}
        {template.description && <p className="text-body-sm text-text-muted">{template.description}</p>}
        <div className="mt-auto flex flex-wrap gap-1 pt-1">
          <Button size="sm" variant="primary" onClick={() => navigate(`/invoices/new?template=${template.id}`)}>
            <FilePlus2 aria-hidden />
            Use
          </Button>
          {template.is_system ? (
            <Tooltip content="Make your own copy and edit it. The built-in stays as it is.">
              <Button
                size="sm"
                aria-label={`Customize ${template.name}`}
                loading={duplicate.isPending}
                onClick={() =>
                  duplicate.mutate(template.id, {
                    onSuccess: (copy) => {
                      if (!copy) return
                      toast.success(`“${copy.name}” added to your templates`)
                      navigate(`/templates/${copy.id}/edit`)
                    },
                    onError: (error) => toast.error(errorMessage(error)),
                  })
                }
              >
                <SwatchBook aria-hidden />
                Customize
              </Button>
            </Tooltip>
          ) : (
            <>
              <Button size="sm" aria-label={`Edit ${template.name}`} onClick={() => navigate(`/templates/${template.id}/edit`)}>
                <PenLine aria-hidden />
                Edit
              </Button>
              <Tooltip content="Make another copy">
                <Button
                  size="sm"
                  aria-label={`Duplicate ${template.name}`}
                  loading={duplicate.isPending}
                  onClick={() =>
                    duplicate.mutate(template.id, {
                      onSuccess: (copy) => copy && toast.success(`“${copy.name}” added to your templates`),
                      onError: (error) => toast.error(errorMessage(error)),
                    })
                  }
                >
                  <Copy aria-hidden />
                  Duplicate
                </Button>
              </Tooltip>
            </>
          )}
          {!template.is_system && (
            <>
              <Tooltip content="Rename">
                <Button size="icon" variant="ghost" aria-label={`Rename ${template.name}`} onClick={() => setRenaming(true)}>
                  <Pencil />
                </Button>
              </Tooltip>
              {template.based_on && (
                <Tooltip content="Restore the original built-in design">
                  <Button size="icon" variant="ghost" aria-label={`Restore ${template.name}`} onClick={() => setConfirm('restore')}>
                    <RotateCcw />
                  </Button>
                </Tooltip>
              )}
              <Tooltip content="Delete">
                <Button size="icon" variant="ghost" aria-label={`Delete ${template.name}`} onClick={() => setConfirm('delete')}>
                  <Trash2 />
                </Button>
              </Tooltip>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Delete template?"
        description={`“${template.name}” will be removed. Invoices that used it keep their design.`}
        confirmLabel="Delete template"
        loading={remove.isPending}
        onConfirm={() =>
          remove.mutate(template.id, {
            onSuccess: () => {
              setConfirm(null)
              toast.success('Template deleted')
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      />
      <ConfirmDialog
        open={confirm === 'restore'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Restore the original design?"
        description={`Your changes to “${template.name}” will be replaced with the built-in design it came from.`}
        confirmLabel="Restore design"
        tone="primary"
        loading={restore.isPending}
        onConfirm={() =>
          restore.mutate(template.id, {
            onSuccess: () => {
              setConfirm(null)
              toast.success('Original design restored')
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      />
    </Card>
  )
}
