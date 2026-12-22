// Header notes menu and notes stuck to the screen, adapted from dailywork-pro's
// components/notes/StickyNotes.tsx.
import { Minus, Pin, PinOff, Plus, Search, StickyNote as StickyNoteIcon, Trash2, X } from 'lucide-react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/menu'
import { cn, formatDateTime } from '@/lib/utils'
import { useStickyNotes, type StickyNote, type StickyNoteColor } from './sticky-notes-context'

/** Dispatch to open the notes menu from elsewhere (the search palette). */
export const OPEN_NOTES_EVENT = 'invoice-maker:notes'

export function openNotes(options: { create?: boolean } = {}) {
  window.dispatchEvent(new CustomEvent(OPEN_NOTES_EVENT, { detail: options }))
}

const COLORS: Record<StickyNoteColor, { label: string; card: string; swatch: string; bar: string }> = {
  yellow: {
    label: 'Yellow',
    card: 'border-amber-200 bg-amber-50 dark:border-amber-900/70 dark:bg-amber-950/50',
    swatch: 'bg-amber-300',
    bar: 'bg-amber-100/80 dark:bg-amber-900/40',
  },
  green: {
    label: 'Green',
    card: 'border-emerald-200 bg-emerald-50 dark:border-emerald-900/70 dark:bg-emerald-950/50',
    swatch: 'bg-emerald-300',
    bar: 'bg-emerald-100/80 dark:bg-emerald-900/40',
  },
  blue: {
    label: 'Blue',
    card: 'border-sky-200 bg-sky-50 dark:border-sky-900/70 dark:bg-sky-950/50',
    swatch: 'bg-sky-300',
    bar: 'bg-sky-100/80 dark:bg-sky-900/40',
  },
  pink: {
    label: 'Pink',
    card: 'border-rose-200 bg-rose-50 dark:border-rose-900/70 dark:bg-rose-950/50',
    swatch: 'bg-rose-300',
    bar: 'bg-rose-100/80 dark:bg-rose-900/40',
  },
  purple: {
    label: 'Purple',
    card: 'border-violet-200 bg-violet-50 dark:border-violet-900/70 dark:bg-violet-950/50',
    swatch: 'bg-violet-300',
    bar: 'bg-violet-100/80 dark:bg-violet-900/40',
  },
  gray: {
    label: 'Gray',
    card: 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900',
    swatch: 'bg-slate-300',
    bar: 'bg-slate-100 dark:bg-slate-800',
  },
}

const FLOAT_WIDTH = 256
const iconButton =
  'inline-flex size-6 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-black/5 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100 [&_svg]:size-3.5'

function ColorPicker({ value, onChange }: { value: StickyNoteColor; onChange: (color: StickyNoteColor) => void }) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Note color">
      {(Object.keys(COLORS) as StickyNoteColor[]).map((color) => (
        <button
          key={color}
          type="button"
          role="radio"
          aria-checked={value === color}
          aria-label={COLORS[color].label}
          title={COLORS[color].label}
          onClick={() => onChange(color)}
          className={cn('size-3.5 rounded-full ring-offset-1 transition', COLORS[color].swatch, value === color ? 'ring-2 ring-slate-500 dark:ring-slate-300' : 'hover:scale-110')}
        />
      ))}
    </div>
  )
}

/** Title and body fields, saved as you type. */
function NoteFields({ note, rows = 4, autoFocus }: { note: StickyNote; rows?: number; autoFocus?: boolean }) {
  const { edit, flush } = useStickyNotes()
  return (
    <>
      <input
        value={note.title ?? ''}
        onChange={(event) => edit(note.id, { title: event.target.value || null })}
        onBlur={() => flush(note.id)}
        maxLength={120}
        placeholder="Title"
        aria-label="Note title"
        className="w-full bg-transparent text-sm font-semibold text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
      />
      <textarea
        value={note.body ?? ''}
        onChange={(event) => edit(note.id, { body: event.target.value || null })}
        onBlur={() => flush(note.id)}
        maxLength={5000}
        rows={rows}
        autoFocus={autoFocus}
        placeholder="Write a note…"
        aria-label="Note"
        className="mt-1 w-full resize-none bg-transparent text-sm leading-relaxed text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-200"
      />
    </>
  )
}

