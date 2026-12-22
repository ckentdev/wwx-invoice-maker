// What each layout element looks like. The editing canvas, preview mode and the measuring pass all render
// through these functions, so the editor shows exactly the document that is paginated.
import type { CSSProperties, ReactNode } from 'react'
import { totalsLabel, visibleTotals, type DocumentData } from './document-data'
import { fontStack } from './fonts'
import { fixedLabel, tableColumns, type BlockElement, type ElementStyle, type FreeElement, type Layout } from './spec'

/** Gap below each body block, in millimetres. */
export const BLOCK_GAP = 4

const BORDER_MM = 0.3

/** Text styling only (no box), safe to repeat on every piece of a block. */
export function textCss(style: ElementStyle): CSSProperties {
  return {
    fontFamily: style.fontFamily ? fontStack(style.fontFamily) : undefined,
    fontSize: style.fontSize ? `${style.fontSize}pt` : undefined,
    fontWeight: style.fontWeight ?? undefined,
    color: style.color ?? undefined,
    textAlign: style.align ?? undefined,
    textTransform: style.uppercase ? 'uppercase' : undefined,
  }
}

/** Background, padding and border of an element's box. */
export function boxCss(style: ElementStyle): CSSProperties {
  const border = `${BORDER_MM}mm solid ${style.borderColor ?? '#D1D5DB'}`
  return {
    background: style.background ?? undefined,
    padding: style.padding ? `${style.padding}mm` : undefined,
    borderTop: style.border === 'all' || style.border === 'top' ? border : undefined,
    borderBottom: style.border === 'all' || style.border === 'bottom' ? border : undefined,
    borderLeft: style.border === 'all' ? border : undefined,
    borderRight: style.border === 'all' ? border : undefined,
  }
}

/** Height a block's box adds each time it appears on a page: its padding and borders. */
export function boxOverhead(style: ElementStyle): number {
  const sides = style.border === 'all' ? 2 : style.border === 'top' || style.border === 'bottom' ? 1 : 0
  return 2 * (style.padding ?? 0) + sides * BORDER_MM
}

export function documentCss(layout: Layout): CSSProperties {
  return {
    fontFamily: fontStack(layout.theme.fontFamily),
    fontSize: `${layout.theme.baseSize}pt`,
    color: layout.theme.textColor,
    lineHeight: 1.35,
  }
}

function Placeholder({ children }: { children: ReactNode }) {
  return <span style={{ color: '#6B7280', fontStyle: 'italic' }}>{children}</span>
}

function Labelled({ label, show, children }: { label: string | null | undefined; show: boolean | undefined; children: ReactNode }) {
  return (
    <>
      {show && label ? <span style={{ opacity: 0.65 }}>{label} </span> : null}
      {children}
    </>
  )
}

function Lines({ label, showLabel, lines, accent }: { label?: string | null; showLabel?: boolean; lines: string[]; accent: string }) {
  return (
    <div style={{ whiteSpace: 'pre-line' }}>
      {showLabel && label ? <div style={{ fontWeight: 600, color: accent, marginBottom: '0.8mm', fontSize: '0.92em', textTransform: 'uppercase', letterSpacing: '0.02em' }}>{label}</div> : null}
      {lines.join('\n')}
    </div>
  )
}

