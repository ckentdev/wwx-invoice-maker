import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, FilePlus2, FileText, Save, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, Stat } from '@/components/ui/card'
import { EmptyState, ErrorState, InlineAlert, PageLoader, SkeletonRows } from '@/components/ui/feedback'
import { Pagination } from '@/components/ui/table'
import { useContact, useContactInvoices, useCreateContact, useDeleteContact, useUpdateContact } from '@/features/contacts/api'
import { ContactFormFields } from '@/features/contacts/ContactFormFields'
import { applyContactErrors, contactSchema, emptyContact, toContactInput, toContactValues, type ContactFormValues } from '@/features/contacts/form'
import type { Contact } from '@/features/contacts/types'
import { ApiError } from '@/lib/api'
import { formatInvoiceDate, formatMoney } from '@/lib/format'
import { DeleteContactDialog } from './ContactsPage'

/** Add a contact (/contacts/new) or view and edit one (/contacts/:id), with the invoices addressed to it. */
export function ContactPage() {
  const { id } = useParams()
  const contactId = id === undefined || id === 'new' ? null : Number(id)
  const contact = useContact(Number.isInteger(contactId) ? contactId : null)

  if (contactId !== null && !Number.isInteger(contactId)) return <ErrorState error={new ApiError(404, 'Not found')} />
  if (contactId !== null && contact.isPending) return <PageLoader />
  if (contactId !== null && contact.isError) return <ErrorState error={contact.error} onRetry={() => void contact.refetch()} />
  return <ContactEditor key={contactId ?? 'new'} contact={contact.data ?? null} />
}

function ContactEditor({ contact }: { contact: Contact | null }) {
  const navigate = useNavigate()
  const create = useCreateContact()
  const update = useUpdateContact()
  const remove = useDeleteContact()
  const [formError, setFormError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const form = useForm<ContactFormValues>({ resolver: zodResolver(contactSchema), defaultValues: contact ? toContactValues(contact) : emptyContact() })
  const { handleSubmit, reset, setError, formState } = form

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      if (contact) {
        const saved = await update.mutateAsync({ id: contact.id, input: toContactInput(values) })
        reset(toContactValues(saved))
        toast.success('Contact saved', { description: contact.invoices_count ? 'Existing invoices keep the details they were created with.' : undefined })
      } else {
        const saved = await create.mutateAsync(toContactInput(values))
        reset(toContactValues(saved))
        toast.success(`${saved.display_name} added to your contacts`)
        navigate(`/contacts/${saved.id}`, { replace: true })
      }
    } catch (error) {
      setFormError(applyContactErrors(error, setError))
    }
  })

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
            <Link to="/contacts" aria-label="Back to contacts" title="Back to contacts">
              <ArrowLeft />
            </Link>
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-headline-md">{contact?.display_name ?? 'New contact'}</h1>
            <p className="text-body-sm text-text-muted">{formState.isDirty ? 'Unsaved changes' : contact ? `Updated ${formatInvoiceDate(contact.updated_at.slice(0, 10), null)}` : 'Not saved yet'}</p>
          </div>
          {contact && (
            <>
              <Button onClick={() => navigate(`/invoices/new?contact=${contact.id}`)}>
                <FilePlus2 aria-hidden />
                New invoice
              </Button>
              <Button variant="ghost" onClick={() => setDeleting(true)}>
                <Trash2 aria-hidden />
                Delete
              </Button>
            </>
          )}
          <Button type="submit" variant="primary" loading={create.isPending || update.isPending} disabled={!!contact && !formState.isDirty}>
            <Save aria-hidden />
            {contact ? 'Save' : 'Add contact'}
          </Button>
        </div>

        {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <Card>
            <CardHeader title="Details" />
            <div className="p-4">
              <ContactFormFields contactId={contact?.id ?? null} />
            </div>
          </Card>
          {contact && <ContactInvoices contact={contact} />}
        </div>
      </form>
      <DeleteContactDialog contact={deleting ? contact : null} onClose={() => setDeleting(false)} remove={remove} onDeleted={() => navigate('/contacts', { replace: true })} />
    </FormProvider>
  )
}

function ContactInvoices({ contact }: { contact: Contact }) {
  const [page, setPage] = useState(1)
  const invoices = useContactInvoices(contact.id, page)
  const rows = invoices.data?.data ?? []
  const meta = invoices.data?.meta

  return (
    <Card className="lg:sticky lg:top-20">
      <CardHeader title="Invoices" />
      <div className="grid grid-cols-2 gap-3 border-b border-border p-4">
        <Stat label="Invoices" value={contact.invoices_count ?? 0} />
        <Stat label="Last invoice" value={contact.last_invoice_date ? formatInvoiceDate(contact.last_invoice_date, null) : '—'} />
      </div>
      {invoices.isPending ? (
        <SkeletonRows rows={3} className="p-4" />
      ) : invoices.isError ? (
        <ErrorState error={invoices.error} onRetry={() => void invoices.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState icon={FileText} title="No invoices yet" hint="Invoices you address to this contact appear here." />
      ) : (
        <>
          <ul className="divide-y divide-border">
            {rows.map((invoice) => (
              <li key={invoice.id}>
                <Link to={`/invoices/${invoice.id}`} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-hover">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-mono text-[13px] font-medium">{invoice.invoice_number}</span>
                      {invoice.status === 'finalized' && <Badge tone="success">Finalized</Badge>}
                    </span>
                    <span className="block truncate text-body-sm text-text-muted">
                      {formatInvoiceDate(invoice.invoice_date, invoice.formatting)}
                      {invoice.name ? ` · ${invoice.name}` : ''}
                    </span>
                  </span>
                  <span className="text-body-md font-medium whitespace-nowrap tabular-nums">{formatMoney(invoice.grand_total, invoice.currency, invoice.decimal_places, invoice.formatting)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && meta.last_page > 1 && <Pagination page={meta.current_page} lastPage={meta.last_page} from={meta.from} to={meta.to} total={meta.total} onPage={setPage} />}
        </>
      )}
    </Card>
  )
}
