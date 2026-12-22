import { ArrowDown, ArrowUp, Eye, EyeOff, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/form'
import { cn } from '@/lib/utils'

/** A compact labelled row for the designer panels. */
export function Row({ label, children, htmlFor }: { label: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-2">
      <label htmlFor={htmlFor} className="truncate text-xs text-text-muted">
        {label}
      </label>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

export function PanelSection({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="space-y-2.5 border-b border-border px-3 py-3 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-text uppercase">{title}</h3>
        {actions}
      </div>
      {children}
    </section>
  )
}

/**
 * A number input that keeps its own text while typing and commits a clamped value on blur or Enter. An empty
 * value commits null when `nullable` (meaning "use the default").
 */
export function NumberField({ id, value, onCommit, min, max, step = 0.5, nullable = false, suffix, placeholder }: { id?: string; value: number | null | undefined; onCommit: (value: number | null) => void; min: number; max: number; step?: number; nullable?: boolean; suffix?: string; placeholder?: string }) {
  const shown = value === null || value === undefined ? '' : String(value)
  // Local text while typing; replaced whenever the committed value changes (e.g. undo or another control).
  const [draft, setDraft] = useState({ text: shown, value })
  const text = draft.value === value ? draft.text : shown
  const setText = (next: string) => setDraft({ text: next, value })

  const commit = () => {
    const trimmed = text.trim().replace(',', '.')
    if (trimmed === '') {
      if (nullable) onCommit(null)
      else setText(value === null || value === undefined ? '' : String(value))
      return
    }
    const parsed = Number(trimmed)
    if (!Number.isFinite(parsed)) {
      setText(value === null || value === undefined ? '' : String(value))
      return
    }
    const clamped = Math.round(Math.min(Math.max(parsed, min), max) * 100) / 100
    setText(String(clamped))
    if (clamped !== value) onCommit(clamped)
  }

  return (
    <div className="relative">
      <Input
        id={id}
        inputMode="decimal"
        value={text}
        placeholder={placeholder}
        className={cn('h-8 text-right tabular-nums', suffix && 'pr-9')}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit()
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault()
            const base = Number(text) || 0
            const next = Math.min(Math.max(base + (event.key === 'ArrowUp' ? step : -step) * (event.shiftKey ? 10 : 1), min), max)
            const rounded = Math.round(next * 100) / 100
            setText(String(rounded))
            onCommit(rounded)
          }
        }}
      />
      {suffix && <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-text-muted">{suffix}</span>}
    </div>
  )
}

const HEX = /^#[0-9A-Fa-f]{6}$/

/** A colour swatch plus hex text; with `nullable`, a clear button returns to the default. */
export function ColorField({ id, value, onCommit, nullable = false, fallback = '#000000' }: { id?: string; value: string | null | undefined; onCommit: (value: string | null) => void; nullable?: boolean; fallback?: string }) {
  const [draft, setDraft] = useState({ text: value ?? '', value })
  const text = draft.value === value ? draft.text : (value ?? '')
  const setText = (next: string) => setDraft({ text: next, value })

  const commit = (next: string) => {
    const normalized = next.trim().toUpperCase()
    if (normalized === '' && nullable) return onCommit(null)
    if (HEX.test(normalized)) onCommit(normalized)
    else setText(value ?? '')
  }

  return (
    <div className="flex items-center gap-1.5">
      <input
        type="color"
        aria-label="Pick a color"
        value={value ?? fallback}
        onChange={(event) => commit(event.target.value)}
        className="h-8 w-9 shrink-0 cursor-pointer rounded-md border border-border bg-surface p-0.5"
      />
      <Input id={id} value={text} placeholder={nullable ? 'Default' : undefined} className="h-8 font-mono text-xs uppercase" onChange={(event) => setText(event.target.value)} onBlur={() => commit(text)} onKeyDown={(event) => event.key === 'Enter' && commit(text)} />
      {nullable && value && (
        <button type="button" aria-label="Use the default color" title="Use the default color" onClick={() => onCommit(null)} className="grid size-7 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface-hover hover:text-text">
          <X className="size-3.5" />
        </button>
      )}
    </div>
  )
}

/** A small segmented control for alignment and similar short choices. */
export function Choice<T extends string>({ value, options, onChange, label }: { value: T | null | undefined; options: { value: T; label: ReactNode; title: string }[]; onChange: (value: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-8 rounded-md border border-border p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          title={option.title}
          onClick={() => onChange(option.value)}
          className={cn('grid min-w-8 place-items-center rounded-sm px-1.5 text-xs [&_svg]:size-3.5', value === option.value ? 'bg-primary-subtle text-primary' : 'text-text-muted hover:bg-surface-hover hover:text-text')}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/**
 * Arrange a list with up/down buttons (the same moves work from the keyboard). `items` are in their current
 * order; the top item comes first.
 */
export function OrderList({ label, items, onMove, onToggle, onReset, resetDisabled }: { label: string; items: { id: string; label: string; hidden?: boolean; lastShown?: boolean }[]; onMove: (from: number, to: number) => void; onToggle?: (id: string) => void; onReset?: () => void; resetDisabled?: boolean }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span id={`order-${label}`} className="text-xs text-text-muted">
          {label}
        </span>
        {onReset && (
          <Button size="xs" variant="ghost" disabled={resetDisabled} onClick={onReset}>
            Reset
          </Button>
        )}
      </div>
      <ol aria-labelledby={`order-${label}`} className="divide-y divide-border rounded-md border border-border">
        {items.map((item, index) => (
          <li key={item.id} className="flex items-center gap-1 py-0.5 pr-0.5 pl-2 text-body-sm">
            <span className={cn('min-w-0 flex-1 truncate', item.hidden && 'text-text-muted line-through')}>{item.label}</span>
            {onToggle && (
              <Button size="icon" variant="ghost" className="size-7" aria-label={`${item.hidden ? 'Show' : 'Hide'} ${item.label}`} title={item.lastShown ? 'At least one column must stay' : item.hidden ? 'Show this column' : 'Hide this column'} aria-pressed={!item.hidden} disabled={item.lastShown} onClick={() => onToggle(item.id)}>
                {item.hidden ? <EyeOff /> : <Eye />}
              </Button>
            )}
            <Button size="icon" variant="ghost" className="size-7" aria-label={`Move ${item.label} up`} title="Move up (earlier)" disabled={index === 0} onClick={() => onMove(index, index - 1)}>
              <ArrowUp />
            </Button>
            <Button size="icon" variant="ghost" className="size-7" aria-label={`Move ${item.label} down`} title="Move down (later)" disabled={index === items.length - 1} onClick={() => onMove(index, index + 1)}>
              <ArrowDown />
            </Button>
          </li>
        ))}
      </ol>
    </div>
  )
}
