import { CalendarSync, Pause, Play, Plus, Zap } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/feedback'
import { Select } from '@/components/ui/form'
import { Tooltip } from '@/components/ui/menu'
import { Pagination, Table, TBody, TD, TH, THead, TR } from '@/components/ui/table'
import { HealthBanner } from '@/features/automation/HealthBanner'
import { useRecurringRules, useRuleAction, useRunNow } from '@/features/recurring/api'
import { MakeRecurringDialog } from '@/features/recurring/MakeRecurringDialog'
import { RuleStatusBadge, RunStatusBadge } from '@/features/recurring/RecurringStatus'
import { formatRunTime } from '@/features/recurring/schedule'
import type { RecurringRule } from '@/features/recurring/types'
import { errorMessage } from '@/lib/api'

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'completed', label: 'Completed' },
  { value: 'canceled', label: 'Canceled' },
]

export function RecurringInvoicesPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)
  const [creating, setCreating] = useState(false)
  const rules = useRecurringRules(status, page)
  const action = useRuleAction()
  const runNow = useRunNow()
  const rows = rules.data?.data ?? []
  const meta = rules.data?.meta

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

  const toggle = (rule: RecurringRule) =>
    action.mutate(
      { id: rule.id, action: rule.status === 'active' ? 'pause' : 'resume' },
      {
        onSuccess: (next) => toast.success(next.status === 'active' ? `“${next.name}” resumed` : `“${next.name}” paused`),
        onError: (error) => toast.error(errorMessage(error)),
      },
    )

  const generate = (rule: RecurringRule) =>
    runNow.mutate(rule.id, {
      onSuccess: () =>
        toast.success('Making the invoice now', {
          description: 'It appears under Invoices in a moment.',
        }),
      onError: (error) => toast.error(errorMessage(error)),
    })

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-headline-lg">Recurring invoices</h1>
          <p className="mt-1 text-body-md text-text-muted">Invoices made for you on a schedule, each with its own number, and emailed if you choose.</p>
        </div>
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Plus aria-hidden />
          New recurring invoice
        </Button>
      </div>
      <HealthBanner />

      <Card>
        <div className="border-b border-border p-3">
          <div className="w-full max-w-48">
            <Select aria-label="Status" value={status} onChange={(event) => update({ status: event.target.value, page: null })}>
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {rules.isPending ? (
          <SkeletonRows rows={5} className="p-4" />
        ) : rules.isError ? (
          <ErrorState error={rules.error} onRetry={() => void rules.refetch()} />
        ) : rows.length === 0 ? (
          status ? (
            <EmptyState icon={CalendarSync} title="Nothing here" hint="No recurring invoices have this status." />
          ) : (
            <EmptyState
              icon={CalendarSync}
              title="No recurring invoices yet"
              hint="Pick an invoice to repeat, such as a monthly retainer, and choose how often a new one is made."
              action={
                <Button variant="primary" onClick={() => setCreating(true)}>
                  <Plus aria-hidden />
                  New recurring invoice
                </Button>
              }
            />
          )
        ) : (
          <>
            <Table>
              <THead>
                <TH>Name</TH>
                <TH className="max-md:hidden">Contact</TH>
                <TH className="max-lg:hidden">Repeats</TH>
                <TH>Next invoice</TH>
                <TH className="max-lg:hidden">Auto-send</TH>
                <TH>Status</TH>
                <TH className="max-md:hidden">Last result</TH>
                <TH className="w-28 text-right">
                  <span className="sr-only">Actions</span>
                </TH>
              </THead>
              <TBody>
                {rows.map((rule) => (
                  <TR key={rule.id} className="cursor-pointer" onClick={() => navigate(`/automations/recurring/${rule.id}`)}>
                    <TD className="max-w-56 truncate">
                      <Link to={`/automations/recurring/${rule.id}`} onClick={(event) => event.stopPropagation()} className="font-medium hover:text-primary hover:underline">
                        {rule.name}
                      </Link>
                    </TD>
                    <TD className="max-w-48 truncate max-md:hidden">{rule.contact ? rule.contact.display_name : rule.invoice.recipient_details?.name || <span className="text-text-muted">—</span>}</TD>
                    <TD className="max-w-56 truncate max-lg:hidden">{rule.summary}</TD>
                    <TD className="whitespace-nowrap tabular-nums">{rule.next_run_at ? formatRunTime(rule.next_run_at, rule.timezone) : <span className="text-text-muted">—</span>}</TD>
                    <TD className="max-lg:hidden">{rule.auto_send ? 'Yes' : <span className="text-text-muted">No</span>}</TD>
                    <TD>
                      <RuleStatusBadge status={rule.status} />
                    </TD>
                    <TD className="max-md:hidden">{rule.latest_run ? <RunStatusBadge status={rule.latest_run.status} /> : <span className="text-text-muted">Not run yet</span>}</TD>
                    <TD className="text-right" onClick={(event) => event.stopPropagation()}>
                      <span className="inline-flex gap-0.5">
                        {(rule.status === 'active' || rule.status === 'paused') && (
                          <Tooltip content={rule.status === 'active' ? 'Pause' : 'Resume'}>
                            <Button size="icon" variant="ghost" aria-label={`${rule.status === 'active' ? 'Pause' : 'Resume'} ${rule.name}`} disabled={action.isPending} onClick={() => toggle(rule)}>
                              {rule.status === 'active' ? <Pause /> : <Play />}
                            </Button>
                          </Tooltip>
                        )}
                        {(rule.status === 'active' || rule.status === 'paused') && (
                          <Tooltip content="Make an invoice now">
                            <Button size="icon" variant="ghost" aria-label={`Make an invoice now from ${rule.name}`} disabled={runNow.isPending} onClick={() => generate(rule)}>
                              <Zap />
                            </Button>
                          </Tooltip>
                        )}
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

      <MakeRecurringDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}
