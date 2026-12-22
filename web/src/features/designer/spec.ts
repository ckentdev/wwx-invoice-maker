// The invoice layout contract (layout_config version 1), shared with the API's validator through
// shared/layout-spec.json and shared/default-layout.json. Lengths are millimetres; font sizes are points.
import defaultLayoutJson from '../../../../shared/default-layout.json'
import specJson from '../../../../shared/layout-spec.json'

export type PageSize = 'A4' | 'Letter'
export type Orientation = 'portrait' | 'landscape'
export type RegionName = 'header' | 'body' | 'footer'
export type FreeRegion = 'header' | 'footer'
export type Align = 'left' | 'center' | 'right'
export type Border = 'none' | 'all' | 'top' | 'bottom'

export type ElementType =
  | 'logo'
  | 'business_name'
  | 'invoice_title'
  | 'invoice_number'
  | 'invoice_date'
  | 'due_date'
  | 'sender'
  | 'recipient'
  | 'reference'
  | 'custom_text'
  | 'divider'
  | 'introduction'
  | 'line_items'
  | 'totals'
  | 'notes'
  | 'payment_instructions'
  | 'terms'
  | 'signature'
  | 'footer_text'
  | 'page_number'

export interface ElementStyle {
  fontFamily?: string | null
  fontSize?: number | null
  fontWeight?: number | null
  color?: string | null
  align?: Align | null
  background?: string | null
  padding?: number | null
  border?: Border | null
  borderColor?: string | null
  uppercase?: boolean
}

/** Per-type options; which keys a type accepts is listed in the spec. Empty text may come back as null. */
export interface ElementProps {
  align?: Align
  label?: string | null
  showLabel?: boolean
  text?: string | null
  thickness?: number
  headerBackground?: string | null
  headerColor?: string | null
  striped?: boolean
  showSubtotal?: boolean
  showDiscount?: boolean
  showTax?: boolean
  showCharges?: boolean
  showNet?: boolean
  showDue?: boolean
  format?: 'page_x_of_y' | 'page_x'
  /** Line item table: every column once, in print order. Absent means the default order. */
  columnOrder?: ColumnId[]
  /** Line item table: columns left out of the printed table (at least one always remains). */
  hiddenColumns?: ColumnId[]
  /** Line item table: show "unit price x quantity" as one column instead of two. */
  mergePriceQuantity?: boolean
  /** Line item table: add a "Total excl. VAT" column (the line amount without tax). */
  showTotalExcl?: boolean
  labelTotalExcl?: string | null
  /** Line item table: add a "Total incl. VAT" column (the line amount with tax applied). */
  showTotalIncl?: boolean
  labelTotalIncl?: string | null
  labelPriceQuantity?: string | null
  // Renameable fixed wording; empty means the default in SPEC.types[type].defaults.
  labelReference?: string | null
  labelPurchaseOrder?: string | null
  labelPaymentTerms?: string | null
  labelCode?: string | null
  labelDescription?: string | null
  labelQuantity?: string | null
  labelUnit?: string | null
  labelUnitPrice?: string | null
  labelDiscount?: string | null
  labelTax?: string | null
  labelAmount?: string | null
  labelSubtotal?: string | null
  labelCharges?: string | null
  labelNet?: string | null
  labelTotal?: string | null
  labelDue?: string | null
}

export type ColumnId = 'code' | 'description' | 'quantity' | 'unit' | 'unit_price' | 'discount' | 'tax' | 'amount' | 'total_excl' | 'total_incl'

/** A line item table column as defined in shared/layout-spec.json; `field` is the DocumentItem key it prints. */
export interface TableColumn {
  id: ColumnId
  field: 'code' | 'description' | 'quantity' | 'unit' | 'unitPrice' | 'priceQuantity' | 'discount' | 'taxRate' | 'amount' | 'totalExcl' | 'totalIncl'
  label: FixedLabel
  /** Width in mm; null columns share what is left. */
  width: number | null
  numeric: boolean
  /** Printed only while this element prop is on (for columns that are off by default). */
  enabledBy?: 'showTotalExcl' | 'showTotalIncl'
}

export type FixedLabel = Extract<keyof ElementProps, `label${string}`>

export interface BlockElement {
  id: string
  type: ElementType
  visible: boolean
  style: ElementStyle
  props: ElementProps
}

export interface FreeElement extends BlockElement {
  x: number
  y: number
  w: number
  h: number
}

export interface Layout {
  version: 1
  page: { size: PageSize; orientation: Orientation; margins: { top: number; right: number; bottom: number; left: number }; pageNumbers: boolean }
  theme: { fontFamily: string; baseSize: number; textColor: string; accentColor: string }
  header: { height: number; elements: FreeElement[] }
  body: { blocks: BlockElement[] }
  footer: { height: number; elements: FreeElement[] }
}

