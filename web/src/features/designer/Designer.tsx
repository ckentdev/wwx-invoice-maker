import { BookmarkPlus, Eye, LayoutTemplate, Minus, PanelLeft, PanelRight, PenLine, Plus, Redo2, ScanSearch, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Drawer } from '@/components/ui/dialog'
import { Select } from '@/components/ui/form'
import { Segmented, Tooltip } from '@/components/ui/menu'
import type { InvoiceTemplate } from '@/features/invoices/types'
import { SaveTemplateDialog, TemplatePickerDialog } from '@/features/templates/TemplateDialogs'
import type { DocumentData } from './document-data'
import { EditableBand } from './EditableBand'
import { PX_PER_MM } from './geometry'
import { InvoiceDocument } from './InvoiceDocument'
import { elementText } from './clipboard'
import { duplicateElement, pasteCopy, pasteText, placeElement, removeElement, updateElement, updatePage, type CopiedElement } from './layout-ops'
import { PropertiesPanel } from './PropertiesPanel'
import { findElement, isRepeatable, pageDimensions, SPEC, type FreeElement, type FreeRegion, type Layout } from './spec'
import { ToolsPanel, type ToolsTab } from './ToolsPanel'

const ZOOMS = [0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2]

export interface DesignerHistory {
  record: (before: Layout) => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
}

function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 900px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 900px)')
    const update = () => setWide(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return wide
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
}

/**
 * The visual invoice designer: tools on the left, the live pages in the middle and the selected element's
 * properties on the right. Every change goes through `onChange` (the form's layout_config) and the undo history.
 */
