import { ArrowLeft, Ban, CalendarSync, Copy, Pause, Play, Plus, RefreshCw, RotateCcw, Trash2, UserRound, X, Zap } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/dialog'
import { EmptyState, ErrorState, InlineAlert, PageLoader, SkeletonRows } from '@/components/ui/feedback'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Pagination, Table, TBody, TD, TH, THead, TR } from '@/components/ui/table'
import { ContactPicker } from '@/features/contacts/ContactPicker'
import { DeliveryStatusBadge } from '@/features/email/DeliveryStatus'
import { useDeleteRecurringRule, useRecurringRule, useRecurringRuns, useRetryRun, useRuleAction, useRunNow, useSaveRecurringRule } from '@/features/recurring/api'
import { deliveryInput, deliveryMode, DeliveryModeField, type DeliveryMode } from '@/features/recurring/DeliveryModeField'
import { RuleStatusBadge, RunStatusBadge } from '@/features/recurring/RecurringStatus'
import { formatRunTime, scheduleErrors, scheduleFromRule, toScheduleInput, type ScheduleState } from '@/features/recurring/schedule'
import { ScheduleFields } from '@/features/recurring/ScheduleFields'
import type { RecurringItem, RecurringRule } from '@/features/recurring/types'
import type { RecipientDetails } from '@/features/invoices/types'
import { ApiError, errorMessage } from '@/lib/api'
import { CURRENCIES } from '@/lib/currencies'
import { formatMoney } from '@/lib/format'

export function RecurringInvoicePage() {
  const id = Number(useParams().id)
  const rule = useRecurringRule(Number.isInteger(id) && id > 0 ? id : null)

  if (rule.isPending) return <PageLoader />
  if (rule.isError) {
    return (
      <div className="w-full space-y-4">
        <BackLink />
        <Card>
          {rule.error instanceof ApiError && rule.error.status === 404 ? (
            <EmptyState icon={CalendarSync} title="Recurring invoice not found" hint="It may have been deleted." />
          ) : (
            <ErrorState error={rule.error} onRetry={() => void rule.refetch()} />
          )}
        </Card>
      </div>
    )
  }
  // Background runs refresh the rule (status, next run); the form keeps its edits and resets only after a save.
  return <RuleEditor key={rule.data.id} rule={rule.data} />
}

function BackLink() {
  return (
    <Link to="/automations/recurring" className="inline-flex items-center gap-1 text-body-sm text-text-muted hover:text-text">
      <ArrowLeft className="size-4" aria-hidden />
      Recurring invoices
    </Link>
  )
}

interface FormState {
  name: string
  schedule: ScheduleState
  delivery: DeliveryMode
  contact: { id: number; display_name: string } | null
  refresh_recipient: boolean
  recipient: RecipientDetails
  currency: string
  payment_terms: string
  due_days: string
  notes: string
  items: RecurringItem[]
}

function initialState(rule: RecurringRule): FormState {
  return {
    name: rule.name,
    schedule: scheduleFromRule(rule),
    delivery: deliveryMode(rule),
    contact: rule.contact && !rule.contact.deleted ? { id: rule.contact.id, display_name: rule.contact.display_name } : null,
    refresh_recipient: false,
    recipient: { ...rule.invoice.recipient_details },
    currency: rule.invoice.currency ?? 'USD',
    payment_terms: rule.invoice.payment_terms ?? '',
    due_days: rule.invoice.due_days === null ? '' : String(rule.invoice.due_days),
    notes: rule.invoice.notes ?? '',
    items: rule.invoice.items.map((item) => ({ ...item })),
  }
}

const BLANK_ITEM: RecurringItem = { item_code: null, description: '', quantity: '1', unit: null, unit_price: '0', discount_type: null, discount_value: null, tax_rate: null }