type PropKind = 'align' | 'boolean' | 'label' | 'text' | 'thickness' | 'color' | 'pageFormat' | 'columnOrder' | 'columnList'

interface Spec {
  version: number
  pageSizes: Record<PageSize, { label: string; width: number; height: number }>
  fonts: string[]
  regions: Record<RegionName, { label: string; placement: 'free' | 'flow'; minHeight?: number; maxHeight?: number; types: ElementType[] }>
  repeatable: ElementType[]
  tableColumns: TableColumn[]
  /** The single column that stands in for unit price and quantity when they are merged; it takes the price's place. */
  mergedPriceQuantity: TableColumn & { replaces: ColumnId }
  types: Record<ElementType, { label: string; props: Partial<Record<keyof ElementProps, PropKind>>; defaults?: Partial<Record<FixedLabel, string>> }>
  limits: {
    margin: [number, number]
    baseSize: [number, number]
    fontSize: [number, number]
    padding: [number, number]
    thickness: [number, number]
    minElementSize: number
    maxFreeElements: number
    maxBlocks: number
    labelLength: number
    textLength: number
  }
  fontWeights: number[]
  aligns: Align[]
  borders: Border[]
  pageFormats: string[]
}

export const SPEC = specJson as unknown as Spec

const DEFAULT_LAYOUT = defaultLayoutJson as unknown as Layout

/**
 * The table's columns in print order: the user's arrangement, with any column it leaves out (or an unreadable
 * arrangement) falling back to its default place. `visible` marks the optional columns this invoice hides.
 */
export function tableColumns(props: ElementProps, visible: Partial<Record<ColumnId, boolean>> = {}): TableColumn[] {
  const all = orderedColumns(props)
  const hidden = new Set(props.hiddenColumns ?? [])
  const shown = all.filter((column) => visible[column.id] !== false && !hidden.has(column.id))
  // A table with every column hidden would be empty, so the description stays.
  return shown.length > 0 ? shown : all.filter((column) => column.id === 'description')
}

/** Every column that can be arranged right now, hidden ones included: the user's order, merge applied, optional columns only when switched on. */
export function orderedColumns(props: ElementProps): TableColumn[] {
  const byId = new Map(SPEC.tableColumns.map((column) => [column.id, column]))
  const order = [...new Set([...(props.columnOrder ?? []).filter((id) => byId.has(id)), ...byId.keys()])]
  const { replaces, ...merged } = SPEC.mergedPriceQuantity
  return order
    .filter((id) => !(props.mergePriceQuantity && id === replaces))
    .map((id) => (props.mergePriceQuantity && id === merged.id ? merged : byId.get(id)!))
    .filter((column) => !column.enabledBy || props[column.enabledBy] === true)
}

/** An element's wording for a fixed label: what the user typed in the designer, or the spec's default. */
export function fixedLabel(type: ElementType, props: ElementProps, key: FixedLabel): string {
  return props[key]?.trim() || SPEC.types[type].defaults?.[key] || ''
}

/** A fresh copy of the layout new invoices start with. */
export function defaultLayout(): Layout {
  return structuredClone(DEFAULT_LAYOUT)
}

export function pageDimensions(page: Layout['page']): { width: number; height: number } {
  const size = SPEC.pageSizes[page.size]
  return page.orientation === 'landscape' ? { width: size.height, height: size.width } : { width: size.width, height: size.height }
}

/** The printable width between the left and right margins. */
export function contentWidth(layout: Layout): number {
  return pageDimensions(layout.page).width - layout.page.margins.left - layout.page.margins.right
}

/** Height left for the body on a page after margins, footer and (on the first page) the header. */
export function bodyHeight(layout: Layout, firstPage: boolean): number {
  const { height } = pageDimensions(layout.page)
  const { top, bottom } = layout.page.margins
  return height - top - bottom - layout.footer.height - (firstPage ? layout.header.height : 0)
}

export function typeLabel(type: ElementType): string {
  return SPEC.types[type]?.label ?? type
}

export function isRepeatable(type: ElementType): boolean {
  return SPEC.repeatable.includes(type)
}

/** Every element and block, with the region it lives in. */
export function allElements(layout: Layout): { region: RegionName; element: BlockElement | FreeElement }[] {
  return [
    ...layout.header.elements.map((element) => ({ region: 'header' as const, element })),
    ...layout.body.blocks.map((element) => ({ region: 'body' as const, element })),
    ...layout.footer.elements.map((element) => ({ region: 'footer' as const, element })),
  ]
}

export function findElement(layout: Layout, id: string | null): { region: RegionName; element: BlockElement | FreeElement } | null {
  if (!id) return null
  return allElements(layout).find((entry) => entry.element.id === id) ?? null
}
