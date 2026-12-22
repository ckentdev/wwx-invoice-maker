// Pure layout edits. Each returns a new layout and never mutates its input, so every change can be pushed onto
// the undo history as-is.
import { clampRect, type Rect } from './geometry'
import { contentWidth, isRepeatable, SPEC, type BlockElement, type ElementProps, type ElementStyle, type ElementType, type FreeElement, type FreeRegion, type Layout, type RegionName } from './spec'

type ElementPatch = Partial<Omit<FreeElement, 'id' | 'type'>> & { style?: ElementStyle; props?: ElementProps }

export function updateElement(layout: Layout, id: string, patch: ElementPatch): Layout {
  const apply = <T extends BlockElement>(element: T): T =>
    element.id === id
      ? { ...element, ...patch, style: patch.style ? { ...element.style, ...patch.style } : element.style, props: patch.props ? { ...element.props, ...patch.props } : element.props }
      : element
  return {
    ...layout,
    header: { ...layout.header, elements: layout.header.elements.map(apply) },
    body: { blocks: layout.body.blocks.map(apply) },
    footer: { ...layout.footer, elements: layout.footer.elements.map(apply) },
  }
}

/** Move a free element, keeping it inside its band. */
export function placeElement(layout: Layout, region: FreeRegion, id: string, rect: Rect): Layout {
  const clamped = clampRect(rect, contentWidth(layout), layout[region].height, SPEC.limits.minElementSize)
  return updateElement(layout, id, clamped)
}

export function moveBlock(layout: Layout, from: number, to: number): Layout {
  const blocks = [...layout.body.blocks]
  if (from < 0 || from >= blocks.length || to < 0 || to >= blocks.length) return layout
  const [moved] = blocks.splice(from, 1)
  blocks.splice(to, 0, moved)
  return { ...layout, body: { blocks } }
}

export function removeElement(layout: Layout, id: string): Layout {
  return {
    ...layout,
    header: { ...layout.header, elements: layout.header.elements.filter((element) => element.id !== id) },
    body: { blocks: layout.body.blocks.filter((element) => element.id !== id) },
    footer: { ...layout.footer, elements: layout.footer.elements.filter((element) => element.id !== id) },
  }
}

function usedIds(layout: Layout): Set<string> {
  return new Set([...layout.header.elements, ...layout.body.blocks, ...layout.footer.elements].map((element) => element.id))
}

/** A short id unused in the layout, e.g. "custom_text-2". */
export function newId(layout: Layout, type: ElementType): string {
  const used = usedIds(layout)
  if (!used.has(type)) return type
  for (let n = 2; ; n++) if (!used.has(`${type}-${n}`)) return `${type}-${n}`
}

const DEFAULT_PROPS: Partial<Record<ElementType, ElementProps>> = {
  logo: { align: 'left' },
  custom_text: { text: 'Text' },
  divider: { thickness: 0.5 },
  invoice_number: { label: 'Invoice no.', showLabel: true },
  invoice_date: { label: 'Date', showLabel: true },
  due_date: { label: 'Due', showLabel: true },
  sender: { label: 'From', showLabel: false },
  recipient: { label: 'Bill to', showLabel: true },
  introduction: { label: 'Introduction', showLabel: false },
  line_items: { headerBackground: '#F3F4F6', headerColor: '#111827', striped: false },
  totals: { showSubtotal: true, showDiscount: true, showTax: true, showCharges: true },
  notes: { label: 'Notes', showLabel: true },
  payment_instructions: { label: 'Payment instructions', showLabel: true },
  terms: { label: 'Terms and conditions', showLabel: true },
  signature: { label: 'Authorized signature' },
  page_number: { format: 'page_x_of_y' },
}

const DEFAULT_SIZE: Partial<Record<ElementType, { w: number; h: number }>> = {
  logo: { w: 40, h: 16 },
  divider: { w: 80, h: 2 },
  custom_text: { w: 60, h: 8 },
  sender: { w: 80, h: 20 },
  recipient: { w: 80, h: 20 },
  reference: { w: 70, h: 18 },
  page_number: { w: 40, h: 6 },
}

/** Can another element of this type be added to the region? */
export function canAdd(layout: Layout, region: RegionName, type: ElementType): boolean {
  if (!SPEC.regions[region].types.includes(type)) return false
  const count = region === 'body' ? layout.body.blocks.length : layout[region].elements.length
  if (count >= (region === 'body' ? SPEC.limits.maxBlocks : SPEC.limits.maxFreeElements)) return false
  if (isRepeatable(type)) return true
  return ![...layout.header.elements, ...layout.body.blocks, ...layout.footer.elements].some((element) => element.type === type)
}

/** Add an element; free elements go to the top-left free spot of their band. Returns the layout and new id. */
export function addElement(layout: Layout, region: RegionName, type: ElementType): { layout: Layout; id: string } {
  const id = newId(layout, type)
  const base: BlockElement = { id, type, visible: true, style: {}, props: { ...(DEFAULT_PROPS[type] ?? {}) } }
  if (region === 'body') return { layout: { ...layout, body: { blocks: [...layout.body.blocks, base] } }, id }

  const band = layout[region]
  const size = DEFAULT_SIZE[type] ?? { w: 50, h: 6 }
  const rect = clampRect({ x: 0, y: Math.max(0, band.height - size.h), ...size }, contentWidth(layout), band.height, SPEC.limits.minElementSize)
  const element: FreeElement = { ...base, ...rect }
  return { layout: { ...layout, [region]: { ...band, elements: [...band.elements, element] } }, id }
}

