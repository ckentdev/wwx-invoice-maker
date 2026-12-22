import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown } from 'lucide-react'
import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'
import { Button } from './button'

/** A compact data table; wide content scrolls inside its own frame, never the page. */
export function Table({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('scrollbar-thin overflow-x-auto', className)}>
      <table className="w-full border-collapse text-left text-body-sm">{children}</table>
    </div>
  )
}

export function THead({ children }: { children: ReactNode }) {
  return (
    <thead className="border-b border-border text-label-md text-text-muted">
      <tr>{children}</tr>
    </thead>
  )
}

export function TH({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return <th scope="col" className={cn('h-10 px-3 font-medium whitespace-nowrap first:pl-4 last:pr-4', className)} {...props} />
}

/** A header that sorts by `field`; the active sort is `sort`, descending when it starts with "-". */
export function SortableTH({ field, sort, onSort, children, className, align = 'left' }: { field: string; sort: string; onSort: (sort: string) => void; children: ReactNode; className?: string; align?: 'left' | 'right' }) {
  const active = sort.replace(/^-/, '') === field
  const descending = sort.startsWith('-')
  const Icon = !active ? ChevronsUpDown : descending ? ArrowDown : ArrowUp
  return (
    <TH className={className} aria-sort={active ? (descending ? 'descending' : 'ascending') : 'none'}>
      <button
        type="button"
        onClick={() => onSort(active && !descending ? `-${field}` : field)}
        className={cn('inline-flex items-center gap-1 rounded-sm hover:text-text', align === 'right' && 'flex-row-reverse', active && 'text-text')}
      >
        {children}
        <Icon className="size-3.5" aria-hidden />
      </button>
    </TH>
  )
}

export function TBody({ children }: { children: ReactNode }) {
  return <tbody className="divide-y divide-border">{children}</tbody>
}

export function TR({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn('group transition-colors hover:bg-surface-hover/60', className)} {...props} />
}

export function TD({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('h-12 px-3 align-middle first:pl-4 last:pr-4', className)} {...props} />
}

export function Pagination({ page, lastPage, from, to, total, onPage }: { page: number; lastPage: number; from: number | null; to: number | null; total: number; onPage: (page: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-body-sm text-text-muted">
      <span aria-live="polite">{total === 0 ? 'No results' : `${from}–${to} of ${total}`}</span>
      <div className="flex items-center gap-1">
        <Button size="icon" variant="ghost" aria-label="Previous page" title="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft />
        </Button>
        <span className="min-w-16 text-center">
          {page} / {Math.max(lastPage, 1)}
        </span>
        <Button size="icon" variant="ghost" aria-label="Next page" title="Next page" disabled={page >= lastPage} onClick={() => onPage(page + 1)}>
          <ChevronRight />
        </Button>
      </div>
    </div>
  )
}
