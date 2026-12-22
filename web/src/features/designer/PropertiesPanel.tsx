import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Copy, Eye, EyeOff, MousePointerClick, Pencil, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox, Input, Select, Textarea } from '@/components/ui/form'
import { Choice, ColorField, NumberField, OrderList, PanelSection, Row } from './controls'
import { duplicateElement, moveBlock, placeElement, removeElement, updateElement } from './layout-ops'
import { findElement, fixedLabel, isRepeatable, SPEC, orderedColumns, typeLabel, type Align, type ColumnId, type ElementProps, type ElementStyle, type ElementType, type FixedLabel, type FreeElement, type FreeRegion } from './spec'
import type { PanelProps } from './ToolsPanel'

const ALIGNS: { value: Align; label: ReactNode; title: string }[] = [
  { value: 'left', label: <AlignLeft />, title: 'Align left' },
  { value: 'center', label: <AlignCenter />, title: 'Align center' },
  { value: 'right', label: <AlignRight />, title: 'Align right' },
]

/** Elements whose words come from the invoice itself, edited in the Details view. */
const DATA_BOUND = new Set(['business_name', 'invoice_title', 'invoice_number', 'invoice_date', 'due_date', 'sender', 'recipient', 'reference', 'introduction', 'line_items', 'totals', 'notes', 'payment_instructions', 'terms', 'footer_text', 'logo'])

