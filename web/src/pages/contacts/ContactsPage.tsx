import { FilePlus2, Pencil, Trash2, Upload, UserPlus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/dialog'
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/feedback'
import { SearchInput } from '@/components/ui/form'
import { Tooltip } from '@/components/ui/menu'
import { Pagination, SortableTH, Table, TBody, TD, TH, THead, TR } from '@/components/ui/table'
import { useContacts, useDeleteContact } from '@/features/contacts/api'
import { ImportContactsDialog } from '@/features/contacts/ImportContactsDialog'
import type { Contact } from '@/features/contacts/types'
import { errorMessage } from '@/lib/api'
import { formatInvoiceDate } from '@/lib/format'

const PER_PAGE = 20

export function ContactsPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const sort = params.get('sort') ?? 'name'
  const page = Math.max(1, Number(params.get('page')) || 1)
  const [search, setSearch] = useState(q)
  const [deleting, setDeleting] = useState<Contact | null>(null)
  const [importing, setImporting] = useState(false)

  const update = (next: Record<string, string | null>) =>
    setParams(
      (current) => {
        const merged = new URLSearchParams(current)
        for (const [key, value] of Object.entries(next)) {
          if (value === null || value === '') merged.delete(key)
          else merged.set(key, value)
        }
        return merged
      },
      { replace: true },
    )

  // Search as the user types, without a request per keystroke.
  useEffect(() => {
    if (search === q) return
    const timer = window.setTimeout(() => update({ q: search.trim(), page: null }), 300)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- update only reads the latest params
  }, [search, q])

  const contacts = useContacts({ q, sort, page, perPage: PER_PAGE })
  const remove = useDeleteContact()
  const rows = contacts.data?.data ?? []
  const meta = contacts.data?.meta
  const sortBy = (next: string) => update({ sort: next, page: null })

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-headline-lg">Contacts</h1>
          <p className="mt-1 text-body-md text-text-muted">The people and companies you invoice. Picking one on an invoice copies their details into it.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setImporting(true)}>
            <Upload aria-hidden />
            Import CSV
          </Button>
          <Button variant="primary" asChild>
            <Link to="/contacts/new">
              <UserPlus aria-hidden />
              Add contact
            </Link>
          </Button>
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <SearchInput value={search} onChange={setSearch} placeholder="Search name, company or email" className="w-full max-w-sm" />
        </div>

        {contacts.isPending ? (
          <SkeletonRows rows={6} className="p-4" />
        ) : contacts.isError ? (
          <ErrorState error={contacts.error} onRetry={() => void contacts.refetch()} />
        ) : rows.length === 0 ? (
          q ? (
            <EmptyState icon={Users} title="No matching contacts" hint={`Nothing matches “${q}”. Try another name, company or email.`} />
          ) : (
            <EmptyState
              icon={Users}
              title="No contacts yet"
              hint="Add the people and companies you invoice, or import them from a CSV file."
              action={
                <Button variant="primary" asChild>
                  <Link to="/contacts/new">
                    <UserPlus aria-hidden />
                    Add contact
                  </Link>
                </Button>
              }
            />
          )
        ) : (
          <>
            <Table>
              <THead>
                <SortableTH field="name" sort={sort} onSort={sortBy}>
                  Name
                </SortableTH>
                <SortableTH field="company" sort={sort} onSort={sortBy} className="max-md:hidden">
                  Company
                </SortableTH>
                <SortableTH field="email" sort={sort} onSort={sortBy}>
                  Email
                </SortableTH>
                <TH className="max-lg:hidden">Phone</TH>
                <SortableTH field="invoices" sort={sort} onSort={sortBy} className="text-right" align="right">
                  Invoices
                </SortableTH>
                <SortableTH field="last_invoice" sort={sort} onSort={sortBy} className="max-md:hidden">
                  Last invoice
                </SortableTH>
                <TH className="w-36 text-right">
                  <span className="sr-only">Actions</span>
                </TH>
              </THead>
              <TBody>
                {rows.map((contact) => (
                  <TR key={contact.id} className="cursor-pointer" onClick={() => navigate(`/contacts/${contact.id}`)}>
                    <TD className="max-w-56 truncate">
                      <Link to={`/contacts/${contact.id}`} onClick={(event) => event.stopPropagation()} className="font-medium hover:text-primary hover:underline">
                        {contact.display_name}
                      </Link>
                    </TD>
                    <TD className="max-w-48 truncate max-md:hidden">{contact.company_name ?? <span className="text-text-muted">—</span>}</TD>
                    <TD className="max-w-56 truncate">{contact.primary_email ?? <span className="text-text-muted">No email</span>}</TD>
                    <TD className="whitespace-nowrap max-lg:hidden">{contact.phone ?? <span className="text-text-muted">—</span>}</TD>
                    <TD className="text-right tabular-nums">{contact.invoices_count ?? 0}</TD>
                    <TD className="whitespace-nowrap max-md:hidden">{contact.last_invoice_date ? formatInvoiceDate(contact.last_invoice_date, null) : <span className="text-text-muted">—</span>}</TD>
                    <TD className="text-right" onClick={(event) => event.stopPropagation()}>
                      <span className="inline-flex gap-0.5 opacity-100 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
                        <Tooltip content="New invoice">
                          <Button size="icon" variant="ghost" aria-label={`New invoice for ${contact.display_name}`} onClick={() => navigate(`/invoices/new?contact=${contact.id}`)}>
                            <FilePlus2 />
                          </Button>
                        </Tooltip>
                        <Tooltip content="Edit">
                          <Button size="icon" variant="ghost" aria-label={`Edit ${contact.display_name}`} onClick={() => navigate(`/contacts/${contact.id}`)}>
                            <Pencil />
                          </Button>
                        </Tooltip>
                        <Tooltip content="Delete">
                          <Button size="icon" variant="ghost" aria-label={`Delete ${contact.display_name}`} onClick={() => setDeleting(contact)}>
                            <Trash2 />
                          </Button>
                        </Tooltip>
                      </span>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            {meta && <Pagination page={meta.current_page} lastPage={meta.last_page} from={meta.from} to={meta.to} total={meta.total} onPage={(next) => update({ page: String(next) })} />}
          </>
        )}
      </Card>

      <ImportContactsDialog open={importing} onOpenChange={setImporting} />
      <DeleteContactDialog contact={deleting} onClose={() => setDeleting(null)} remove={remove} />
    </div>
  )
}

export function DeleteContactDialog({ contact, onClose, remove, onDeleted }: { contact: Contact | null; onClose: () => void; remove: ReturnType<typeof useDeleteContact>; onDeleted?: () => void }) {
  return (
    <ConfirmDialog
      open={contact !== null}
      onOpenChange={(open) => !open && onClose()}
      title="Delete contact?"
      description={
        <>
          <strong className="font-medium text-text">{contact?.display_name}</strong> will be removed from your contacts. Invoices already addressed to them keep their details.
        </>
      }
      confirmLabel="Delete contact"
      loading={remove.isPending}
      onConfirm={() =>
        contact &&
        remove.mutate(contact.id, {
          onSuccess: () => {
            toast.success(`${contact.display_name} deleted`)
            onClose()
            onDeleted?.()
          },
          onError: (error) => toast.error(errorMessage(error)),
        })
      }
    />
  )
}