/** Content of a header or footer element. Returns null when there is nothing to show (e.g. no due date). */
export function freeContent(element: FreeElement, data: DocumentData, layout: Layout, page: { number: number; count: number }, editing: boolean): ReactNode {
  const { props } = element
  const accent = layout.theme.accentColor
  switch (element.type) {
    case 'logo':
      return data.logoUrl ? (
        <img src={data.logoUrl} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'contain', objectPosition: props.align ?? 'left' }} />
      ) : editing ? (
        <div style={{ display: 'grid', placeItems: 'center', height: '100%', border: '0.3mm dashed #CBD5E1', color: '#64748B', fontSize: '8pt' }}>Logo</div>
      ) : null
    case 'business_name':
      return data.businessName || (editing ? <Placeholder>Business name</Placeholder> : null)
    case 'invoice_title':
      return data.title
    case 'invoice_number':
      return (
        <Labelled label={props.label} show={props.showLabel}>
          {data.invoiceNumber}
        </Labelled>
      )
    case 'invoice_date':
      return (
        <Labelled label={props.label} show={props.showLabel}>
          {data.invoiceDate}
        </Labelled>
      )
    case 'due_date':
      return data.dueDate ? (
        <Labelled label={props.label} show={props.showLabel}>
          {data.dueDate}
        </Labelled>
      ) : null
    case 'sender':
      return data.senderLines.length ? <Lines label={props.label} showLabel={props.showLabel} lines={data.senderLines} accent={accent} /> : editing ? <Placeholder>Sender address</Placeholder> : null
    case 'recipient':
      return data.recipientLines.length ? <Lines label={props.label} showLabel={props.showLabel} lines={data.recipientLines} accent={accent} /> : editing ? <Placeholder>Client details</Placeholder> : null
    case 'reference':
      return data.reference.length ? (
        <div>
          {data.reference.map((row) => (
            <div key={row.key}>
              <span style={{ opacity: 0.65 }}>{fixedLabel('reference', props, row.key)}: </span>
              {row.value}
            </div>
          ))}
        </div>
      ) : editing ? (
        <Placeholder>Reference, PO, terms</Placeholder>
      ) : null
    case 'custom_text':
      return props.text ? <div style={{ whiteSpace: 'pre-line' }}>{props.text}</div> : editing ? <Placeholder>Text</Placeholder> : null
    case 'divider':
      return <div style={{ borderTop: `${props.thickness ?? 0.5}pt solid ${element.style.color ?? '#D1D5DB'}`, marginTop: '0.5mm' }} />
    case 'footer_text':
      return data.footerText || (editing ? <Placeholder>Footer text</Placeholder> : null)
    case 'page_number':
      if (!layout.page.pageNumbers) return null
      return props.format === 'page_x' ? `Page ${page.number}` : `Page ${page.number} of ${page.count}`
    default:
      return null
  }
}

export function freeElementCss(element: FreeElement): CSSProperties {
  return {
    position: 'absolute',
    left: `${element.x}mm`,
    top: `${element.y}mm`,
    width: `${element.w}mm`,
    height: `${element.h}mm`,
    overflow: 'hidden',
    boxSizing: 'border-box',
    ...textCss(element.style),
    ...boxCss(element.style),
  }
}

/** A piece of a body block that the paginator can move to the next page on its own. */
export interface Atom {
  key: string
  block: string
  /** Table rows render inside the block's table; other atoms render as blocks. */
  row: boolean
  node: ReactNode
}

export interface BlockFrame {
  block: BlockElement
  /** Table header row, repeated on every page the table continues onto. */
  tableHead?: ReactNode
  colgroup?: ReactNode
}

const cell: CSSProperties = { padding: '1.4mm 1.6mm', verticalAlign: 'top', textAlign: 'left' }
const num: CSSProperties = { ...cell, textAlign: 'right', whiteSpace: 'nowrap' }

function paragraphs(text: string): string[] {
  return text.split(/\r?\n/)
}

function textAtoms(block: BlockElement, text: string | null, accent: string, editing: boolean, placeholder: string): Atom[] {
  const label = block.props.showLabel && block.props.label ? (
    <div style={{ fontWeight: 600, color: accent, marginBottom: '1mm', textTransform: 'uppercase', letterSpacing: '0.02em', fontSize: '0.92em' }}>{block.props.label}</div>
  ) : null
  if (!text) {
    return editing ? [{ key: `${block.id}:empty`, block: block.id, row: false, node: (<div>{label}<Placeholder>{placeholder}</Placeholder></div>) }] : []
  }
  return paragraphs(text).map((line, index) => ({
    key: `${block.id}:${index}`,
    block: block.id,
    row: false,
    // The label stays with the first paragraph so it never ends a page on its own.
    node: (
      <div style={{ whiteSpace: 'pre-wrap', minHeight: '1em' }}>
        {index === 0 ? label : null}
        {line || ' '}
      </div>
    ),
  }))
}