function NoteCard({ note }: { note: StickyNote }) {
  const { edit, remove, createdId } = useStickyNotes()
  return (
    <li className={cn('rounded-md border p-3 shadow-xs', COLORS[note.color].card)}>
      <NoteFields note={note} rows={3} autoFocus={note.id === createdId} />
      <div className="mt-2 flex items-center gap-2">
        <ColorPicker value={note.color} onChange={(color) => edit(note.id, { color }, { immediate: true })} />
        <span className="ml-auto truncate text-[11px] text-slate-500 dark:text-slate-400">{formatDateTime(note.updated_at)}</span>
        <Tooltip content={note.is_pinned ? 'Unstick from screen' : 'Stick to screen'}>
          <button
            type="button"
            className={cn(iconButton, note.is_pinned && 'text-primary')}
            aria-label={note.is_pinned ? 'Unstick from screen' : 'Stick to screen'}
            aria-pressed={note.is_pinned}
            onClick={() => edit(note.id, { is_pinned: !note.is_pinned }, { immediate: true })}
          >
            {note.is_pinned ? <PinOff /> : <Pin />}
          </button>
        </Tooltip>
        <Tooltip content="Delete note">
          <button type="button" className={cn(iconButton, 'hover:text-red-600')} aria-label="Delete note" onClick={() => remove(note)}>
            <Trash2 />
          </button>
        </Tooltip>
      </div>
    </li>
  )
}