export function Designer({ layout, data, onChange, history, onEditDetails, onInlineText, inlineValue, templateId = null, onTemplateApplied, templateMode = false }: {
  layout: Layout
  data: DocumentData
  onChange: (next: Layout) => void
  history: DesignerHistory
  /** Absent while editing a template: there is no invoice content to go and edit. */
  onEditDetails?: () => void
  onInlineText?: (element: FreeElement, value: string) => void
  inlineValue?: (element: FreeElement) => string
  /** The template this invoice's design came from, if any. */
  templateId?: number | null
  onTemplateApplied?: (template: InvoiceTemplate) => void
  /** Editing a template itself: no template picker or "save as template", and text from the sample invoice is not editable in place. */
  templateMode?: boolean
}) {
  const wide = useWide()
  const [mode, setMode] = useState<'edit' | 'preview'>('edit')
  const [tab, setTab] = useState<ToolsTab>('elements')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  const [autoFit, setAutoFit] = useState(true)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [propsOpen, setPropsOpen] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false)
  const canvasRef = useRef<HTMLDivElement>(null)
  const lastRecord = useRef<{ key: string; at: number } | null>(null)
  // The element last copied here, with the text it put on the clipboard: pasting that same text pastes the element
  // (with its style); any other text becomes a new text element.
  const copied = useRef<{ copied: CopiedElement; text: string } | null>(null)
  const editing = mode === 'edit'
  const selected = findElement(layout, selectedId)

  /** Apply a change and record the previous layout; rapid changes with the same key (e.g. a colour picker drag) share one undo step. */
  const commit = useCallback(
    (next: Layout, coalesceKey?: string) => {
      const now = Date.now()
      const coalesce = coalesceKey && lastRecord.current?.key === coalesceKey && now - lastRecord.current.at < 1000
      if (!coalesce) history.record(layout)
      lastRecord.current = coalesceKey ? { key: coalesceKey, at: now } : null
      onChange(next)
    },
    [history, layout, onChange],
  )

  const select = useCallback(
    (id: string | null) => {
      setSelectedId(id)
      if (id && !wide) setPropsOpen(true)
    },
    [wide],
  )

  // Fit the page to the canvas width, following window and page-size changes until the user zooms by hand.
  const pageWidthPx = pageDimensions(layout.page).width * PX_PER_MM
  const fit = useCallback(() => {
    const available = (canvasRef.current?.clientWidth ?? 0) - 48
    if (available <= 0) return
    setZoom(Math.min(1.25, Math.max(0.3, Math.floor((available / pageWidthPx) * 100) / 100)))
  }, [pageWidthPx])
  useEffect(() => {
    const canvas = canvasRef.current
    if (!autoFit || !canvas) return
    const observer = new ResizeObserver(() => fit())
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [autoFit, fit])
  const zoomTo = (next: number) => {
    setAutoFit(false)
    setZoom(next)
  }

  // Keyboard: undo/redo, nudge, delete, deselect.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return
      const mod = event.ctrlKey || event.metaKey
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) history.redo()
        else history.undo()
        return
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        history.redo()
        return
      }
      if (!editing || !selected) return
      if (event.key === 'Escape') {
        setSelectedId(null)
        return
      }
      if (mod && event.key.toLowerCase() === 'd') {
        event.preventDefault()
        const copy = isRepeatable(selected.element.type) ? duplicateElement(layout, selected.element.id) : null
        if (copy) {
          commit(copy.layout)
          select(copy.id)
        }
        return
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        commit(isRepeatable(selected.element.type) ? removeElement(layout, selected.element.id) : updateElement(layout, selected.element.id, { visible: false }))
        setSelectedId(null)
        return
      }
      const step = event.shiftKey ? 5 : 1
      const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key]
      if (delta && selected.region !== 'body') {
        event.preventDefault()
        const element = selected.element as FreeElement
        commit(placeElement(layout, selected.region, element.id, { x: element.x + delta[0], y: element.y + delta[1], w: element.w, h: element.h }), `nudge-${element.id}`)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [commit, editing, history, layout, select, selected])

  // Copy and paste on the canvas. Typing fields, dialogs and a real text selection keep the browser's own behaviour.
  useEffect(() => {
    const ignored = (target: EventTarget | null) => isTyping(target) || (target instanceof HTMLElement && target.closest('[role="dialog"]') !== null)
    const onCopy = (event: ClipboardEvent) => {
      if (!editing || !selected || ignored(event.target) || window.getSelection()?.toString()) return
      const text = elementText(selected.element, data)
      if (!text && !isRepeatable(selected.element.type)) return
      event.preventDefault()
      event.clipboardData?.setData('text/plain', text)
      copied.current = { copied: { region: selected.region, element: structuredClone(selected.element) }, text }
      toast.success(text ? 'Copied' : 'Copied element')
    }
    const onPaste = (event: ClipboardEvent) => {
      if (!editing || ignored(event.target)) return
      const text = event.clipboardData?.getData('text/plain') ?? ''
      const held = copied.current
      const region = selected?.region ?? 'body'
      const afterId = selected?.element.id
      const result = (held && text === held.text ? pasteCopy(layout, held.copied, region, afterId) : null) ?? pasteText(layout, text, region, afterId)
      if (!result) {
        if (text.trim() || held) toast.error('There is no room for another element here.')
        return
      }
      event.preventDefault()
      commit(result.layout)
      select(result.id)
    }
    document.addEventListener('copy', onCopy)
    document.addEventListener('paste', onPaste)
    return () => {
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('paste', onPaste)
    }
  }, [commit, data, editing, layout, select, selected])

  const panelProps = { layout, commit, selectedId, select }
  const tools = <ToolsPanel {...panelProps} tab={tab} onTab={setTab} />
  const properties = <PropertiesPanel {...panelProps} onEditDetails={onEditDetails} />
  const zoomIndex = ZOOMS.findIndex((value) => value >= zoom - 0.001)

  return (
    <div className="flex h-[calc(100dvh-10.5rem)] min-h-[520px] flex-col overflow-hidden rounded-lg border border-border bg-surface">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border px-2 py-1.5">
        {!wide && (
          <Button size="icon" variant="ghost" aria-label="Open tools" title="Tools" onClick={() => setToolsOpen(true)}>
            <PanelLeft />
          </Button>
        )}
        <Tooltip content="Undo (Ctrl+Z)">
          <Button size="icon" variant="ghost" aria-label="Undo" disabled={!history.canUndo} onClick={history.undo}>
            <Undo2 />
          </Button>
        </Tooltip>
        <Tooltip content="Redo (Ctrl+Shift+Z)">
          <Button size="icon" variant="ghost" aria-label="Redo" disabled={!history.canRedo} onClick={history.redo}>
            <Redo2 />
          </Button>
        </Tooltip>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <Segmented
          value={mode}
          onChange={(next) => {
            setMode(next)
            if (next === 'preview') setSelectedId(null)
          }}
          options={[
            { value: 'edit', label: 'Edit', icon: <PenLine /> },
            { value: 'preview', label: 'Preview', icon: <Eye /> },
          ]}
        />
        {!templateMode && (
          <>
            <span className="mx-1 h-5 w-px bg-border" aria-hidden />
            <Tooltip content="Start from a template">
              <Button size="sm" variant="ghost" onClick={() => setTemplatesOpen(true)}>
                <LayoutTemplate aria-hidden />
                <span className="max-lg:sr-only">Templates</span>
              </Button>
            </Tooltip>
            <Tooltip content="Save this design as a template">
              <Button size="sm" variant="ghost" onClick={() => setSaveTemplateOpen(true)}>
                <BookmarkPlus aria-hidden />
                <span className="max-lg:sr-only">Save as template</span>
              </Button>
            </Tooltip>
          </>
        )}
        <span className="flex-1" />
        <Select aria-label="Page size" className="h-8 w-28" value={layout.page.size} onChange={(event) => commit(updatePage(layout, { size: event.target.value as Layout['page']['size'] }))}>
          {Object.entries(SPEC.pageSizes).map(([value, size]) => (
            <option key={value} value={value}>
              {size.label}
            </option>
          ))}
        </Select>
        <div className="flex items-center rounded-md border border-border">
          <Button size="icon" variant="ghost" aria-label="Zoom out" title="Zoom out" disabled={zoomIndex <= 0} onClick={() => zoomTo(ZOOMS[Math.max(0, zoomIndex - 1)])}>
            <Minus />
          </Button>
          <span className="w-12 text-center text-xs tabular-nums" aria-live="polite">
            {Math.round(zoom * 100)}%
          </span>
          <Button size="icon" variant="ghost" aria-label="Zoom in" title="Zoom in" disabled={zoom >= ZOOMS[ZOOMS.length - 1]} onClick={() => zoomTo(ZOOMS.find((value) => value > zoom + 0.001) ?? zoom)}>
            <Plus />
          </Button>
          <Button size="icon" variant="ghost" aria-label="Fit to width" title="Fit to width" onClick={() => (setAutoFit(true), fit())}>
            <ScanSearch />
          </Button>
        </div>
        {!wide && editing && (
          <Button size="icon" variant="ghost" aria-label="Open properties" title="Properties" onClick={() => setPropsOpen(true)}>
            <PanelRight />
          </Button>
        )}
      </div>

      <div className="flex min-h-0 flex-1">
        {wide && editing && <aside aria-label="Design tools" className="w-64 shrink-0 border-r border-border">{tools}</aside>}
        <div ref={canvasRef} role="region" aria-label="Invoice pages" tabIndex={0} className="scrollbar-thin relative min-w-0 flex-1 overflow-auto bg-canvas p-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary" onPointerDown={(event) => event.target === event.currentTarget && setSelectedId(null)}>
          <InvoiceDocument
            layout={layout}
            data={data}
            editing={editing}
            zoom={zoom}
            editor={
              editing
                ? {
                    selectedId,
                    onSelect: select,
                    renderBand: (region: FreeRegion, page) => (
                      <EditableBand
                        region={region}
                        layout={layout}
                        data={data}
                        page={page}
                        zoom={zoom}
                        selectedId={selectedId}
                        interactive={wide}
                        onSelect={select}
                        onGestureStart={() => history.record(layout)}
                        onPlace={(id, rect) => onChange(placeElement(layout, region, id, rect))}
                        onInlineText={(element, value) =>
                          element.type === 'custom_text' ? value !== (element.props.text ?? '') && commit(updateElement(layout, element.id, { props: { text: value } })) : onInlineText?.(element, value)
                        }
                        inlineValue={(element) => (element.type === 'custom_text' ? (element.props.text ?? '') : inlineValue?.(element) ?? '')}
                        inlineBound={!templateMode}
                      />
                    ),
                  }
                : undefined
            }
          />
        </div>
        {wide && editing && <aside aria-label="Properties" className="w-72 shrink-0 border-l border-border">{properties}</aside>}
      </div>

      <TemplatePickerDialog
        open={templatesOpen}
        onOpenChange={setTemplatesOpen}
        currentTemplateId={templateId}
        onApply={(template) => {
          commit(structuredClone(template.layout_config))
          setSelectedId(null)
          onTemplateApplied?.(template)
        }}
      />
      <SaveTemplateDialog open={saveTemplateOpen} onOpenChange={setSaveTemplateOpen} layout={layout} />

      {!wide && (
        <>
          <Drawer open={toolsOpen} onOpenChange={setToolsOpen} title="Design tools" width="max-w-xs">
            <div className="h-[calc(100dvh-4rem)]">{tools}</div>
          </Drawer>
          <Drawer open={propsOpen && editing} onOpenChange={setPropsOpen} title="Properties" width="max-w-xs">
            <div className="h-[calc(100dvh-4rem)]">{properties}</div>
          </Drawer>
        </>
      )}
    </div>
  )
}
