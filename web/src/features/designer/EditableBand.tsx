import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { cn } from '@/lib/utils'
import type { DocumentData } from './document-data'
import { clampRect, PX_PER_MM, resizeFromCorner, snapMove, snapResize, type Guide, type Rect } from './geometry'
import type { PageInfo } from './InvoiceDocument'
import { freeContent, freeElementCss } from './render'
import { contentWidth, SPEC, typeLabel, type FreeElement, type FreeRegion, type Layout } from './spec'

const SNAP_MM = 1.5
const MOVE_THRESHOLD_PX = 3

type Corner = 'nw' | 'ne' | 'sw' | 'se'

/** Text elements that can be edited by double-clicking them on the canvas. */
const INLINE_TEXT = new Set(['custom_text', 'invoice_title', 'business_name', 'footer_text'])

export interface BandProps {
  region: FreeRegion
  layout: Layout
  data: DocumentData
  page: PageInfo
  zoom: number
  selectedId: string | null
  /** Dragging and resizing; off on small screens, where position is set in the properties panel. */
  interactive: boolean
  onSelect: (id: string | null) => void
  /** Called once when a drag starts, so the whole drag is a single undo step. */
  onGestureStart: () => void
  onPlace: (id: string, rect: Rect) => void
  onInlineText: (element: FreeElement, value: string) => void
  inlineValue: (element: FreeElement) => string
  /** Text taken from the invoice (title, business name, footer) can be edited in place; off when editing a template. */
  inlineBound?: boolean
}