function RuleEditor({ rule }: { rule: RecurringRule }) {
  const navigate = useNavigate()
  const [initial, setInitial] = useState(() => initialState(rule))
  const [form, setForm] = useState(initial)
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<'cancel' | 'delete' | null>(null)
  const [pickingContact, setPickingContact] = useState(false)
  const save = useSaveRecurringRule()
  const action = useRuleAction()
  const runNow = useRunNow()
  const remove = useDeleteRecurringRule()
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  const ended = rule.status === 'completed' || rule.status === 'canceled'
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }))
  const setItem = (index: number, patch: Partial<RecurringItem>) => set('items', form.items.map((item, at) => (at === index ? { ...item, ...patch } : item)))

  const submit = () => {
    const next: Partial<Record<string, string>> = { ...scheduleErrors(form.schedule) }
    if (!form.name.trim()) next.name = 'Give it a name.'
    if (form.due_days !== '' && !/^\d+$/.test(form.due_days)) next['invoice.due_days'] = 'Use a whole number of days.'
    if (form.items.length === 0) next['invoice.items'] = 'Add at least one line item.'
    form.items.forEach((item, index) => {
      if (!item.description.trim()) next[`invoice.items.${index}.description`] = 'Describe this line.'
    })
    setErrors(next)
    if (Object.keys(next).length) {
      setFormError('Some fields need attention.')
      return
    }
    setFormError(null)
    save.mutate(
      {
        id: rule.id,
        input: {
          ...toScheduleInput(form.schedule),
          name: form.name.trim(),
          ...deliveryInput(form.delivery),
          contact_id: form.contact?.id ?? null,
          refresh_recipient: form.refresh_recipient,
          invoice: {
            currency: form.currency,
            payment_terms: form.payment_terms.trim() || null,
            due_days: form.due_days === '' ? null : Number(form.due_days),
            notes: form.notes.trim() || null,
            recipient_details: form.recipient,
            items: form.items,
          },
        },
      },
      {
        onSuccess: (saved) => {
          const fresh = initialState(saved)
          setInitial(fresh)
          setForm(fresh)
          setErrors({})
          toast.success('Recurring invoice saved')
        },
        onError: (error) => {
          if (error instanceof ApiError && error.isValidation) {
            const mapped = Object.fromEntries(Object.entries(error.errors).map(([key, messages]) => [key === 'recurrence_interval' ? 'interval' : key, messages[0]]))
            setErrors(mapped)
            setFormError(Object.values(mapped)[0] ?? 'Some fields need attention.')
          } else {
            setFormError(errorMessage(error))
          }
        },
      },
    )
  }

  const run = (name: 'pause' | 'resume' | 'duplicate') =>
    action.mutate(
      { id: rule.id, action: name },
      {
        onSuccess: (next) => {
          if (name === 'duplicate') {
            toast.success(`“${next.name}” created`, { description: 'The copy is paused; resume it when it is ready.' })
            navigate(`/automations/recurring/${next.id}`)
          } else {
            toast.success(name === 'pause' ? 'Paused: no invoices are made until you resume.' : 'Resumed. Dates missed while paused are skipped.')
          }
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    )

  const generate = () =>
    runNow.mutate(rule.id, {
      onSuccess: () => toast.success('Making the invoice now', { description: 'It is listed under Runs below in a moment.' }),
      onError: (error) => toast.error(errorMessage(error)),
    })

  return (
    <div className="w-full space-y-4 pb-20">
      <BackLink />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-headline-lg">{rule.name}</h1>
            <RuleStatusBadge status={rule.status} />
          </div>
          <p className="mt-1 text-body-md text-text-muted">
            {rule.summary}
            {rule.next_run_at && rule.status === 'active' && <> · next invoice {formatRunTime(rule.next_run_at, rule.timezone)}</>}
            {rule.generated_count > 0 && <> · {rule.generated_count} made so far</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {rule.status === 'active' && (
            <Button onClick={() => run('pause')} disabled={action.isPending}>
              <Pause aria-hidden />
              Pause
            </Button>
          )}
          {rule.status === 'paused' && (
            <Button onClick={() => run('resume')} disabled={action.isPending}>
              <Play aria-hidden />
              Resume
            </Button>
          )}
          {!ended && (
            <Button onClick={generate} loading={runNow.isPending} disabled={dirty}>
              <Zap aria-hidden />
              Make one now
            </Button>
          )}
          <Button onClick={() => run('duplicate')} disabled={action.isPending}>
            <Copy aria-hidden />
            Duplicate
          </Button>
          {!ended && (
            <Button onClick={() => setConfirm('cancel')}>
              <Ban aria-hidden />
              Cancel schedule
            </Button>
          )}
          <Button variant="ghost" aria-label="Delete" onClick={() => setConfirm('delete')}>
            <Trash2 aria-hidden />
          </Button>
        </div>
      </div>

      {ended && <InlineAlert tone="info">This recurring invoice has ended, so no more invoices are made. Duplicate it to start a new schedule with the same content.</InlineAlert>}
      {rule.latest_run?.status === 'failed' && <InlineAlert tone="danger">The last run failed: {rule.latest_run.error_message ?? 'unknown error'}. Fix the content below if needed, then retry it under Runs.</InlineAlert>}
      {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}

      <Card>
        <CardHeader title="Schedule" />
        <CardBody className="space-y-4">
          <Field label="Name" error={errors.name} required hint="For finding it in Automations; not printed.">
            <Input maxLength={120} value={form.name} onChange={(event) => set('name', event.target.value)} />
          </Field>
          <ScheduleFields value={form.schedule} onChange={(schedule) => set('schedule', schedule)} errors={errors} />
          <DeliveryModeField value={form.delivery} onChange={(delivery) => set('delivery', delivery)} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Invoice content"
          meta={rule.invoice.total !== null ? `${formatMoney(rule.invoice.total, rule.invoice.currency ?? 'USD', 2)} each, as saved` : undefined}
          actions={
            rule.source_invoice_id ? (
              <Link to={`/invoices/${rule.source_invoice_id}`} className="text-body-sm text-primary hover:underline">
                Copied from an invoice
              </Link>
            ) : undefined
          }
        />
        <CardBody className="space-y-5">
          <p className="text-body-sm text-text-muted">Each new invoice gets its own number, today’s date and a due date from the days below. Changes here apply to invoices made from now on.</p>

          <section className="space-y-3" aria-label="Client">
            <h3 className="text-label-md">Client</h3>
            <div className="flex flex-wrap items-center gap-2 text-body-md">
              <UserRound className="size-4 text-text-muted" aria-hidden />
              {form.contact ? (
                <>
                  Linked to contact <span className="font-medium">{form.contact.display_name}</span>
                  <Button size="xs" variant="ghost" onClick={() => set('refresh_recipient', !form.refresh_recipient)} aria-pressed={form.refresh_recipient}>
                    <RefreshCw aria-hidden />
                    {form.refresh_recipient ? 'Will update from contact on save' : 'Update details from contact'}
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => setForm((current) => ({ ...current, contact: null, refresh_recipient: false }))}>
                    Unlink
                  </Button>
                </>
              ) : (
                <>
                  <span className="text-text-muted">Not linked to a contact</span>
                  <Button size="xs" variant="ghost" onClick={() => setPickingContact((open) => !open)}>
                    Link a contact
                  </Button>
                </>
              )}
            </div>
            {pickingContact && !form.contact && (
              <div className="max-w-md">
                <ContactPicker
                  autoFocus
                  onSelect={(contact) => {
                    setForm((current) => ({ ...current, contact: { id: contact.id, display_name: contact.display_name }, recipient: { ...contact.recipient }, refresh_recipient: false }))
                    setPickingContact(false)
                  }}
                />
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" error={errors['invoice.recipient_details.name']}>
                <Input value={form.recipient.name ?? ''} disabled={form.refresh_recipient} onChange={(event) => set('recipient', { ...form.recipient, name: event.target.value })} />
              </Field>
              <Field label="Company" error={errors['invoice.recipient_details.company']}>
                <Input value={form.recipient.company ?? ''} disabled={form.refresh_recipient} onChange={(event) => set('recipient', { ...form.recipient, company: event.target.value })} />
              </Field>
              <Field label="Email" error={errors['invoice.recipient_details.email']} hint={form.delivery !== 'draft' ? 'Invoices are emailed here.' : undefined}>
                <Input type="email" value={form.recipient.email ?? ''} disabled={form.refresh_recipient} onChange={(event) => set('recipient', { ...form.recipient, email: event.target.value })} />
              </Field>
              <Field label="Phone" error={errors['invoice.recipient_details.phone']}>
                <Input value={form.recipient.phone ?? ''} disabled={form.refresh_recipient} onChange={(event) => set('recipient', { ...form.recipient, phone: event.target.value })} />
              </Field>
              <Field label="Address" className="sm:col-span-2" error={errors['invoice.recipient_details.address']}>
                <Textarea rows={2} value={form.recipient.address ?? ''} disabled={form.refresh_recipient} onChange={(event) => set('recipient', { ...form.recipient, address: event.target.value })} />
              </Field>
            </div>
          </section>

          <section className="grid gap-4 sm:grid-cols-3" aria-label="Terms">
            <Field label="Currency" error={errors['invoice.currency']}>
              <Select value={form.currency} onChange={(event) => set('currency', event.target.value)}>
                {CURRENCIES.map((currency) => (
                  <option key={currency.code} value={currency.code}>
                    {currency.code} · {currency.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Due after (days)" error={errors['invoice.due_days']} hint="Blank for no due date.">
              <Input inputMode="numeric" value={form.due_days} onChange={(event) => set('due_days', event.target.value)} />
            </Field>
            <Field label="Payment terms" error={errors['invoice.payment_terms']}>
              <Input maxLength={255} value={form.payment_terms} onChange={(event) => set('payment_terms', event.target.value)} />
            </Field>
          </section>

          <section className="space-y-2" aria-label="Line items">
            <h3 className="text-label-md">Line items</h3>
            {errors['invoice.items'] && <p className="text-body-sm text-danger">{errors['invoice.items']}</p>}
            <div className="overflow-x-auto" role="region" aria-label="Line items" tabIndex={0}>
              <table className="w-full min-w-[560px] text-body-md">
                <thead>
                  <tr className="text-left text-label-sm text-text-muted">
                    <th className="pb-1 font-medium">Description</th>
                    <th className="w-24 pb-1 font-medium">Quantity</th>
                    <th className="w-32 pb-1 font-medium">Unit price</th>
                    <th className="w-24 pb-1 font-medium">Tax %</th>
                    <th className="w-10 pb-1">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {form.items.map((item, index) => (
                    <tr key={index} className="align-top">
                      <td className="py-1 pr-2">
                        <Input aria-label={`Line ${index + 1} description`} value={item.description} onChange={(event) => setItem(index, { description: event.target.value })} />
                        {errors[`invoice.items.${index}.description`] && <p className="mt-0.5 text-body-sm text-danger">{errors[`invoice.items.${index}.description`]}</p>}
                      </td>
                      <td className="py-1 pr-2">
                        <Input inputMode="decimal" aria-label={`Line ${index + 1} quantity`} value={item.quantity} onChange={(event) => setItem(index, { quantity: event.target.value })} />
                        {errors[`invoice.items.${index}.quantity`] && <p className="mt-0.5 text-body-sm text-danger">{errors[`invoice.items.${index}.quantity`]}</p>}
                      </td>
                      <td className="py-1 pr-2">
                        <Input inputMode="decimal" aria-label={`Line ${index + 1} unit price`} value={item.unit_price} onChange={(event) => setItem(index, { unit_price: event.target.value })} />
                        {errors[`invoice.items.${index}.unit_price`] && <p className="mt-0.5 text-body-sm text-danger">{errors[`invoice.items.${index}.unit_price`]}</p>}
                      </td>
                      <td className="py-1 pr-2">
                        <Input inputMode="decimal" aria-label={`Line ${index + 1} tax rate`} value={item.tax_rate ?? ''} onChange={(event) => setItem(index, { tax_rate: event.target.value === '' ? null : event.target.value })} />
                      </td>
                      <td className="py-1">
                        <Button size="icon" variant="ghost" aria-label={`Remove line ${index + 1}`} disabled={form.items.length === 1} onClick={() => set('items', form.items.filter((_, at) => at !== index))}>
                          <X />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button size="sm" variant="ghost" onClick={() => set('items', [...form.items, { ...BLANK_ITEM }])}>
              <Plus aria-hidden />
              Add line
            </Button>
          </section>

          <Field label="Notes" error={errors['invoice.notes']}>
            <Textarea rows={3} value={form.notes} onChange={(event) => set('notes', event.target.value)} />
          </Field>
        </CardBody>
      </Card>

      <RunsCard rule={rule} />

      {dirty && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-end gap-2">
            <span className="mr-auto text-body-sm text-text-muted">Unsaved changes</span>
            <Button
              onClick={() => {
                setForm(initial)
                setErrors({})
                setFormError(null)
              }}
            >
              Discard
            </Button>
            <Button variant="primary" loading={save.isPending} onClick={submit}>
              Save changes
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirm === 'cancel'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Cancel this schedule?"
        description="No more invoices will be made from it. Invoices it already made are kept. This cannot be undone, but you can duplicate it to start again."
        confirmLabel="Cancel schedule"
        loading={action.isPending}
        onConfirm={() =>
          action.mutate(
            { id: rule.id, action: 'cancel' },
            {
              onSuccess: () => {
                toast.success('Schedule canceled')
                setConfirm(null)
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Delete recurring invoice?"
        description={
          <>
            <strong className="font-medium text-text">{rule.name}</strong> is removed and makes no more invoices. Invoices it already made are kept.
          </>
        }
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={() =>
          remove.mutate(rule.id, {
            onSuccess: () => {
              toast.success(`“${rule.name}” deleted`)
              navigate('/automations/recurring', { replace: true })
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      />
    </div>
  )
}

/** Every run of the schedule, newest first, with the invoice and email each produced. */
function RunsCard({ rule }: { rule: RecurringRule }) {
  const [page, setPage] = useState(1)
  const runs = useRecurringRuns(rule.id, page)
  const retry = useRetryRun()
  const rows = runs.data?.data ?? []
  const meta = runs.data?.meta

  return (
    <Card>
      <CardHeader title="Runs" meta="Each date of the schedule, and what it made" />
      {runs.isPending ? (
        <SkeletonRows rows={3} className="p-4" />
      ) : runs.isError ? (
        <ErrorState error={runs.error} onRetry={() => void runs.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState icon={CalendarSync} title="No runs yet" hint={rule.next_run_at ? `The first invoice is made on ${formatRunTime(rule.next_run_at, rule.timezone)}.` : 'Nothing has been made from this schedule.'} />
      ) : (
        <>
          <Table>
            <THead>
              <TH>Date</TH>
              <TH>Result</TH>
              <TH>Invoice</TH>
              <TH className="max-md:hidden">Email</TH>
              <TH className="max-lg:hidden">Details</TH>
              <TH className="w-24 text-right">
                <span className="sr-only">Actions</span>
              </TH>
            </THead>
            <TBody>
              {rows.map((run) => (
                <TR key={run.id}>
                  <TD className="whitespace-nowrap tabular-nums">
                    {formatRunTime(run.scheduled_for, rule.timezone)}
                    {run.kind === 'manual' && <span className="ml-1.5 text-body-sm text-text-muted">(made by hand)</span>}
                  </TD>
                  <TD>
                    <RunStatusBadge status={run.status} />
                  </TD>
                  <TD>
                    {run.invoice ? (
                      run.invoice.deleted ? (
                        <span className="font-mono text-text-muted line-through">{run.invoice.invoice_number}</span>
                      ) : (
                        <Link to={`/invoices/${run.invoice.id}`} className="font-mono font-medium hover:text-primary hover:underline">
                          {run.invoice.invoice_number}
                        </Link>
                      )
                    ) : (
                      <span className="text-text-muted">—</span>
                    )}
                  </TD>
                  <TD className="max-md:hidden">{run.email ? <DeliveryStatusBadge status={run.email.status} /> : <span className="text-text-muted">—</span>}</TD>
                  <TD className="max-w-72 truncate text-body-sm max-lg:hidden" title={run.error_message ?? run.note ?? undefined}>
                    {run.error_message ? <span className="text-danger">{run.error_message}</span> : (run.note ?? (run.attempt_count > 1 ? `${run.attempt_count} attempts` : ''))}
                  </TD>
                  <TD className="text-right">
                    {run.approval_status === 'awaiting' && (
                      <Button size="sm" variant="primary" asChild>
                        <Link to="/automations/sending">Review</Link>
                      </Button>
                    )}
                    {run.can_retry && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={retry.isPending}
                        onClick={() => retry.mutate(run.id, { onSuccess: () => toast.success('Trying again'), onError: (error) => toast.error(errorMessage(error)) })}
                      >
                        <RotateCcw aria-hidden />
                        Retry
                      </Button>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          {meta && <Pagination page={meta.current_page} lastPage={meta.last_page} from={meta.from} to={meta.to} total={meta.total} onPage={setPage} />}
        </>
      )}
    </Card>
  )
}