export function PropertiesPanel({ layout, commit, selectedId, select, onEditDetails }: PanelProps & { onEditDetails?: () => void }) {
  const found = findElement(layout, selectedId)

  if (!found) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-body-sm text-text-muted">
        <MousePointerClick className="size-6" aria-hidden />
        <p>Select an element on the page or in the Elements list to change it.</p>
      </div>
    )
  }

  const { region, element } = found
  const free = region !== 'body' ? (element as FreeElement) : null
  const blockIndex = layout.body.blocks.findIndex((block) => block.id === element.id)
  const propKinds = SPEC.types[element.type].props
  const setStyle = (style: ElementStyle, key?: string) => commit(updateElement(layout, element.id, { style }), key)
  const setProps = (props: ElementProps, key?: string) => commit(updateElement(layout, element.id, { props }), key)
  const repeatable = isRepeatable(element.type)

  return (
    <div className="scrollbar-hairline h-full overflow-y-auto">
      <PanelSection title={typeLabel(element.type)}>
        <p className="text-xs text-text-muted">{SPEC.regions[region].label}</p>
        <div className="flex flex-wrap gap-1.5">
          <Button size="xs" onClick={() => commit(updateElement(layout, element.id, { visible: !element.visible }))}>
            {element.visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            {element.visible ? 'Hide' : 'Show'}
          </Button>
          {region === 'body' && (
            <>
              <Button size="xs" aria-label="Move up" title="Move up" disabled={blockIndex <= 0} onClick={() => commit(moveBlock(layout, blockIndex, blockIndex - 1))}>
                <ArrowUp aria-hidden />
              </Button>
              <Button size="xs" aria-label="Move down" title="Move down" disabled={blockIndex >= layout.body.blocks.length - 1} onClick={() => commit(moveBlock(layout, blockIndex, blockIndex + 1))}>
                <ArrowDown aria-hidden />
              </Button>
            </>
          )}
          {repeatable && (
            <Button
              size="xs"
              onClick={() => {
                const copy = duplicateElement(layout, element.id)
                if (copy) {
                  commit(copy.layout)
                  select(copy.id)
                }
              }}
            >
              <Copy aria-hidden />
              Duplicate
            </Button>
          )}
          {repeatable && (
            <Button
              size="xs"
              variant="danger"
              onClick={() => {
                commit(removeElement(layout, element.id))
                select(null)
              }}
            >
              <Trash2 aria-hidden />
              Delete
            </Button>
          )}
        </div>
        {DATA_BOUND.has(element.type) && onEditDetails && (
          <Button size="xs" variant="link" onClick={onEditDetails}>
            <Pencil aria-hidden />
            Edit the invoice content
          </Button>
        )}
      </PanelSection>

      {free && (
        <PanelSection title="Position and size">
          <div className="grid grid-cols-2 gap-2">
            {(['x', 'y', 'w', 'h'] as const).map((key) => (
              <div key={key}>
                <label htmlFor={`pos-${key}`} className="mb-1 block text-xs text-text-muted">
                  {{ x: 'Left', y: 'Top', w: 'Width', h: 'Height' }[key]}
                </label>
                <NumberField
                  id={`pos-${key}`}
                  value={free[key]}
                  min={key === 'w' || key === 'h' ? SPEC.limits.minElementSize : 0}
                  max={500}
                  step={0.5}
                  suffix="mm"
                  onCommit={(value) => value !== null && commit(placeElement(layout, region as FreeRegion, element.id, { x: free.x, y: free.y, w: free.w, h: free.h, [key]: value }))}
                />
              </div>
            ))}
          </div>
          <p className="text-xs text-text-muted">Arrow keys nudge by 1 mm (Shift: 5 mm). Hold Alt while dragging to turn off snapping. Ctrl+C and Ctrl+V copy and paste, Ctrl+D duplicates.</p>
        </PanelSection>
      )}

      {Object.keys(propKinds).length > 0 && (
        <PanelSection title="Content">
          {Object.entries(propKinds).map(([key, kind]) => {
            const name = key as keyof ElementProps
            // The merged column has its own heading; the separate Qty heading is not printed then.
            if (name === 'labelPriceQuantity' ? !element.props.mergePriceQuantity : name === 'labelQuantity' && element.props.mergePriceQuantity) return null
            if ((name === 'labelTotalExcl' && !element.props.showTotalExcl) || (name === 'labelTotalIncl' && !element.props.showTotalIncl)) return null
            const value = element.props[name]
            const id = `prop-${key}`
            switch (kind) {
              case 'label':
                return (
                  <Row key={key} label={labelTitle(element.type, name)} htmlFor={id}>
                    <Input id={id} className="h-8" maxLength={SPEC.limits.labelLength} placeholder={SPEC.types[element.type].defaults?.[name as FixedLabel]} defaultValue={(value as string | null) ?? ''} key={`${element.id}-${String(value)}`} onBlur={(event) => event.target.value !== (value ?? '') && setProps({ [name]: event.target.value })} />
                  </Row>
                )
              case 'text':
                return (
                  <div key={key} className="space-y-1">
                    <label htmlFor={id} className="text-xs text-text-muted">
                      Text
                    </label>
                    <Textarea id={id} rows={4} maxLength={SPEC.limits.textLength} defaultValue={(value as string | null) ?? ''} key={`${element.id}-${String(value)}`} onBlur={(event) => event.target.value !== (value ?? '') && setProps({ [name]: event.target.value })} />
                  </div>
                )
              case 'boolean':
                return (
                  <label key={key} className="flex items-center gap-2 text-body-sm">
                    <Checkbox checked={value === true || (value === undefined && name.startsWith('show') && !DEFAULT_OFF.has(name))} onCheckedChange={(checked) => setProps({ [name]: checked })} />
                    {PROP_LABELS[name] ?? name}
                  </label>
                )
              case 'align':
                return (
                  <Row key={key} label="Image align">
                    <Choice label="Image alignment" value={(value as Align | undefined) ?? 'left'} options={ALIGNS} onChange={(next) => setProps({ [name]: next })} />
                  </Row>
                )
              case 'thickness':
                return (
                  <Row key={key} label="Thickness" htmlFor={id}>
                    <NumberField id={id} value={value as number | undefined} min={SPEC.limits.thickness[0]} max={SPEC.limits.thickness[1]} step={0.25} suffix="pt" onCommit={(next) => next !== null && setProps({ [name]: next })} />
                  </Row>
                )
              case 'color':
                return (
                  <Row key={key} label={PROP_LABELS[name] ?? name} htmlFor={id}>
                    <ColorField id={id} nullable value={value as string | null | undefined} onCommit={(next) => setProps({ [name]: next }, `${element.id}-${key}`)} />
                  </Row>
                )
              case 'columnOrder': {
                const current = orderedColumns(element.props)
                const hidden = new Set(element.props.hiddenColumns ?? [])
                const shownCount = current.filter((column) => !hidden.has(column.id)).length
                const defaults = SPEC.tableColumns.map((column) => column.id)
                // Merged, the price column stands in for quantity too; the stored order always lists every column.
                const full = (ids: ColumnId[]) => (element.props.mergePriceQuantity ? ids.flatMap((id) => (id === SPEC.mergedPriceQuantity.id ? [SPEC.mergedPriceQuantity.replaces, id] : [id])) : ids)
                const move = (from: number, to: number) => {
                  const next = current.map((column) => column.id)
                  next.splice(to, 0, next.splice(from, 1)[0])
                  setProps({ columnOrder: full(next) })
                }
                return (
                  <OrderList
                    key={key}
                    label="Column order (left to right)"
                    items={current.map((column) => ({ id: column.id, label: fixedLabel('line_items', element.props, column.label), hidden: hidden.has(column.id), lastShown: shownCount === 1 && !hidden.has(column.id) }))}
                    onMove={move}
                    onToggle={(columnId) => setProps({ hiddenColumns: hidden.has(columnId as ColumnId) ? [...hidden].filter((hiddenId) => hiddenId !== columnId) : [...hidden, columnId as ColumnId] })}
                    onReset={() => setProps({ columnOrder: defaults })}
                    resetDisabled={full(current.map((column) => column.id)).every((id, index) => id === defaults[index])}
                  />
                )
              }
              case 'pageFormat':
                return (
                  <Row key={key} label="Format" htmlFor={id}>
                    <Select id={id} className="h-8" value={(value as string | undefined) ?? 'page_x_of_y'} onChange={(event) => setProps({ [name]: event.target.value as ElementProps['format'] })}>
                      <option value="page_x_of_y">Page 1 of 2</option>
                      <option value="page_x">Page 1</option>
                    </Select>
                  </Row>
                )
              default:
                return null
            }
          })}
        </PanelSection>
      )}

      <PanelSection title="Text">
        <Row label="Font" htmlFor="style-font">
          <Select id="style-font" className="h-8" value={element.style.fontFamily ?? ''} onChange={(event) => setStyle({ fontFamily: event.target.value || null })}>
            <option value="">Document font</option>
            {SPEC.fonts.map((font) => (
              <option key={font} value={font}>
                {font}
              </option>
            ))}
          </Select>
        </Row>
        <Row label="Size" htmlFor="style-size">
          <NumberField id="style-size" nullable placeholder={`${layout.theme.baseSize}`} value={element.style.fontSize} min={SPEC.limits.fontSize[0]} max={SPEC.limits.fontSize[1]} step={0.5} suffix="pt" onCommit={(value) => setStyle({ fontSize: value })} />
        </Row>
        <Row label="Weight" htmlFor="style-weight">
          <Select id="style-weight" className="h-8" value={String(element.style.fontWeight ?? '')} onChange={(event) => setStyle({ fontWeight: event.target.value ? Number(event.target.value) : null })}>
            <option value="">Default</option>
            {SPEC.fontWeights.map((weight) => (
              <option key={weight} value={weight}>
                {{ 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold' }[weight] ?? weight}
              </option>
            ))}
          </Select>
        </Row>
        <Row label="Color" htmlFor="style-color">
          <ColorField id="style-color" nullable fallback={layout.theme.textColor} value={element.style.color} onCommit={(value) => setStyle({ color: value }, `${element.id}-color`)} />
        </Row>
        <Row label="Align">
          <Choice label="Text alignment" value={element.style.align ?? 'left'} options={ALIGNS} onChange={(align) => setStyle({ align })} />
        </Row>
        <label className="flex items-center gap-2 text-body-sm">
          <Checkbox checked={element.style.uppercase === true} onCheckedChange={(checked) => setStyle({ uppercase: checked })} />
          Uppercase
        </label>
      </PanelSection>

      <PanelSection title="Box">
        <Row label="Background" htmlFor="style-background">
          <ColorField id="style-background" nullable fallback="#FFFFFF" value={element.style.background} onCommit={(value) => setStyle({ background: value }, `${element.id}-background`)} />
        </Row>
        <Row label="Padding" htmlFor="style-padding">
          <NumberField id="style-padding" nullable placeholder="0" value={element.style.padding} min={SPEC.limits.padding[0]} max={SPEC.limits.padding[1]} step={0.5} suffix="mm" onCommit={(value) => setStyle({ padding: value })} />
        </Row>
        <Row label="Border" htmlFor="style-border">
          <Select id="style-border" className="h-8" value={element.style.border ?? 'none'} onChange={(event) => setStyle({ border: event.target.value as ElementStyle['border'] })}>
            <option value="none">None</option>
            <option value="all">All sides</option>
            <option value="top">Top</option>
            <option value="bottom">Bottom</option>
          </Select>
        </Row>
        {element.style.border && element.style.border !== 'none' && (
          <Row label="Border color" htmlFor="style-border-color">
            <ColorField id="style-border-color" nullable fallback="#D1D5DB" value={element.style.borderColor} onCommit={(value) => setStyle({ borderColor: value }, `${element.id}-border`)} />
          </Row>
        )}
      </PanelSection>
    </div>
  )
}

/** "Label" for an element's own heading; renameable fixed wording is titled by its default ("Qty", "Tax"). */
function labelTitle(type: ElementType, name: keyof ElementProps): string {
  return SPEC.types[type].defaults?.[name as FixedLabel] ?? 'Label'
}

/** Switches that start off; the other "show…" switches start on. */
const DEFAULT_OFF = new Set<keyof ElementProps>(['showTotalExcl', 'showTotalIncl'])

const PROP_LABELS: Partial<Record<keyof ElementProps, string>> = {
  showLabel: 'Show label',
  striped: 'Striped rows',
  showSubtotal: 'Show subtotal',
  showDiscount: 'Show discount',
  showTax: 'Show tax',
  showCharges: 'Show extra charges',
  mergePriceQuantity: 'Price and quantity in one column',
  showTotalExcl: 'Show Total excl. VAT column',
  showTotalIncl: 'Show Total incl. VAT column',
  showNet: 'Show total excluding tax',
  showDue: 'Show amount due',
  headerBackground: 'Header fill',
  headerColor: 'Header text',
}