export function EditableBand({ region, layout, data, page, zoom, selectedId, interactive, onSelect, onGestureStart, onPlace, onInlineText, inlineValue, inlineBound = true }: BandProps) {
  const band = layout[region]
  const width = contentWidth(layout)
  const [draft, setDraft] = useState<{ id: string; rect: Rect } | null>(null)
  const [guides, setGuides] = useState<Guide[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)
  const draftRef = useRef<{ id: string; rect: Rect } | null>(null)

  const begin = (event: ReactPointerEvent, element: FreeElement, corner: Corner | null) => {
    if (event.button !== 0 || editingId === element.id) return
    event.stopPropagation()
    onSelect(element.id)
    if (!interactive) return
    event.preventDefault()

    const startX = event.clientX
    const startY = event.clientY
    const start: Rect = { x: element.x, y: element.y, w: element.w, h: element.h }
    const others = band.elements.filter((other) => other.visible && other.id !== element.id)
    const scale = PX_PER_MM * zoom
    const min = SPEC.limits.minElementSize
    let started = false

    const move = (moveEvent: PointerEvent) => {
      if (!started && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < MOVE_THRESHOLD_PX) return
      if (!started) {
        started = true
        onGestureStart()
      }
      const dx = (moveEvent.clientX - startX) / scale
      const dy = (moveEvent.clientY - startY) / scale
      let rect: Rect
      let lines: Guide[] = []

      if (corner === null) {
        const candidate = { ...start, x: start.x + dx, y: start.y + dy }
        if (moveEvent.altKey) rect = candidate
        else {
          const snapped = snapMove(candidate, others, width, band.height, SNAP_MM)
          rect = { ...candidate, x: snapped.x, y: snapped.y }
          lines = snapped.guides
        }
        rect = clampRect(rect, width, band.height, min)
      } else {
        // Corners other than bottom-right move the origin, so resize from the mirrored delta.
        const sx = corner === 'nw' || corner === 'sw' ? -dx : dx
        const sy = corner === 'nw' || corner === 'ne' ? -dy : dy
        const lock = element.type === 'logo' || moveEvent.shiftKey
        let sized = resizeFromCorner(start, sx, sy, lock)
        if (!lock && !moveEvent.altKey && corner === 'se') {
          const snapped = snapResize(sized, others, width, band.height, SNAP_MM)
          sized = { ...sized, w: snapped.w, h: snapped.h }
          lines = snapped.guides
        }
        const x = corner === 'nw' || corner === 'sw' ? start.x + start.w - sized.w : start.x
        const y = corner === 'nw' || corner === 'ne' ? start.y + start.h - sized.h : start.y
        rect = fitInside({ x, y, w: sized.w, h: sized.h }, width, band.height, min, lock ? start.w / start.h : null)
      }

      draftRef.current = { id: element.id, rect }
      setDraft(draftRef.current)
      setGuides(lines)
    }

    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      if (started && draftRef.current) onPlace(draftRef.current.id, draftRef.current.rect)
      draftRef.current = null
      setDraft(null)
      setGuides([])
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  return (
    <div className="absolute inset-0 outline outline-1 -outline-offset-1 outline-sky-300/40" onPointerDown={(event) => event.target === event.currentTarget && onSelect(null)}>
      {band.elements.map((element) => {
        if (!element.visible) return null
        const rect = draft?.id === element.id ? draft.rect : element
        const shown = { ...element, ...rect }
        const content = freeContent(shown, data, layout, page, true)
        const selected = selectedId === element.id
        const editingText = editingId === element.id

        return (
          <div
            key={element.id}
            role="button"
            tabIndex={-1}
            aria-label={`${typeLabel(element.type)}${selected ? ' (selected)' : ''}`}
            onPointerDown={(event) => begin(event, element, null)}
            onDoubleClick={() => INLINE_TEXT.has(element.type) && (inlineBound || element.type === 'custom_text') && setEditingId(element.id)}
            className={cn(
              'group/el touch-none select-none',
              interactive && 'cursor-move',
              selected ? 'outline outline-2 outline-sky-500' : 'hover:outline hover:outline-1 hover:outline-sky-400/80',
            )}
            style={{ ...freeElementCss(shown), overflow: selected ? 'visible' : 'hidden' }}
          >
            <div style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
              {content ?? <span style={{ color: '#94A3B8', fontStyle: 'italic', fontSize: '8pt' }}>{typeLabel(element.type)} (empty)</span>}
            </div>

            {editingText && (
              <textarea
                autoFocus
                defaultValue={inlineValue(element)}
                aria-label={`Edit ${typeLabel(element.type)}`}
                onPointerDown={(event) => event.stopPropagation()}
                onBlur={(event) => {
                  onInlineText(element, event.target.value)
                  setEditingId(null)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setEditingId(null)
                  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey || element.type !== 'custom_text')) {
                    event.preventDefault()
                    event.currentTarget.blur()
                  }
                }}
                className="absolute inset-0 z-10 resize-none border-0 bg-white/95 p-0 outline outline-2 outline-sky-500"
                style={{ font: 'inherit', color: 'inherit', textAlign: 'inherit', lineHeight: 'inherit' }}
              />
            )}

            {selected && interactive && !editingText && (
              <>
                {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                  <span
                    key={corner}
                    aria-hidden
                    onPointerDown={(event) => begin(event, element, corner)}
                    className={cn(
                      'absolute z-10 size-[7px] rounded-[1px] border border-sky-600 bg-white',
                      corner === 'nw' && '-top-1 -left-1 cursor-nwse-resize',
                      corner === 'ne' && '-top-1 -right-1 cursor-nesw-resize',
                      corner === 'sw' && '-bottom-1 -left-1 cursor-nesw-resize',
                      corner === 'se' && '-right-1 -bottom-1 cursor-nwse-resize',
                    )}
                    style={{ zoom: 1 / zoom }}
                  />
                ))}
              </>
            )}
          </div>
        )
      })}

      {guides.map((guide) => (
        <div
          key={`${guide.axis}${guide.at}`}
          aria-hidden
          className="pointer-events-none absolute bg-fuchsia-500"
          style={guide.axis === 'x' ? { left: `${guide.at}mm`, top: '-4mm', bottom: '-4mm', width: 1 / zoom } : { top: `${guide.at}mm`, left: '-4mm', right: '-4mm', height: 1 / zoom }}
        />
      ))}
    </div>
  )
}

/** Clamp a resized box into the band; with a ratio, shrink both sides together so the shape is kept. */
function fitInside(rect: Rect, width: number, height: number, min: number, ratio: number | null): Rect {
  if (ratio === null) return clampRect(rect, width, height, min)
  let { w, h } = rect
  const x = Math.max(rect.x, 0)
  const y = Math.max(rect.y, 0)
  const scale = Math.min(1, (width - x) / w, (height - y) / h)
  w = Math.max(w * scale, min)
  h = Math.max(w / ratio, min)
  return clampRect({ x, y, w, h }, width, height, min)
}
