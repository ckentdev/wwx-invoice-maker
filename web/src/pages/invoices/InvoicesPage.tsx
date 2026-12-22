import { Copy, Download, Eye, FilePlus2, FileText, Mail, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/dialog'
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/feedback'
import { SearchInput } from '@/components/ui/form'
import { Tooltip } from '@/components/ui/menu'
import { Pagination, SortableTH, Table, TBody, TD, TH, THead, TR } from '@/components/ui/table'
import { useDeleteInvoice, useInvoices } from '@/features/invoices/api'
import { DuplicateInvoiceDialog } from '@/features/invoices/DuplicateInvoiceDialog'
import { useInvoicePdf } from '@/features/invoices/pdf'
import { DeliveryStatusBadge } from '@/features/email/DeliveryStatus'
import { SendInvoiceDialog } from '@/features/email/SendInvoiceDialog'
import { STATUS_LABEL, STATUS_TONE } from '@/features/invoices/status'
import type { InvoiceStatus, InvoiceSummary } from '@/features/invoices/types'
import { errorMessage } from '@/lib/api'
import { formatInvoiceDate, formatMoney } from '@/lib/format'
import { timeAgo } from '@/lib/utils'

const PER_PAGE = 15

const TITLES: Partial<Record<InvoiceStatus, { title: string; intro: string; empty: string }>> = {
  draft: { title: 'Drafts', intro: 'Invoices still being prepared.', empty: 'No drafts. New invoices start here until you finalize or send them.' },
  scheduled: { title: 'Scheduled', intro: 'Invoices with an email waiting to go out at a set time.', empty: 'Nothing scheduled. Choose “Schedule” when emailing an invoice to send it later.' },
  sent: { title: 'Sent invoices', intro: 'Invoices that have been emailed to your clients.', empty: 'No sent invoices yet. Use “Email” on an invoice to send it.' },
}

/** All invoices, or (with `status`) the drafts, scheduled or sent ones. */
export function InvoicesPage({ status }: { status?: InvoiceStatus } = {}) {
  const heading = status ? TITLES[status] : undefined
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const sort = params.get('sort') ?? '-updated'
  const page = Math.max(1, Number(params.get('page')) || 1)
  const [search, setSearch] = useState(q)
  const [deleting, setDeleting] = useState<InvoiceSummary | null>(null)
  const [duplicating, setDuplicating] = useState<InvoiceSummary | null>(null)
  const [emailing, setEmailing] = useState<InvoiceSummary | null>(null)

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

  const invoices = useInvoices({ q, sort, page, perPage: PER_PAGE, status })
  const remove = useDeleteInvoice()
  const pdf = useInvoicePdf()
  const rows = invoices.data?.data ?? []
  const meta = invoices.data?.meta

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-headline-lg">{heading?.title ?? 'Invoices'}</h1>
          <p className="mt-1 text-body-md text-text-muted">{heading?.intro ?? 'Create, edit and keep track of every invoice you send.'}</p>
        </div>
        <Button variant="primary" asChild>
          <Link to="/invoices/new">
            <FilePlus2 aria-hidden />
            Create invoice
          </Link>
        </Button>
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <SearchInput value={search} onChange={setSearch} placeholder="Search number, name or client" className="w-full max-w-sm" />
        </div>

        {invoices.isPending ? (
          <SkeletonRows rows={6} className="p-4" />
        ) : invoices.isError ? (
          <ErrorState error={invoices.error} onRetry={() => void invoices.refetch()} />
        ) : rows.length === 0 ? (
          q ? (
            <EmptyState icon={FileText} title="No matching invoices" hint={`Nothing matches “${q}”. Try another number, name or client.`} />
          ) : (
            <EmptyState
              icon={FileText}
              title={heading ? `No ${heading.title.toLowerCase()}` : 'No invoices yet'}
              hint={heading?.empty ?? 'Your invoices will appear here once you create the first one.'}
              action={
                <Button variant="primary" asChild>
                  <Link to="/invoices/new">
                    <FilePlus2 aria-hidden />
                    Create invoice
                  </Link>
                </Button>
              }
            />
          )
        ) : (
          <>
            <Table>
              <THead>
                <SortableTH field="invoice_number" sort={sort} onSort={(next) => update({ sort: next, page: null })}>
                  Number
                </SortableTH>
                <SortableTH field="name" sort={sort} onSort={(next) => update({ sort: next, page: null })}>
                  Name
                </SortableTH>
                <SortableTH field="client" sort={sort} onSort={(next) => update({ sort: next, page: null })}>
                  Client
                </SortableTH>
                <SortableTH field="invoice_date" sort={sort} onSort={(next) => update({ sort: next, page: null })}>
                  Date
                </SortableTH>
                <SortableTH field="due_date" sort={sort} onSort={(next) => update({ sort: next, page: null })} className="max-md:hidden">
                  Due
                </SortableTH>
                <SortableTH field="total" sort={sort} onSort={(next) => update({ sort: next, page: null })} className="text-right" align="right">
                  Total
                </SortableTH>
                <SortableTH field="updated" sort={sort} onSort={(next) => update({ sort: next, page: null })} className="max-md:hidden">
                  Updated
                </SortableTH>
                <TH className="w-48 text-right">
                  <span className="sr-only">Actions</span>
                </TH>
              </THead>
              <TBody>
                {rows.map((invoice) => (
                  <TR key={invoice.id} className="cursor-pointer" onClick={() => navigate(`/invoices/${invoice.id}`)}>
                    <TD>
                      <span className="flex items-center gap-2">
                        <Link to={`/invoices/${invoice.id}`} onClick={(event) => event.stopPropagation()} className="font-mono text-[13px] font-medium hover:text-primary hover:underline">
                          {invoice.invoice_number}
                        </Link>
                        {invoice.status !== 'draft' && <Badge tone={STATUS_TONE[invoice.status]}>{STATUS_LABEL[invoice.status]}</Badge>}
                        {/* The latest email's own status; shown when it needs attention or is still on its way. */}
                        {invoice.latest_email && ['queued', 'sending', 'failed'].includes(invoice.latest_email.status) && (
                          <Tooltip content={`Email to ${invoice.latest_email.recipient_email}`}>
                            <span>
                              <DeliveryStatusBadge status={invoice.latest_email.status} />
                            </span>
                          </Tooltip>
                        )}
                      </span>
                    </TD>
                    <TD className="max-w-64 truncate">{invoice.name || <span className="text-text-muted">—</span>}</TD>
                    <TD className="max-w-56 truncate">{invoice.client_name || <span className="text-text-muted">No client</span>}</TD>
                    <TD className="whitespace-nowrap">{formatInvoiceDate(invoice.invoice_date, invoice.formatting)}</TD>
                    <TD className="whitespace-nowrap max-md:hidden">{formatInvoiceDate(invoice.due_date, invoice.formatting)}</TD>
                    <TD className="text-right font-medium whitespace-nowrap tabular-nums">{formatMoney(invoice.grand_total, invoice.currency, invoice.decimal_places, invoice.formatting)}</TD>
                    <TD className="whitespace-nowrap text-text-muted max-md:hidden">{timeAgo(invoice.updated_at)}</TD>
                    <TD className="text-right" onClick={(event) => event.stopPropagation()}>
                      <span className="inline-flex gap-0.5 opacity-100 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
                        <Tooltip content="Preview PDF">
                          <Button size="icon" variant="ghost" aria-label={`Preview ${invoice.invoice_number} PDF`} disabled={pdf.busy !== null} onClick={() => void pdf.run('preview', () => invoice.id, invoice.invoice_number)}>
                            <Eye />
                          </Button>
                        </Tooltip>
                        <Tooltip content="Download PDF">
                          <Button size="icon" variant="ghost" aria-label={`Download ${invoice.invoice_number} PDF`} disabled={pdf.busy !== null} onClick={() => void pdf.run('download', () => invoice.id, invoice.invoice_number)}>
                            <Download />
                          </Button>
                        </Tooltip>
                        <Tooltip content="Open">
                          <Button size="icon" variant="ghost" aria-label={`Open ${invoice.invoice_number}`} onClick={() => navigate(`/invoices/${invoice.id}`)}>
                            <Pencil />
                          </Button>
                        </Tooltip>
                        <Tooltip content="Email">
                          <Button size="icon" variant="ghost" aria-label={`Email ${invoice.invoice_number}`} disabled={invoice.status === 'canceled'} onClick={() => setEmailing(invoice)}>
                            <Mail />
                          </Button>
                        </Tooltip>
                        <Tooltip content="Duplicate">
                          <Button size="icon" variant="ghost" aria-label={`Duplicate ${invoice.invoice_number}`} onClick={() => setDuplicating(invoice)}>
                            <Copy />
                          </Button>
                        </Tooltip>
                        <Tooltip content="Delete">
                          <Button size="icon" variant="ghost" aria-label={`Delete ${invoice.invoice_number}`} onClick={() => setDeleting(invoice)}>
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

      {pdf.dialog}
      <SendInvoiceDialog invoiceId={emailing?.id ?? null} invoiceNumber={emailing?.invoice_number ?? ''} onClose={() => setEmailing(null)} />
      {duplicating && (
        <DuplicateInvoiceDialog
          open
          onOpenChange={(open) => !open && setDuplicating(null)}
          invoiceNumber={duplicating.invoice_number}
          prepare={() => duplicating.id}
          onDuplicated={(copy) =>
            toast.success(`Duplicated as ${copy.invoice_number}`, {
              description: `${duplicating.invoice_number} is unchanged.`,
              action: { label: 'Open', onClick: () => navigate(`/invoices/${copy.id}`) },
            })
          }
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete invoice?"
        description={
          <>
            <strong className="font-medium text-text">{deleting?.invoice_number}</strong> will be removed from your list. Its number stays reserved so it is never reused.
          </>
        }
        confirmLabel="Delete invoice"
        loading={remove.isPending}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => {
              toast.success(`${deleting.invoice_number} deleted`)
              setDeleting(null)
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      />
    </div>
  )
}
