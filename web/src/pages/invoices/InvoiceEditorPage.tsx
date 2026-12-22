import { zodResolver } from '@hookform/resolvers/zod'
import { Activity, ArrowLeft, CalendarSync, Copy, Download, FileText, History, LayoutTemplate, ListChecks, Mail, Printer, Save } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Controller, FormProvider, useForm, useWatch, type Path } from 'react-hook-form'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ErrorState, InlineAlert, PageLoader } from '@/components/ui/feedback'
import { Segmented, Tooltip } from '@/components/ui/menu'
import { Designer } from '@/features/designer/Designer'
import { buildDocumentData } from '@/features/designer/document-data'
import { useHistory } from '@/features/designer/history'
import type { FreeElement, Layout } from '@/features/designer/spec'
import { useContact } from '@/features/contacts/api'
import { contactPatch } from '@/features/contacts/recipient'
import { InvoiceActivityDrawer } from '@/features/email/InvoiceActivityDrawer'
import { SendInvoiceDialog } from '@/features/email/SendInvoiceDialog'
import { STATUS_LABEL, STATUS_TONE } from '@/features/invoices/status'
import type { Contact } from '@/features/contacts/types'
import { useAccountSettings, useInvoice, useInvoiceDefaults, useSaveInvoice } from '@/features/invoices/api'
import { DuplicateInvoiceDialog } from '@/features/invoices/DuplicateInvoiceDialog'
import { MakeRecurringDialog, type RecurringSource } from '@/features/recurring/MakeRecurringDialog'
import { AdjustmentsSection } from '@/features/invoices/editor/AdjustmentsSection'
import { ContentSection } from '@/features/invoices/editor/ContentSection'
import { DetailsSection } from '@/features/invoices/editor/DetailsSection'
import { clearDraft, draftDiffers, draftKey, readDraft, writeDraft, type InvoiceDraft } from '@/features/invoices/editor/drafts'
import { Section } from '@/features/invoices/editor/fields'
import { invoiceFormSchema, toFormValues, toPayload, type InvoiceFormValues } from '@/features/invoices/editor/form'
import { LineItemsEditor } from '@/features/invoices/editor/LineItemsEditor'
import { PartiesSection } from '@/features/invoices/editor/PartiesSection'
import { SaveIndicator } from '@/features/invoices/editor/SaveIndicator'
import { TotalsCard } from '@/features/invoices/editor/TotalsCard'
import { updateElement } from '@/features/designer/layout-ops'
import { useAutosave, type SaveOutcome } from '@/features/invoices/editor/useAutosave'
import { useSaveQueue, type SaveResult } from '@/features/invoices/editor/useSaveQueue'
import { FormattingFields } from '@/features/invoices/FormattingFields'
import { useInvoicePdf } from '@/features/invoices/pdf'
import type { Invoice, InvoiceDefaults } from '@/features/invoices/types'
import { ApiError, errorMessage } from '@/lib/api'
import { formatMoney } from '@/lib/format'
import { calculateInvoice } from '@/lib/invoice-calc'
import { timeAgo, todayIso } from '@/lib/utils'

export function InvoiceEditorPage() {
  const { id } = useParams()
  const invoiceId = id === undefined ? null : Number(id)
  const isNew = invoiceId === null
  const [today] = useState(todayIso)
  const [search] = useSearchParams()
  const templateId = Number(search.get('template')) || null
  // "New invoice" from a contact starts with that contact chosen.
  const startContactId = isNew ? Number(search.get('contact')) || null : null
  const startContact = useContact(startContactId)

  const defaults = useInvoiceDefaults(today, isNew, templateId)
  const invoice = useInvoice(Number.isInteger(invoiceId) ? invoiceId : null)
  const settings = useAccountSettings()
  const query = isNew ? defaults : invoice

  if (!isNew && !Number.isInteger(invoiceId)) return <ErrorState error={new ApiError(404, 'Not found')} />
  if (query.isPending || settings.isPending || (startContactId !== null && startContact.isPending)) return <PageLoader />
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />

  return (
    <InvoiceForm
      key={isNew ? 'new' : invoiceId}
      source={query.data}
      invoice={isNew ? null : (query.data as Invoice)}
      defaultTaxRate={settings.data?.default_tax_rate ?? '0'}
      startContact={startContact.data ?? null}
      onReload={async () => (await invoice.refetch()).data}
    />
  )
}

