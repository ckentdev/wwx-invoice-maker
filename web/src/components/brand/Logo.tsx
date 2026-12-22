import { cn } from '@/lib/utils'

/** The Invoice Maker mark: a document with line items on the account's brand color (see public/favicon.svg). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('size-8 shrink-0', className)} aria-hidden>
      <rect width="64" height="64" rx="14" className="fill-primary" />
      <path d="M19 12h19l9 9v31H19z" className="fill-on-primary" />
      <path d="M38 12v9h9" className="fill-primary" opacity="0.35" />
      <g className="fill-primary">
        <rect x="24" y="27" width="18" height="3" rx="1.5" />
        <rect x="24" y="34" width="18" height="3" rx="1.5" />
        <rect x="32" y="42" width="10" height="4" rx="2" />
      </g>
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark />
      <span className="text-headline-md">Invoice Maker</span>
    </span>
  )
}