function NotesPanel() {
  const { notes, isLoading, create } = useStickyNotes()
  const [search, setSearch] = useState('')
  const term = search.trim().toLowerCase()
  const visible = term ? notes.filter((note) => `${note.title ?? ''} ${note.body ?? ''}`.toLowerCase().includes(term)) : notes
  const pinned = notes.filter((note) => note.is_pinned).length

  return (
    <div className="flex max-h-[min(75vh,640px)] flex-col">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-text">Sticky notes</h2>
          <p className="text-xs text-text-muted">Only you can see these{pinned > 0 && ` · ${pinned} on screen`}</p>
        </div>
        <Button size="sm" variant="primary" onClick={() => void create()}>
          <Plus /> New note
        </Button>
      </div>
      {notes.length > 4 && (
        <div className="relative border-b border-border px-4 py-2">
          <Search className="pointer-events-none absolute top-1/2 left-6 size-3.5 -translate-y-1/2 text-text-muted" aria-hidden />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search notes…"
            aria-label="Search notes"
            className="h-8 w-full rounded-md border border-border bg-surface pr-2 pl-7 text-sm outline-none focus:border-primary"
          />
        </div>
      )}
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-3">
        {isLoading ? (
          <p className="py-8 text-center text-sm text-text-muted">Loading notes…</p>
        ) : notes.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <span className="inline-flex size-10 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
              <StickyNoteIcon className="size-5" aria-hidden />
            </span>
            <p className="text-sm font-medium text-text">Keep quick notes close at hand</p>
            <p className="text-xs text-text-muted">Jot down names, numbers or follow-ups during a call. Stick a note to the screen to keep it in view on every page.</p>
            <Button size="sm" className="mt-2" onClick={() => void create()}>
              <Plus /> Write the first note
            </Button>
          </div>
        ) : visible.length === 0 ? (
          <p className="py-8 text-center text-sm text-text-muted">No notes match “{search}”.</p>
        ) : (
          <ul className="space-y-2.5">
            {visible.map((note) => (
              <NoteCard key={note.id} note={note} />
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

/** Header entry point for sticky notes. */
export function NotesButton() {
  const { notes, create } = useStickyNotes()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onOpen = (event: Event) => {
      setOpen(true)
      if ((event as CustomEvent<{ create?: boolean }>).detail?.create) void create()
    }
    window.addEventListener(OPEN_NOTES_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_NOTES_EVENT, onOpen)
  }, [create])

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <Button aria-label="Sticky notes" title="Sticky notes">
          <span className={cn('relative inline-flex', notes.length > 0 && 'lg:mr-2')}>
            <StickyNoteIcon />
            {notes.length > 0 && (
              <span className="absolute -top-1.5 -right-2 inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-on-primary">
                {notes.length > 99 ? '99+' : notes.length}
              </span>
            )}
          </span>
          <span className="hidden lg:inline">Notes</span>
        </Button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="z-50 w-[380px] max-w-[calc(100vw-1.5rem)] rounded-lg border border-border bg-surface shadow-lg data-[state=open]:animate-fade"
        >
          <NotesPanel />
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

function useViewport() {
  const [size, setSize] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }))
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return size
}

function FloatingNote({ note, index, viewport }: { note: StickyNote; index: number; viewport: { width: number; height: number } }) {
  const { edit } = useStickyNotes()
  const [drag, setDrag] = useState<{
    x: number
    y: number
    dx: number
    dy: number
  } | null>(null)
  const [collapsed, setCollapsed] = useState(false)

  const fallback = {
    x: viewport.width - FLOAT_WIDTH - 24 - index * 20,
    y: 72 + index * 28,
  }
  const clamp = (x: number, y: number) => ({
    x: Math.round(Math.min(Math.max(0, x), Math.max(0, viewport.width - FLOAT_WIDTH))),
    y: Math.round(Math.min(Math.max(0, y), Math.max(0, viewport.height - 40))),
  })
  const position = drag ? clamp(drag.x, drag.y) : clamp(note.pos_x ?? fallback.x, note.pos_y ?? fallback.y)

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({
      x: position.x,
      y: position.y,
      dx: event.clientX - position.x,
      dy: event.clientY - position.y,
    })
  }
  const moveDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag)
      setDrag({
        ...drag,
        x: event.clientX - drag.dx,
        y: event.clientY - drag.dy,
      })
  }
  const endDrag = () => {
    if (!drag) return
    const next = clamp(drag.x, drag.y)
    setDrag(null)
    if (next.x !== note.pos_x || next.y !== note.pos_y) edit(note.id, { pos_x: next.x, pos_y: next.y }, { immediate: true })
  }

  return (
    <section
      aria-label={note.title ? `Sticky note: ${note.title}` : 'Sticky note'}
      style={{ left: position.x, top: position.y, width: FLOAT_WIDTH }}
      className={cn('pointer-events-auto fixed rounded-md border shadow-lg', COLORS[note.color].card, drag && 'shadow-xl select-none')}
    >
      <div
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={cn('flex h-7 touch-none items-center gap-1 rounded-t-md px-2', COLORS[note.color].bar, drag ? 'cursor-grabbing' : 'cursor-grab')}
      >
        <StickyNoteIcon className="size-3.5 shrink-0 text-slate-500" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700 dark:text-slate-200">{note.title || 'Note'}</span>
        <button type="button" className={iconButton} aria-label={collapsed ? 'Expand note' : 'Collapse note'} aria-expanded={!collapsed} onClick={() => setCollapsed((value) => !value)}>
          {collapsed ? <Plus /> : <Minus />}
        </button>
        <button type="button" className={iconButton} aria-label="Unstick from screen" title="Unstick from screen" onClick={() => edit(note.id, { is_pinned: false }, { immediate: true })}>
          <X />
        </button>
      </div>
      {!collapsed && (
        <div className="px-3 pt-2 pb-2.5">
          <NoteFields note={note} rows={5} />
          <ColorPicker value={note.color} onChange={(color) => edit(note.id, { color }, { immediate: true })} />
        </div>
      )}
    </section>
  )
}

/** Notes stuck to the screen. They stay in place while you move between pages. */
export function FloatingNotes() {
  const { notes } = useStickyNotes()
  const viewport = useViewport()
  const pinned = notes.filter((note) => note.is_pinned)
  if (pinned.length === 0) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      {pinned.map((note, index) => (
        <FloatingNote key={note.id} note={note} index={index} viewport={viewport} />
      ))}
    </div>
  )
}
