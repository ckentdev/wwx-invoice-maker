import { cloneElement, Fragment, isValidElement, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import type { DocumentData } from './document-data'
import { useLayoutFonts } from './fonts'
import { PX_PER_MM } from './geometry'
import { paginate } from './paginate'
import { BLOCK_GAP, bodyAtoms, boxCss, boxOverhead, documentCss, freeContent, freeElementCss, textCss, type Atom, type BlockFrame } from './render'
import { bodyHeight, contentWidth, pageDimensions, type FreeRegion, type Layout } from './spec'

export interface PageInfo {
  number: number
  count: number
}

export interface DocumentEditor {
  selectedId: string | null
  onSelect: (id: string | null) => void
  /** The interactive header or footer band; only the first page's bands are editable. */
  renderBand: (region: FreeRegion, page: PageInfo) => ReactNode
}

interface Measurements {
  atoms: Record<string, number>
  heads: Record<string, number>
}

/**
 * The invoice as printed pages. Body content is measured at true size off-screen, then packed onto pages; the
 * header band sits on the first page and the footer band on every page. With `editor`, blocks are selectable and
 * the bands are interactive.
 */
export function InvoiceDocument({ layout, data, editing, zoom = 1, editor, className }: { layout: Layout; data: DocumentData; editing: boolean; zoom?: number; editor?: DocumentEditor; className?: string }) {
  const fontsReady = useLayoutFonts(layout)
  const { atoms, frames } = useMemo(() => bodyAtoms(layout, data, editing), [layout, data, editing])
  const measureRef = useRef<HTMLDivElement>(null)
  const [measured, setMeasured] = useState<Measurements | null>(null)

  useLayoutEffect(() => {
    const root = measureRef.current
    if (!root) return
    const next: Measurements = { atoms: {}, heads: {} }
    root.querySelectorAll<HTMLElement>('[data-atom]').forEach((element) => {
      next.atoms[element.dataset.atom!] = element.getBoundingClientRect().height / PX_PER_MM
    })
    root.querySelectorAll<HTMLElement>('[data-head]').forEach((element) => {
      next.heads[element.dataset.head!] = element.getBoundingClientRect().height / PX_PER_MM
    })
    setMeasured((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next))
  }, [atoms, frames, layout, fontsReady])

  const pages = useMemo(() => {
    if (!measured) return [atoms.map((atom) => atom.key)]
    const spacing = Object.fromEntries(
      Object.values(frames).map((frame) => [frame.block.id, { overhead: boxOverhead(frame.block.style) + (measured.heads[frame.block.id] ?? 0), gap: BLOCK_GAP }]),
    )
    return paginate(
      atoms.map((atom) => ({ key: atom.key, block: atom.block, height: measured.atoms[atom.key] ?? 0 })),
      spacing,
      bodyHeight(layout, true),
      bodyHeight(layout, false),
    )
  }, [atoms, frames, measured, layout])

  const byKey = useMemo(() => new Map(atoms.map((atom) => [atom.key, atom])), [atoms])
  const width = contentWidth(layout)

  return (
    <div className={className}>
      {/* Off-screen measuring pass at true size, laid out exactly like a page body. */}
      <div ref={measureRef} aria-hidden style={{ ...documentCss(layout), position: 'absolute', left: -10000, top: 0, width: `${width}mm`, visibility: 'hidden', pointerEvents: 'none' }}>
        {Object.values(frames).map((frame) => (
          <BlockGroup key={frame.block.id} frame={frame} atoms={atoms.filter((atom) => atom.block === frame.block.id)} measure />
        ))}
      </div>

      <div style={{ zoom }} className="flex flex-col items-center gap-6">
        {pages.map((keys, index) => (
          <Page key={index} layout={layout} data={data} editing={editing} editor={editor} page={{ number: index + 1, count: pages.length }}>
            {groupByBlock(keys.map((key) => byKey.get(key)).filter((atom): atom is Atom => atom !== undefined)).map((group) => (
              <BlockGroup key={`${group[0].block}:${group[0].key}`} frame={frames[group[0].block]} atoms={group} editor={editor} />
            ))}
          </Page>
        ))}
      </div>
    </div>
  )
}

function groupByBlock(atoms: Atom[]): Atom[][] {
  const groups: Atom[][] = []
  for (const atom of atoms) {
    const last = groups[groups.length - 1]
    if (last && last[0].block === atom.block) last.push(atom)
    else groups.push([atom])
  }
  return groups
}

function Page({ layout, data, editing, editor, page, children }: { layout: Layout; data: DocumentData; editing: boolean; editor?: DocumentEditor; page: PageInfo; children: ReactNode }) {
  const { width, height } = pageDimensions(layout.page)
  const { top, left, bottom } = layout.page.margins
  const first = page.number === 1
  const bandStyle = (region: FreeRegion, topMm: number) => ({ position: 'absolute' as const, left: `${left}mm`, top: `${topMm}mm`, width: `${contentWidth(layout)}mm`, height: `${layout[region].height}mm` })
  const band = (region: FreeRegion) => (editor && first ? editor.renderBand(region, page) : <StaticBand region={region} layout={layout} data={data} page={page} editing={editing} />)

  return (
    <section
      aria-label={`Page ${page.number} of ${page.count}`}
      className="invoice-page relative shrink-0 overflow-hidden bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12),0_8px_24px_rgba(0,0,0,0.08)]"
      style={{ ...documentCss(layout), width: `${width}mm`, height: `${height}mm` }}
      onPointerDown={editor ? (event) => event.target === event.currentTarget && editor.onSelect(null) : undefined}
    >
      {editing && (
        <div aria-hidden className="pointer-events-none absolute border border-dashed border-sky-400/50" style={{ left: `${left}mm`, top: `${top}mm`, right: `${layout.page.margins.right}mm`, bottom: `${bottom}mm` }} />
      )}
      {first && <div style={bandStyle('header', top)}>{band('header')}</div>}
      <div style={{ position: 'absolute', left: `${left}mm`, top: `${top + (first ? layout.header.height : 0)}mm`, width: `${contentWidth(layout)}mm`, height: `${bodyHeight(layout, first)}mm`, overflow: 'hidden' }}>{children}</div>
      <div style={bandStyle('footer', height - bottom - layout.footer.height)}>{band('footer')}</div>
    </section>
  )
}

/** A non-interactive header or footer band. */
export function StaticBand({ region, layout, data, page, editing }: { region: FreeRegion; layout: Layout; data: DocumentData; page: PageInfo; editing: boolean }) {
  return (
    <>
      {layout[region].elements.map((element) => {
        if (!element.visible) return null
        const content = freeContent(element, data, layout, page, editing)
        return content === null ? null : (
          <div key={element.id} style={freeElementCss(element)}>
            {content}
          </div>
        )
      })}
    </>
  )
}

function BlockGroup({ frame, atoms, editor, measure = false }: { frame: BlockFrame; atoms: Atom[]; editor?: DocumentEditor; measure?: boolean }) {
  const { block } = frame
  const selected = editor?.selectedId === block.id
  const tag = (atom: Atom) =>
    measure && atom.row && isValidElement(atom.node) ? cloneElement(atom.node as ReactElement<{ 'data-atom'?: string }>, { 'data-atom': atom.key }) : atom.node

  return (
    <div
      data-block-id={block.id}
      onClick={editor ? (event) => (event.stopPropagation(), editor.onSelect(block.id)) : undefined}
      className={cn(editor && 'cursor-pointer outline-offset-[0.6mm] hover:outline hover:outline-1 hover:outline-sky-400/70', selected && 'outline outline-2 outline-sky-500 hover:outline-2 hover:outline-sky-500')}
      style={{ ...textCss(block.style), ...boxCss(block.style), marginBottom: `${BLOCK_GAP}mm` }}
    >
      {frame.tableHead ? (
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          {frame.colgroup}
          <thead data-head={measure ? block.id : undefined}>{frame.tableHead}</thead>
          <tbody>
            {atoms.map((atom) => (
              <Fragment key={atom.key}>{tag(atom)}</Fragment>
            ))}
          </tbody>
        </table>
      ) : (
        atoms.map((atom) => (
          <div key={atom.key} data-atom={measure ? atom.key : undefined}>
            {atom.node}
          </div>
        ))
      )}
    </div>
  )
}
