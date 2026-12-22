import { FileText, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { InlineAlert, Spinner } from '@/components/ui/feedback'
import { Field, Input } from '@/components/ui/form'
import { useAccountTimeZone } from '@/features/automation/api'
import { useInvoices } from '@/features/invoices/api'
import { ApiError, errorMessage } from '@/lib/api'
import { todayIso } from '@/lib/utils'
import { useSaveRecurringRule } from './api'
import { deliveryInput, DeliveryModeField, type DeliveryMode } from './DeliveryModeField'
import { defaultSchedule, scheduleErrors, toScheduleInput, type ScheduleState } from './schedule'
import { ScheduleFields } from './ScheduleFields'

export interface RecurringSource {
  id: number
  invoice_number: string
  label: string
}

/**
 * Start a recurring invoice. Its content is copied from an invoice (the one given, or one picked here) and kept
 * separately; the schedule and automatic sending are set here, and everything can be changed afterwards.
 */
export function MakeRecurringDialog({ open, onClose, source = null }: { open: boolean; onClose: () => void; source?: RecurringSource | null }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()} size="lg" title="Make recurring" description="A new invoice is made from this content on every date of the schedule, with its own number.">
      {open && <Setup initialSource={source} onClose={onClose} />}
    </Dialog>
  )
}

function Setup({ initialSource, onClose }: { initialSource: RecurringSource | null; onClose: () => void }) {
  const navigate = useNavigate()
  const save = useSaveRecurringRule()
  const [source, setSource] = useState<RecurringSource | null>(initialSource)
  const [name, setName] = useState(initialSource ? `${initialSource.label} (recurring)` : '')
  const timeZone = useAccountTimeZone()
  const [schedule, setSchedule] = useState<ScheduleState>(() => defaultSchedule(todayIso(), timeZone))
  const [mode, setMode] = useState<DeliveryMode>('draft')
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)

  if (!source) {
    return (
      <InvoiceChooser
        onPick={(picked) => {
          setSource(picked)
          setName(`${picked.label} (recurring)`)
        }}
        onClose={onClose}
      />
    )
  }

  const submit = () => {
    const next: Partial<Record<string, string>> = { ...scheduleErrors(schedule) }
    if (!name.trim()) next.name = 'Give it a name.'
    setErrors(next)
    if (Object.keys(next).length) return
    setFormError(null)
    save.mutate(
      { id: null, input: { ...toScheduleInput(schedule), source_invoice_id: source.id, name: name.trim(), ...deliveryInput(mode) } },
      {
        onSuccess: (rule) => {
          toast.success(`“${rule.name}” created`, { description: rule.next_run_at ? 'The first invoice is made on its first date.' : undefined })
          onClose()
          navigate(`/automations/recurring/${rule.id}`)
        },
        onError: (error) => {
          if (error instanceof ApiError && error.isValidation) {
            setErrors(Object.fromEntries(Object.entries(error.errors).map(([key, messages]) => [key === 'recurrence_interval' ? 'interval' : key, messages[0]])))
            setFormError(Object.keys(error.errors).some((key) => key.startsWith('invoice.')) ? `The invoice cannot be repeated as it is: ${Object.entries(error.errors).find(([key]) => key.startsWith('invoice.'))?.[1][0]}` : 'Some fields need attention.')
          } else {
            setFormError(errorMessage(error))
          }
        },
      },
    )
  }

  return (
    <div className="space-y-4">
      <p className="flex items-center gap-2 rounded-md border border-border bg-canvas px-3 py-2 text-body-sm">
        <FileText className="size-4 text-text-muted" aria-hidden />
        Copies the content of <span className="font-mono font-medium">{source.invoice_number}</span>
        {initialSource === null && (
          <Button size="xs" variant="ghost" className="ml-auto" onClick={() => setSource(null)}>
            Choose another
          </Button>
        )}
      </p>
      {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}
      <Field label="Name" error={errors.name} required hint="For finding it in Automations; not printed.">
        <Input autoFocus maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
      <ScheduleFields value={schedule} onChange={setSchedule} errors={errors} />
      <DeliveryModeField value={mode} onChange={setMode} />
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={save.isPending} onClick={submit}>
          Create recurring invoice
        </Button>
      </div>
    </div>
  )
}

/** Pick the invoice to copy, searching by number, name or client. */
function InvoiceChooser({ onPick, onClose }: { onPick: (source: RecurringSource) => void; onClose: () => void }) {
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(text.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [text])
  const invoices = useInvoices({ q: query, sort: '-updated', page: 1, perPage: 8 })
  const rows = invoices.data?.data ?? []

  return (
    <div className="space-y-3">
      <p className="text-body-md">Choose the invoice whose content each new invoice copies: client, lines, texts and design.</p>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
        <Input autoFocus aria-label="Find an invoice" className="pl-9" placeholder="Number, name or client" value={text} onChange={(event) => setText(event.target.value)} />
      </div>
      {invoices.isPending ? (
        <Spinner className="size-4" />
      ) : rows.length === 0 ? (
        <p className="text-body-sm text-text-muted">No invoices found. Create the invoice first, then make it recurring.</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {rows.map((invoice) => (
            <li key={invoice.id}>
              <button
                type="button"
                className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-surface-hover"
                onClick={() => onPick({ id: invoice.id, invoice_number: invoice.invoice_number, label: invoice.name || invoice.client_name || invoice.invoice_number })}
              >
                <span className="font-mono text-[13px] font-medium">{invoice.invoice_number}</span>
                <span className="min-w-0 flex-1 truncate text-body-sm text-text-muted">{[invoice.name, invoice.client_name].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-end border-t border-border pt-4">
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </div>
  )
}
