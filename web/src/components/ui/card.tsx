import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-lg border border-border bg-surface', className)} {...props} />
}

/** For cards that navigate or open something on click. */
export const interactiveCard = 'cursor-pointer transition-colors hover:border-text-muted'

export function CardHeader({ title, meta, actions, className }: { title: ReactNode; meta?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3', className)}>
      <div className="flex min-w-0 items-baseline gap-2">
        <h2 className="truncate text-headline-md">{title}</h2>
        {meta && <span className="text-body-sm text-text-muted">{meta}</span>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}

export function CardBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('space-y-3 p-4', className)} {...props} />
}

export function Stat({ label, value, hint, className }: { label: string; value: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <p className="text-body-sm text-text-muted">{label}</p>
      <p className="mt-0.5 text-[22px] leading-snug font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-body-sm text-text-muted">{hint}</p>}
    </div>
  )
}
