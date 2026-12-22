import { Badge } from '@/components/ui/badge'
import type { Tone } from '@/lib/types'
import type { RuleStatus, RunStatus } from './types'

export const RULE_LABEL: Record<RuleStatus, string> = { active: 'Active', paused: 'Paused', completed: 'Completed', canceled: 'Canceled' }
const RULE_TONE: Record<RuleStatus, Tone> = { active: 'success', paused: 'warning', completed: 'neutral', canceled: 'neutral' }

export const RUN_LABEL: Record<RunStatus, string> = { pending: 'Waiting', running: 'Making invoice', succeeded: 'Invoice made', failed: 'Failed', skipped: 'Skipped' }
const RUN_TONE: Record<RunStatus, Tone> = { pending: 'neutral', running: 'info', succeeded: 'success', failed: 'danger', skipped: 'neutral' }

export function RuleStatusBadge({ status }: { status: RuleStatus }) {
  return <Badge tone={RULE_TONE[status]}>{RULE_LABEL[status]}</Badge>
}

/** One run of the schedule. "Waiting" runs are made by the background queue. */
export function RunStatusBadge({ status }: { status: RunStatus }) {
  return (
    <Badge tone={RUN_TONE[status]} dot={status === 'pending' || status === 'running'}>
      {RUN_LABEL[status]}
    </Badge>
  )
}