export function duplicateElement(layout: Layout, id: string): { layout: Layout; id: string } | null {
  for (const region of ['header', 'footer'] as const) {
    const source = layout[region].elements.find((element) => element.id === id)
    if (source && isRepeatable(source.type)) {
      const copyId = newId(layout, source.type)
      const rect = clampRect({ x: source.x + 3, y: source.y + 3, w: source.w, h: source.h }, contentWidth(layout), layout[region].height, SPEC.limits.minElementSize)
      const copy: FreeElement = { ...structuredClone(source), id: copyId, ...rect }
      return { layout: { ...layout, [region]: { ...layout[region], elements: [...layout[region].elements, copy] } }, id: copyId }
    }
  }
  const index = layout.body.blocks.findIndex((block) => block.id === id)
  const block = layout.body.blocks[index]
  if (!block || !isRepeatable(block.type)) return null
  const copyId = newId(layout, block.type)
  const blocks = [...layout.body.blocks]
  blocks.splice(index + 1, 0, { ...structuredClone(block), id: copyId })
  return { layout: { ...layout, body: { blocks } }, id: copyId }
}

/** Keep every free element inside its band, e.g. after margins, page size or band height change. */
export function fitElements(layout: Layout): Layout {
  const width = contentWidth(layout)
  const fit = (region: FreeRegion) => layout[region].elements.map((element) => ({ ...element, ...clampRect(element, width, layout[region].height, SPEC.limits.minElementSize) }))
  return { ...layout, header: { ...layout.header, elements: fit('header') }, footer: { ...layout.footer, elements: fit('footer') } }
}

export function updatePage(layout: Layout, patch: Partial<Layout['page']>): Layout {
  return fitElements({ ...layout, page: { ...layout.page, ...patch, margins: { ...layout.page.margins, ...(patch.margins ?? {}) } } })
}

export function setBandHeight(layout: Layout, region: FreeRegion, height: number): Layout {
  const { minHeight = 0, maxHeight = 200 } = SPEC.regions[region]
  return fitElements({ ...layout, [region]: { ...layout[region], height: Math.min(Math.max(height, minHeight), maxHeight) } })
}

/** An element held for pasting, with the region it was copied from. */
export interface CopiedElement {
  region: RegionName
  element: BlockElement | FreeElement
}

/** Put the new body block straight after `afterId` instead of at the end. */
function placeAfter(layout: Layout, id: string, afterId: string | undefined): Layout {
  const blocks = layout.body.blocks
  const from = blocks.findIndex((block) => block.id === id)
  const anchor = blocks.findIndex((block) => block.id === afterId)
  return from < 0 || anchor < 0 ? layout : moveBlock(layout, from, from < anchor ? anchor : anchor + 1)
}

/**
 * Paste a copy of an element (text and dividers; other elements are one per invoice) into a region, with its
 * style and properties. A free element pasted into the band it came from lands 3 mm down and right of the
 * original; in the body it goes after `afterId`. Null when it cannot be added (type not allowed there, or limit).
 */
export function pasteCopy(layout: Layout, copied: CopiedElement, region: RegionName, afterId?: string): { layout: Layout; id: string } | null {
  const { element } = copied
  if (!canAdd(layout, region, element.type)) return null
  const added = addElement(layout, region, element.type)
  let next = updateElement(added.layout, added.id, { visible: element.visible, style: structuredClone(element.style), props: structuredClone(element.props) })
  if (region !== 'body' && copied.region === region && 'x' in element) {
    next = updateElement(next, added.id, clampRect({ x: element.x + 3, y: element.y + 3, w: element.w, h: element.h }, contentWidth(next), next[region].height, SPEC.limits.minElementSize))
  }
  return { layout: region === 'body' ? placeAfter(next, added.id, afterId) : next, id: added.id }
}

/** Paste plain text as a new text element: in the body after `afterId`, or at the bottom-left of a free band. */
export function pasteText(layout: Layout, text: string, region: RegionName, afterId?: string): { layout: Layout; id: string } | null {
  const clean = text.replace(/\r\n?/g, '\n').slice(0, SPEC.limits.textLength)
  if (!clean.trim() || !canAdd(layout, region, 'custom_text')) return null
  const added = addElement(layout, region, 'custom_text')
  let next = updateElement(added.layout, added.id, { props: { text: clean } })
  if (region !== 'body') {
    const h = Math.min(layout[region].height, 4 + 4.5 * clean.split('\n').length)
    next = updateElement(next, added.id, clampRect({ x: 0, y: layout[region].height - h, w: 80, h }, contentWidth(next), next[region].height, SPEC.limits.minElementSize))
  }
  return { layout: region === 'body' ? placeAfter(next, added.id, afterId) : next, id: added.id }
}
