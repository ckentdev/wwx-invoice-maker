import { AlertTriangle, Loader2, SearchX, ShieldOff, WifiOff, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { errorCopy, type ErrorTone } from '@/lib/api'
import { cn } from '@/lib/utils'

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-4 animate-spin text-text-muted', className)} aria-hidden />
}

export function Saving({ label = 'Saving' }: { label?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-xs text-text-muted" role="status">
      <Spinner className="size-3.5" />
      {label}
    </span>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-sm bg-surface-hover dark:bg-slate-800', className)} />
}

export function SkeletonRows({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('divide-y divide-slate-100 dark:divide-slate-800', className)}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="h-3.5 w-16" />
          <Skeleton className="h-3.5 flex-1" />
          <Skeleton className="h-3.5 w-20" />
        </div>
      ))}
    </div>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  hint,
  action,
  className,
}: {
  icon?: LucideIcon
  title: string
  hint?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {Icon && <Icon className="mb-3 size-6 text-text-muted" aria-hidden />}
      <p className="text-headline-md text-text dark:text-slate-100">{title}</p>
      {hint && <p className="mt-1 max-w-md text-body-sm text-text-muted">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

const errorIcons: Record<ErrorTone, LucideIcon> = {
  missing: SearchX,
  denied: ShieldOff,
  offline: WifiOff,
  failed: AlertTriangle,
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const copy = errorCopy(error ?? new Error(''))
  const Icon = errorIcons[copy.tone]
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      <div className={cn('mb-3 flex size-11 items-center justify-center rounded-full', copy.tone === 'failed' ? 'bg-red-50 text-danger dark:bg-red-950/40' : 'bg-surface-hover text-text-muted dark:bg-slate-800')}>
        <Icon className="size-5" aria-hidden />
      </div>
      <p className="text-headline-md text-text dark:text-slate-100">{copy.title}</p>
      <p className="mt-1 max-w-md text-body-sm text-text-muted">{copy.message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-4 inline-flex h-control items-center rounded-md border border-border px-4 text-label-md text-text transition-colors hover:bg-surface-hover">
          Try again
        </button>
      )}
    </div>
  )
}

export function PageLoader() {
  return (
    <div className="flex h-full min-h-60 items-center justify-center">
      <Spinner className="size-5" />
    </div>
  )
}

export function InlineAlert({ tone = 'warning', children }: { tone?: 'warning' | 'danger' | 'info'; children: ReactNode }) {
  const tones = {
    warning: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200',
    danger: 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200',
    info: 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-200',
  }
  return <div className={cn('rounded-md border px-3 py-2 text-body-sm', tones[tone])}>{children}</div>
}