type PersistMode = 'manual' | 'auto'

/** The form's starting values; a new invoice opened from a contact starts with that contact chosen. */
function initialValues(source: Invoice | InvoiceDefaults, startContact: Contact | null): InvoiceFormValues {
  const values = toFormValues(source)
  return startContact ? { ...values, ...contactPatch(values, startContact, { applyDefaults: true }) } : values
}

function InvoiceForm({ source, invoice, defaultTaxRate, startContact = null, onReload }: { source: Invoice | InvoiceDefaults; invoice: Invoice | null; defaultTaxRate: string; startContact?: Contact | null; onReload: () => Promise<Invoice | undefined> }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'design' ? 'design' : 'details'
  const setView = (next: 'details' | 'design') => setParams(next === 'design' ? { view: 'design' } : {}, { replace: true })
  const save = useSaveInvoice()
  const [formError, setFormError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const numberPreview = invoice ? null : (source as InvoiceDefaults).invoice_number_preview

  const form = useForm<InvoiceFormValues>({
    resolver: zodResolver(invoiceFormSchema),
    defaultValues: initialValues(source, startContact),
    mode: 'onTouched',
  })
  const { control, handleSubmit, reset, resetField, setError, setValue, getValues, formState } = form

  const [items, charges, places, taxMode, discountType, discountValue, applies, currency, formatting] = useWatch({
    control,
    name: ['items', 'extra_charges', 'decimal_places', 'tax_mode', 'invoice_discount_type', 'invoice_discount_value', 'discount_applies', 'currency', 'formatting'],
  })
  const decimalPlaces = Number(places)
  const result = useMemo(
    () =>
      calculateInvoice(
        items.map((item) => ({ ...item, discount_type: item.discount_type || null })),
        charges,
        { decimal_places: decimalPlaces, tax_mode: taxMode, invoice_discount_type: discountType || null, invoice_discount_value: discountValue, discount_applies: applies },
      ),
    [items, charges, decimalPlaces, taxMode, discountType, discountValue, applies],
  )

  // The design shares the form: layout edits are form changes, so saving, autosave and drafts cover them.
  const layout = useWatch({ control, name: 'layout_config' })
  const setLayout = useCallback((next: Layout) => setValue('layout_config', next, { shouldDirty: true }), [setValue])
  const history = useHistory(layout, setLayout)
  const totalsBlock = layout.body.blocks.find((block) => block.type === 'totals')
  const watchedValues = useWatch({ control }) as InvoiceFormValues
  const signature = useMemo(() => JSON.stringify(watchedValues), [watchedValues])
  const numberDisplay = invoice?.invoice_number ?? (watchedValues.invoice_number || numberPreview || '')
  const documentData = useMemo(
    () => (view === 'design' ? buildDocumentData(watchedValues, result, numberDisplay) : null),
    [view, watchedValues, result, numberDisplay],
  )

  // Text elements bound to invoice data are edited in place on the canvas but stored in the invoice fields.
  const inlineFields: Partial<Record<FreeElement['type'], 'title' | 'sender_details.name' | 'footer_text'>> = { invoice_title: 'title', business_name: 'sender_details.name', footer_text: 'footer_text' }
  const inlineValue = (element: FreeElement) => {
    const field = inlineFields[element.type]
    return field ? String(getValues(field) ?? '') : ''
  }
  const onInlineText = (element: FreeElement, value: string) => {
    const field = inlineFields[element.type]
    if (field && value !== getValues(field)) setValue(field, value, { shouldDirty: true })
  }

  // Drafts: every unsaved change is kept in this browser and offered back after a refresh or crash.
  const draftSlot = user ? draftKey(user.id, invoice?.id ?? null) : null
  const [recoverable, setRecoverable] = useState<InvoiceDraft | null>(() => {
    const draft = draftSlot ? readDraft(draftSlot) : null
    return draft && draftDiffers(draft, toFormValues(source)) ? draft : null
  })
  useEffect(() => {
    if (!draftSlot || recoverable) return
    const timer = window.setTimeout(() => {
      if (formState.isDirty) writeDraft(draftSlot, { values: getValues(), savedAt: new Date().toISOString(), baseLockVersion: invoice?.lock_version ?? null })
      else clearDraft(draftSlot)
    }, 400)
    return () => window.clearTimeout(timer)
  }, [draftSlot, recoverable, signature, formState.isDirty, getValues, invoice?.lock_version])

  // Manual saves and autosaves share one queue, so they never race each other.
  const enqueueSave = useSaveQueue(invoice?.lock_version)

  /**
   * Save the form; resolves with the saved invoice, 'conflict' when someone else saved first, or null.
   * Edits made while the request is in flight are kept: if the form changed meanwhile, only the baseline moves
   * to what was saved, so those later edits stay unsaved and are picked up by the next save.
   */
  const persist = (values: InvoiceFormValues, mode: PersistMode): Promise<SaveResult> => enqueueSave((lockVersion) => persistNow(values, mode, lockVersion))

  const persistNow = async (values: InvoiceFormValues, mode: PersistMode, lockVersion: number | undefined): Promise<SaveResult> => {
    setFormError(null)
    const submitted = JSON.stringify(values)
    try {
      const saved = await save.mutateAsync({ id: invoice?.id ?? null, payload: toPayload(values, lockVersion) })
      if (JSON.stringify(getValues()) === submitted) reset(toFormValues(saved))
      else reset(values, { keepValues: true })
      setConflict(false)
      if (!invoice) {
        if (user) clearDraft(draftKey(user.id, null))
        toast.success(`Invoice ${saved.invoice_number} created`)
        navigate(`/invoices/${saved.id}`, { replace: true })
      } else if (mode === 'manual') {
        toast.success('Invoice saved')
      }
      return saved
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setConflict(true)
        return 'conflict'
      } else if (error instanceof ApiError && error.isValidation) {
        const known = new Set(Object.keys(invoiceFormSchema.shape))
        let unmatched: string | null = null
        for (const [key, messages] of Object.entries(error.errors)) {
          if (known.has(key.split('.')[0])) setError(key as Path<InvoiceFormValues>, { message: messages[0] }, { shouldFocus: mode === 'manual' })
          else unmatched ??= messages[0]
        }
        setFormError(unmatched ?? 'Some fields need attention.')
        if (mode === 'manual' && Object.keys(error.errors).some((key) => !key.startsWith('layout_config'))) setView('details')
      } else if (mode === 'manual') {
        toast.error(errorMessage(error))
      }
      return null
    }
  }

  const submit = handleSubmit(async (values) => {
    await persist(values, 'manual')
  })

  // Autosave existing invoices once the content is complete enough to save. New invoices are created by hand,
  // since creating one uses up an invoice number.
  const autosave = useAutosave({
    enabled: invoice !== null && recoverable === null,
    dirty: formState.isDirty,
    signature,
    save: async (): Promise<SaveOutcome> => {
      const values = getValues()
      if (!invoiceFormSchema.safeParse(values).success) return 'invalid'
      const saved = await persist(values, 'auto')
      return saved === 'conflict' ? 'conflict' : saved ? 'saved' : 'failed'
    },
  })
  const status = conflict ? 'conflict' : autosave.status

  // After a conflict: show the version saved elsewhere, and offer the edits made here as a draft to restore on top.
  const loadLatest = async () => {
    const mine = getValues()
    const latest = await onReload()
    if (!latest) return
    reset(toFormValues(latest))
    setConflict(false)
    setRecoverable({ values: mine, savedAt: new Date().toISOString(), baseLockVersion: invoice?.lock_version ?? null })
    autosave.resume()
  }

  // PDFs and duplicates are made from the saved invoice, so pending changes are saved first.
  const pdf = useInvoicePdf()
  const [duplicating, setDuplicating] = useState(false)
  const [recurringSource, setRecurringSource] = useState<RecurringSource | null>(null)
  const [emailingId, setEmailingId] = useState<number | null>(null)
  const [emailPreparing, setEmailPreparing] = useState(false)
  const [activityOpen, setActivityOpen] = useState(false)
  // Emailing or scheduling an email changes the status in the background; show that in the status field without
  // counting it as an edit.
  useEffect(() => {
    const shown = getValues('status')
    if ((invoice?.status === 'sent' || invoice?.status === 'scheduled') && (shown === 'draft' || shown === 'finalized')) resetField('status', { defaultValue: invoice.status })
  }, [invoice?.status, getValues, resetField])
  const templateIdValue = useWatch({ control, name: 'template_id' })
  const savedInvoiceId = async (): Promise<number | null> => {
    if (!invoice) return null
    if (!formState.isDirty) return invoice.id
    let savedId: number | null = null
    await handleSubmit(async (values) => {
      const saved = await persist(values, 'manual')
      savedId = saved && saved !== 'conflict' ? saved.id : null
    })()
    return savedId
  }

  // Ctrl/Cmd+S saves; leaving with unsaved changes asks first.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void submit()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [submit])

  useEffect(() => {
    if (!formState.isDirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [formState.isDirty])

  return (
    <FormProvider {...form}>
      <form onSubmit={submit} noValidate className="w-full space-y-4">
        <div className="sticky -top-4 z-10 -mx-4 flex flex-wrap items-center gap-3 border-b border-border bg-canvas/95 px-4 py-3 backdrop-blur md:-top-6 md:-mx-6 md:px-6">
          <Button size="icon" variant="ghost" asChild>
            <Link to="/invoices" aria-label="Back to invoices" title="Back to invoices">
              <ArrowLeft />
            </Link>
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="flex flex-wrap items-center gap-2 text-headline-md">
              <span className="truncate font-mono">{invoice?.invoice_number ?? 'New invoice'}</span>
              {invoice?.name && <span className="truncate text-body-md font-normal text-text-muted">{invoice.name}</span>}
              {invoice && invoice.status !== 'draft' && <Badge tone={STATUS_TONE[invoice.status]}>{STATUS_LABEL[invoice.status]}</Badge>}
            </h1>
            <p className="flex flex-wrap items-center gap-x-1.5 text-body-sm text-text-muted">
              <SaveIndicator status={status} isNew={!invoice} onRetry={autosave.retry} />
              <span aria-hidden>·</span>
              <span>Total {formatMoney(result.totals.grand_total, currency, decimalPlaces, formatting)}</span>
            </p>
          </div>
          <Segmented
            value={view}
            onChange={setView}
            options={[
              { value: 'details', label: 'Details', icon: <ListChecks /> },
              { value: 'design', label: 'Design', icon: <LayoutTemplate /> },
            ]}
          />
          {invoice && (
            <div className="flex items-center gap-1">
              <Tooltip content={formState.isDirty ? 'Saves your changes, then shows the PDF' : 'Preview the PDF'}>
                <Button loading={pdf.busy === 'preview'} disabled={pdf.busy !== null} onClick={() => void pdf.run('preview', savedInvoiceId, invoice.invoice_number)}>
                  <FileText aria-hidden />
                  <span className="max-sm:sr-only">PDF</span>
                </Button>
              </Tooltip>
              <Tooltip content="Download PDF">
                <Button size="icon" aria-label="Download PDF" loading={pdf.busy === 'download'} disabled={pdf.busy !== null} onClick={() => void pdf.run('download', savedInvoiceId, invoice.invoice_number)}>
                  <Download />
                </Button>
              </Tooltip>
              <Tooltip content={formState.isDirty ? 'Saves your changes, then opens the email' : 'Email the invoice'}>
                <Button
                  loading={emailPreparing}
                  onClick={async () => {
                    setEmailPreparing(true)
                    try {
                      const id = await savedInvoiceId()
                      if (id !== null) setEmailingId(id)
                    } finally {
                      setEmailPreparing(false)
                    }
                  }}
                >
                  <Mail aria-hidden />
                  <span className="max-sm:sr-only">Email</span>
                </Button>
              </Tooltip>
              <Tooltip content="Activity and emails">
                <Button size="icon" aria-label="Activity" onClick={() => setActivityOpen(true)}>
                  <Activity />
                </Button>
              </Tooltip>
              <Tooltip content="Duplicate">
                <Button size="icon" aria-label="Duplicate invoice" onClick={() => setDuplicating(true)}>
                  <Copy />
                </Button>
              </Tooltip>
              <Tooltip content="Make recurring">
                <Button
                  size="icon"
                  aria-label="Make recurring"
                  onClick={async () => {
                    // The recurring invoice copies the saved invoice, so pending changes are saved first.
                    const id = await savedInvoiceId()
                    if (id !== null) setRecurringSource({ id, invoice_number: invoice.invoice_number, label: invoice.name || invoice.recipient_details?.name || invoice.invoice_number })
                  }}
                >
                  <CalendarSync />
                </Button>
              </Tooltip>
              <Tooltip content="Print">
                <Button size="icon" aria-label="Print" loading={pdf.busy === 'print'} disabled={pdf.busy !== null} onClick={() => void pdf.run('print', savedInvoiceId, invoice.invoice_number)}>
                  <Printer />
                </Button>
              </Tooltip>
            </div>
          )}
          <Button type="submit" variant="primary" loading={save.isPending} disabled={!!invoice && !formState.isDirty}>
            <Save aria-hidden />
            {invoice ? 'Save' : 'Create invoice'}
          </Button>
        </div>

        {recoverable && (
          <InlineAlert tone="info">
            <span className="flex flex-wrap items-center gap-2">
              <History className="size-4" aria-hidden />
              <span>
                You have unsaved changes from {timeAgo(recoverable.savedAt)} that were not saved.
                {invoice && recoverable.baseLockVersion !== null && recoverable.baseLockVersion !== invoice.lock_version && ' The invoice has been saved since then; restoring and saving will replace that version.'}
              </span>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  reset(recoverable.values, { keepDefaultValues: true })
                  setRecoverable(null)
                  toast.success('Unsaved changes restored')
                }}
              >
                Restore
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  if (draftSlot) clearDraft(draftSlot)
                  setRecoverable(null)
                }}
              >
                Discard
              </Button>
            </span>
          </InlineAlert>
        )}
        {conflict && (
          <InlineAlert tone="warning">
            <span className="flex flex-wrap items-center gap-2">
              This invoice was changed somewhere else since you opened it, so your changes were not saved. They are kept in this browser.
              <Button
                size="sm"
                onClick={() => void loadLatest()}
              >
                Load the latest version
              </Button>
            </span>
          </InlineAlert>
        )}
        {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}

        {view === 'design' && documentData ? (
          <Designer
            layout={layout}
            data={documentData}
            onChange={setLayout}
            history={history}
            onEditDetails={() => setView('details')}
            onInlineText={onInlineText}
            inlineValue={inlineValue}
            templateId={templateIdValue}
            onTemplateApplied={(template) => {
              setValue('template_id', template.id, { shouldDirty: true })
              toast.success(`Applied “${template.name}”. Your content is unchanged.`)
            }}
          />
        ) : (
          <>
            <DetailsSection numberPreview={numberPreview} numberIsManual={invoice?.number_is_manual ?? false} savedStatus={invoice?.status ?? null} />
            <PartiesSection isNew={!invoice} />
            <LineItemsEditor lines={result.lines} currency={currency} places={decimalPlaces} formatting={formatting} defaultTaxRate={defaultTaxRate} />
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
              <AdjustmentsSection />
              <div className="lg:sticky lg:top-20">
                <TotalsCard
                  result={result}
                  currency={currency}
                  places={decimalPlaces}
                  formatting={formatting}
                  labels={totalsBlock?.props ?? {}}
                  onRename={totalsBlock ? (key, value) => setLayout(updateElement(layout, totalsBlock.id, { props: { [key]: value } })) : undefined}
                />
              </div>
            </div>
            <ContentSection />
            <Section title="Display" meta="How amounts and dates appear on this invoice">
              <Controller control={control} name="formatting" render={({ field }) => <FormattingFields value={field.value} onChange={field.onChange} currency={currency} places={decimalPlaces} />} />
            </Section>
          </>
        )}
      </form>
      {pdf.dialog}
      {invoice && <SendInvoiceDialog invoiceId={emailingId} invoiceNumber={invoice.invoice_number} onClose={() => setEmailingId(null)} />}
      {invoice && <InvoiceActivityDrawer invoiceId={invoice.id} open={activityOpen} onOpenChange={setActivityOpen} />}
      <MakeRecurringDialog open={recurringSource !== null} source={recurringSource} onClose={() => setRecurringSource(null)} />
      {invoice && (
        <DuplicateInvoiceDialog
          open={duplicating}
          onOpenChange={setDuplicating}
          invoiceNumber={invoice.invoice_number}
          prepare={savedInvoiceId}
          note={formState.isDirty ? 'Your unsaved changes will be saved first, so the copy includes them.' : undefined}
          onDuplicated={(copy) => {
            toast.success(`Duplicated as ${copy.invoice_number}. ${invoice.invoice_number} is unchanged.`)
            navigate(`/invoices/${copy.id}`)
          }}
        />
      )}
    </FormProvider>
  )
}
