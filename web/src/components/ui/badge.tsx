import type { ReactNode } from 'react'
import type { Tone } from '@/lib/types'
import { cn } from '@/lib/utils'

const tones: Record<Tone, string> = {
  neutral: 'bg-surface-hover text-text-muted',
  info: 'bg-primary-subtle text-primary',
  success: 'bg-primary-subtle text-success',
  warning: 'bg-amber-50 text-warning dark:bg-amber-950/50',
  danger: 'bg-red-50 text-danger dark:bg-red-950/40',
}

const dots: Record<Tone, string> = {
  neutral: 'bg-slate-400',
  info: 'bg-blue-500',
  success: 'bg-green-600',
  warning: 'bg-amber-500',
  danger: 'bg-red-500',
}

export function Badge({ tone = 'neutral', dot = false, className, children }: { tone?: Tone; dot?: boolean; className?: string; children: ReactNode }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-sm px-2 py-px text-xs leading-none font-semibold whitespace-nowrap', tones[tone], className)}>
      {dot && <span className={cn('size-1.5 rounded-full', dots[tone])} />}
      {children}
    </span>
  )
}