/** Split every visible body block into atoms, plus the frame (table head, colgroup) each block renders in. */
export function bodyAtoms(layout: Layout, data: DocumentData, editing: boolean): { atoms: Atom[]; frames: Record<string, BlockFrame> } {
  const atoms: Atom[] = []
  const frames: Record<string, BlockFrame> = {}
  const accent = layout.theme.accentColor

  for (const block of layout.body.blocks) {
    if (!block.visible) continue
    frames[block.id] = { block }
    const { props } = block

    switch (block.type) {
      case 'introduction':
        atoms.push(...textAtoms(block, data.introduction, accent, editing, 'Introduction'))
        break
      case 'sender':
        atoms.push(...textAtoms(block, data.senderLines.join('\n') || null, accent, editing, 'Sender address'))
        break
      case 'recipient':
        atoms.push(...textAtoms(block, data.recipientLines.join('\n') || null, accent, editing, 'Client details'))
        break
      case 'notes':
        atoms.push(...textAtoms(block, data.notes, accent, editing, 'Notes'))
        break
      case 'payment_instructions':
        atoms.push(...textAtoms(block, data.paymentInstructions, accent, editing, 'Payment instructions'))
        break
      case 'terms':
        atoms.push(...textAtoms(block, data.terms, accent, editing, 'Terms and conditions'))
        break
      case 'custom_text':
        atoms.push(...textAtoms(block, props.text ?? null, accent, editing, 'Text'))
        break
      case 'divider':
        atoms.push({ key: block.id, block: block.id, row: false, node: <div style={{ borderTop: `${props.thickness ?? 0.5}pt solid ${block.style.color ?? '#D1D5DB'}` }} /> })
        break
      case 'signature':
        atoms.push({
          key: block.id,
          block: block.id,
          row: false,
          node: (
            <div style={{ paddingTop: '12mm', width: '65mm', marginLeft: block.style.align === 'right' ? 'auto' : block.style.align === 'center' ? 'auto' : undefined, marginRight: block.style.align === 'center' ? 'auto' : undefined }}>
              <div style={{ borderTop: '0.3mm solid currentColor', paddingTop: '1.5mm', fontSize: '0.92em', opacity: 0.8 }}>{props.label}</div>
            </div>
          ),
        })
        break
      case 'totals':
        atoms.push({ key: block.id, block: block.id, row: false, node: <Totals data={data} block={block} accent={accent} /> })
        break
      case 'line_items': {
        const columns = tableColumns(props, data.columns)
        const headStyle: CSSProperties = { background: props.headerBackground ?? undefined, color: props.headerColor ?? undefined, fontWeight: 600 }
        frames[block.id] = {
          block,
          colgroup: (
            <colgroup>
              {columns.map((column) => (
                <col key={column.id} style={column.width === null ? undefined : { width: `${column.width}mm` }} />
              ))}
            </colgroup>
          ),
          tableHead: (
            <tr style={headStyle}>
              {columns.map((column) => (
                <th key={column.id} style={column.numeric ? num : cell}>
                  {fixedLabel('line_items', props, column.label)}
                </th>
              ))}
            </tr>
          ),
        }
        if (data.items.length === 0) {
          atoms.push({ key: `${block.id}:empty`, block: block.id, row: true, node: <tr><td style={{ ...cell, color: '#6B7280', fontStyle: 'italic' }} colSpan={columns.length}>No line items</td></tr> })
        }
        data.items.forEach((item, index) => {
          atoms.push({
            key: `${block.id}:${index}`,
            block: block.id,
            row: true,
            node: (
              <tr style={{ background: props.striped && index % 2 === 1 ? '#F9FAFB' : undefined, borderBottom: '0.2mm solid #E5E7EB' }}>
                {columns.map((column) => (
                  <td key={column.id} style={{ ...(column.numeric ? num : cell), ...(column.id === 'description' ? { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } : column.id === 'amount' ? { fontWeight: 500 } : undefined) }}>
                    {item[column.field]}
                  </td>
                ))}
              </tr>
            ),
          })
        })
        break
      }
    }
  }

  return { atoms, frames }
}

function Totals({ data, block, accent }: { data: DocumentData; block: BlockElement; accent: string }) {
  const { props } = block
  const rows = visibleTotals(data.totals, props)
  const justify = block.style.align === 'left' ? 'flex-start' : block.style.align === 'center' ? 'center' : 'flex-end'
  return (
    <div style={{ display: 'flex', justifyContent: justify }}>
      <table style={{ width: '55%', borderCollapse: 'collapse' }}>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.kind}-${row.rate ?? ''}`} style={row.kind === 'total' ? { borderTop: `0.4mm solid ${accent}`, fontWeight: 700, fontSize: '1.15em' } : row.kind === 'due' ? { fontWeight: 600 } : undefined}>
              <td style={{ padding: row.kind === 'total' ? '2mm 1.6mm 1mm' : '0.8mm 1.6mm', opacity: row.kind === 'total' || row.kind === 'due' ? 1 : 0.75 }}>{totalsLabel(row, props)}</td>
              <td style={{ padding: row.kind === 'total' ? '2mm 1.6mm 1mm' : '0.8mm 1.6mm', textAlign: 'right', whiteSpace: 'nowrap' }}>{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
