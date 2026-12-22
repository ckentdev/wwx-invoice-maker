import { History } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/feedback'
import { Select } from '@/components/ui/form'
import { Pagination, Table, TBody, TD, TH, THead, TR } from '@/components/ui/table'
import { useAccountTimeZone, useAutomationHistory } from '@/features/automation/api'
import { HealthBanner } from '@/features/automation/HealthBanner'
import type { AutomationOutcome } from '@/features/automation/types'
import { formatRunTime } from '@/features/recurring/schedule'
import type { Tone } from '@/lib/types'

const OUTCOME: Record<AutomationOutcome, { label: string; tone: Tone }> = {
  success: { label: 'Done', tone: 'success' },
  failure: { label: 'Failed', tone: 'danger' },
  waiting: { label: 'Needs you', tone: 'warning' },
  info: { label: 'Info', tone: 'neutral' },
}

/** Every automated step and how it ended, newest first. */
export function AutomationHistoryPage() {
  const timeZone = useAccountTimeZone()
  const [outcome, setOutcome] = useState('')
  const [page, setPage] = useState(1)
  const history = useAutomationHistory(outcome, page)
  const rows = history.data?.data ?? []
  const meta = history.data?.meta

  return (
    <div className="w-full space-y-4">
      <div>
        <h1 className="text-headline-lg">Automation history</h1>
        <p className="mt-1 text-body-md text-text-muted">Every invoice made, review requested and email sent without you, and what happened.</p>
      </div>
      <HealthBanner />
      <Card>
        <div className="border-b border-border p-3">
          <div className="w-full max-w-48">
            <Select
              aria-label="Outcome"
              value={outcome}
              onChange={(event) => {
                setOutcome(event.target.value)
                setPage(1)
              }}
            >
              <option value="">All outcomes</option>
              <option value="failure">Failed</option>
              <option value="waiting">Needs you</option>
              <option value="success">Done</option>
              <option value="info">Info</option>
            </Select>
          </div>
        </div>
        {history.isPending ? (
          <SkeletonRows rows={6} className="p-4" />
        ) : history.isError ? (
          <ErrorState error={history.error} onRetry={() => void history.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={History} title={outcome ? 'Nothing with this outcome' : 'No automation history yet'} hint="Recurring invoices, reviews and automated emails are recorded here as they happen." />
        ) : (
          <>
            <Table>
              <THead>
                <TH>When</TH>
                <TH>Outcome</TH>
                <TH>What happened</TH>
                <TH className="max-md:hidden">Automation</TH>
                <TH className="max-lg:hidden">Invoice</TH>
              </THead>
              <TBody>
                {rows.map((event) => (
                  <TR key={event.id}>
                    <TD className="whitespace-nowrap tabular-nums">{formatRunTime(event.created_at, timeZone)}</TD>
                    <TD>
                      <Badge tone={OUTCOME[event.outcome].tone}>{OUTCOME[event.outcome].label}</Badge>
                    </TD>
                    <TD className="min-w-56 text-body-sm">{event.message}</TD>
                    <TD className="max-w-48 truncate max-md:hidden">
                      {event.rule && !event.rule.deleted ? (
                        <Link to={`/automations/recurring/${event.rule.id}`} className="hover:text-primary hover:underline">
                          {event.rule.name}
                        </Link>
                      ) : event.email ? (
                        <span className="text-text-muted">Email</span>
                      ) : (
                        <span className="text-text-muted">{event.rule?.name ?? '—'}</span>
                      )}
                    </TD>
                    <TD className="whitespace-nowrap max-lg:hidden">
                      {event.invoice && !event.invoice.deleted ? (
                        <Link to={`/invoices/${event.invoice.id}`} className="font-mono text-[13px] font-medium hover:text-primary hover:underline">
                          {event.invoice.invoice_number}
                        </Link>
                      ) : (
                        <span className="text-text-muted">{event.invoice?.invoice_number ?? '—'}</span>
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
    </div>
  )
}
