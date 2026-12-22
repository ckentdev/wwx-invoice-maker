import { ArrowLeft, FilePlus2, Lock, RotateCcw, Save } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/dialog'
import { EmptyState, ErrorState, PageLoader } from '@/components/ui/feedback'
import { Input } from '@/components/ui/form'
import { Designer } from '@/features/designer/Designer'
import { useHistory } from '@/features/designer/history'
import type { Layout } from '@/features/designer/spec'
import type { InvoiceTemplate } from '@/features/invoices/types'
import { useDuplicateTemplate, useRestoreTemplate, useTemplates, useUpdateTemplate } from '@/features/templates/api'
import { sampleDocumentData } from '@/features/templates/sample'
import { ApiError, errorMessage } from '@/lib/api'

/**
 * Edit one of the signed-in user's templates in the designer, on a sample invoice. Built-in templates are shared by
 * everyone and cannot be changed, so opening one offers a personal copy instead.
 */
export function TemplateEditorPage() {
  const { id } = useParams()
  const templates = useTemplates()
  const template = templates.data?.find((candidate) => String(candidate.id) === id)

  if (templates.isPending) return <PageLoader />
  if (templates.isError) return <ErrorState error={templates.error} onRetry={() => void templates.refetch()} />
  if (!template) return <ErrorState error={new ApiError(404, 'Not found')} />
  if (template.is_system) return <BuiltInNotice template={template} />
  return <TemplateEditor key={template.id} template={template} />
}

function BuiltInNotice({ template }: { template: InvoiceTemplate }) {
  const navigate = useNavigate()
  const duplicate = useDuplicateTemplate()
  return (
    <EmptyState
      icon={Lock}
      title={`“${template.name}” is a built-in template`}
      hint="Built-in templates are the same for everyone, so they can’t be changed. Make your own copy to customize it; the built-in stays untouched."
      action={
        <Button
          variant="primary"
          loading={duplicate.isPending}
          onClick={() =>
            duplicate.mutate(template.id, {
              onSuccess: (copy) => copy && navigate(`/templates/${copy.id}/edit`, { replace: true }),
              onError: (error) => toast.error(errorMessage(error)),
            })
          }
        >
          Customize a copy
        </Button>
      }
    />
  )
}

function TemplateEditor({ template }: { template: InvoiceTemplate }) {
  const navigate = useNavigate()
  const update = useUpdateTemplate()
  const restore = useRestoreTemplate()
  const [layout, setLayout] = useState<Layout>(() => structuredClone(template.layout_config))
  const [name, setName] = useState(template.name)
  const [description, setDescription] = useState(template.description ?? '')
  const history = useHistory(layout, setLayout)
  const [confirm, setConfirm] = useState<'leave' | 'restore' | null>(null)
  const data = useMemo(() => sampleDocumentData(template.layout_config), [template.layout_config])

  // What was last saved; the editor has unsaved changes while the current values differ from it.
  const snapshot = (value: { name: string; description: string | null; layout: Layout }) => JSON.stringify(value)
  const [saved, setSaved] = useState(() => snapshot({ name: template.name, description: template.description ?? '', layout: template.layout_config }))
  const current = snapshot({ name, description, layout })
  const dirty = current !== saved

  const save = async (): Promise<boolean> => {
    if (!name.trim()) {
      toast.error('Give the template a name.')
      return false
    }
    try {
      const next = await update.mutateAsync({ id: template.id, name: name.trim(), description: description.trim() || null, layout_config: layout })
      if (next) {
        setSaved(snapshot({ name: next.name, description: next.description ?? '', layout: next.layout_config }))
        setName(next.name)
        setDescription(next.description ?? '')
      }
      toast.success('Template saved')
      return true
    } catch (error) {
      toast.error(error instanceof ApiError && error.isValidation ? (Object.values(error.errors)[0]?.[0] ?? error.message) : errorMessage(error))
      return false
    }
  }

  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (dirty) void save()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  return (
    <div className="w-full space-y-4">
      <div className="sticky -top-4 z-10 -mx-4 flex flex-wrap items-center gap-3 border-b border-border bg-canvas/95 px-4 py-3 backdrop-blur md:-top-6 md:-mx-6 md:px-6">
        <Button size="icon" variant="ghost" asChild>
          <Link
            to="/templates"
            aria-label="Back to templates"
            title="Back to templates"
            onClick={(event) => {
              if (dirty) {
                event.preventDefault()
                setConfirm('leave')
              }
            }}
          >
            <ArrowLeft />
          </Link>
        </Button>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <Input aria-label="Template name" className="w-56 font-medium" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
          <Input aria-label="Template description" className="w-72 max-md:w-full" maxLength={500} placeholder="Description (optional)" value={description} onChange={(event) => setDescription(event.target.value)} />
          <span role="status" className="text-body-sm text-text-muted">
            {dirty ? 'Unsaved changes' : 'Saved'} · shown with sample invoice content
          </span>
        </div>
        {template.based_on && (
          <Button onClick={() => setConfirm('restore')}>
            <RotateCcw aria-hidden />
            Restore original
          </Button>
        )}
        <Button
          onClick={async () => {
            if (!dirty || (await save())) navigate(`/invoices/new?template=${template.id}`)
          }}
        >
          <FilePlus2 aria-hidden />
          Use for a new invoice
        </Button>
        <Button variant="primary" loading={update.isPending} disabled={!dirty} onClick={() => void save()}>
          <Save aria-hidden />
          Save template
        </Button>
      </div>

      <Designer layout={layout} data={data} onChange={setLayout} history={history} templateMode />

      <ConfirmDialog
        open={confirm === 'leave'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Discard your changes?"
        description="This template has changes that are not saved."
        confirmLabel="Discard changes"
        onConfirm={() => navigate('/templates')}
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
            onSuccess: (restored) => {
              if (restored) {
                setLayout(structuredClone(restored.layout_config))
                // Only the design came back; unsaved edits to the name or description stay unsaved.
                setSaved(snapshot({ name: restored.name, description: restored.description ?? '', layout: restored.layout_config }))
              }
              setConfirm(null)
              toast.success('Original design restored')
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      />
    </div>
  )
}
