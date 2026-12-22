import { AlertTriangle, Check, CircleDot, Clock, RefreshCw } from 'lucide-react'
import { Spinner } from '@/components/ui/feedback'
import { cn } from '@/lib/utils'
import type { SaveStatus } from './useAutosave'

const COPY: Record<SaveStatus, string> = {
  idle: 'Saved',
  saved: 'Saved',
  dirty: 'Unsaved changes',
  waiting: 'Unsaved changes · autosave waits for required fields',
  saving: 'Saving…',
  failed: 'Save failed',
  conflict: 'Not saved: changed elsewhere',
}

/** The save state shown next to the invoice title. Announced politely to screen readers. */
export function SaveIndicator({ status, isNew, onRetry }: { status: SaveStatus; isNew: boolean; onRetry: () => void }) {
  if (isNew) {
    return (
      <span role="status" className="inline-flex items-center gap-1.5">
        <CircleDot className="size-3.5" aria-hidden />
        Not saved yet. Autosave starts once the invoice is created.
      </span>
    )
  }

  const Icon = { idle: Check, saved: Check, dirty: CircleDot, waiting: Clock, failed: AlertTriangle, conflict: AlertTriangle, saving: null }[status]
  return (
    <span role="status" className={cn('inline-flex items-center gap-1.5', (status === 'failed' || status === 'conflict') && 'text-danger', (status === 'saved' || status === 'idle') && 'text-text-muted')}>
      {status === 'saving' ? <Spinner className="size-3.5" /> : Icon && <Icon className="size-3.5" aria-hidden />}
      {COPY[status]}
      {status === 'failed' && (
        <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 rounded-sm font-medium text-primary underline-offset-2 hover:underline">
          <RefreshCw className="size-3" aria-hidden />
          Retry
        </button>
      )}
    </span>
  )
}
