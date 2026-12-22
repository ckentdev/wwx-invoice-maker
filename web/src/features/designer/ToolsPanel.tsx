import { closestCenter, DndContext, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Eye, EyeOff, FileText, GripVertical, Layers, Palette, Plus, RotateCcw, Rows3, type LucideIcon } from 'lucide-react'
import { useRef, useState, type KeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/dialog'
import { Checkbox, Select } from '@/components/ui/form'
import { DropdownMenu, MenuItem } from '@/components/ui/menu'
import { cn } from '@/lib/utils'
import { ColorField, NumberField, PanelSection, Row } from './controls'
import { addElement, canAdd, moveBlock, setBandHeight, updateElement, updatePage } from './layout-ops'
import { defaultLayout, SPEC, typeLabel, type BlockElement, type Layout, type RegionName } from './spec'

export type ToolsTab = 'elements' | 'layout' | 'style' | 'page'

export interface PanelProps {
  layout: Layout
  commit: (next: Layout, coalesceKey?: string) => void
  selectedId: string | null
  select: (id: string | null) => void
}

const TABS: { value: ToolsTab; label: string; icon: LucideIcon }[] = [
  { value: 'elements', label: 'Elements', icon: Layers },
  { value: 'layout', label: 'Layout', icon: Rows3 },
  { value: 'style', label: 'Style', icon: Palette },
  { value: 'page', label: 'Page', icon: FileText },
]

/**
 * Icon-over-label tabs that share the panel width on one row. Follows the ARIA tabs pattern: arrow keys, Home
 * and End move between tabs and only the active tab is in the Tab order.
 */
function ToolTabs({ value, onChange }: { value: ToolsTab; onChange: (tab: ToolsTab) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const last = TABS.length - 1
    const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key]
    if (next === undefined) return
    event.preventDefault()
    onChange(TABS[next].value)
    refs.current[next]?.focus()
  }

  return (
    <div role="tablist" aria-label="Design tools" className="grid shrink-0 grid-cols-4 gap-1 border-b border-border p-1.5">
      {TABS.map((tab, index) => {
        const active = tab.value === value
        return (
          <button
            key={tab.value}
            ref={(element) => {
              refs.current[index] = element
            }}
            type="button"
            role="tab"
            id={`tools-tab-${tab.value}`}
            aria-selected={active}
            aria-controls="tools-panel"
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              'flex min-w-0 flex-col items-center gap-1 rounded-md px-1 py-1.5 text-[11px] leading-none font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary',
              active ? 'bg-primary-subtle text-primary' : 'text-text-muted hover:bg-surface-hover hover:text-text',
            )}
          >
            <tab.icon className="size-4" aria-hidden strokeWidth={active ? 2.25 : 1.75} />
            <span className="max-w-full truncate">{tab.label}</span>
          </button>
        )
      })}
    </div>
  )
}

export function ToolsPanel({ tab, onTab, ...props }: PanelProps & { tab: ToolsTab; onTab: (tab: ToolsTab) => void }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ToolTabs value={tab} onChange={onTab} />
      <div id="tools-panel" role="tabpanel" aria-labelledby={`tools-tab-${tab}`} className="scrollbar-hairline min-h-0 flex-1 overflow-y-auto">
        {tab === 'elements' && <ElementsTab {...props} />}
        {tab === 'layout' && <LayoutTab {...props} />}
        {tab === 'style' && <StyleTab {...props} />}
        {tab === 'page' && <PageTab {...props} />}
      </div>
    </div>
  )
}

function elementName(element: BlockElement): string {
  if (element.type === 'custom_text' && element.props.text) return `Text: ${element.props.text.slice(0, 24)}`
  return typeLabel(element.type)
}

function ElementRow({ element, selected, onSelect, onToggle }: { element: BlockElement; selected: boolean; onSelect: () => void; onToggle: () => void }) {
  return (
    <li className={cn('group flex items-center gap-1 rounded-md pr-1', selected ? 'bg-primary-subtle text-primary' : 'hover:bg-surface-hover')}>
      <button type="button" onClick={onSelect} className={cn('min-w-0 flex-1 truncate px-2 py-1.5 text-left text-body-sm', !element.visible && 'text-text-muted line-through')}>
        {elementName(element)}
      </button>
      <button
        type="button"
        onClick={onToggle}
        aria-label={element.visible ? `Hide ${elementName(element)}` : `Show ${elementName(element)}`}
        title={element.visible ? 'Hide' : 'Show'}
        className="grid size-6 place-items-center rounded-sm text-text-muted hover:bg-surface hover:text-text"
      >
        {element.visible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
      </button>
    </li>
  )
}

function ElementsTab({ layout, commit, selectedId, select }: PanelProps) {
  const regions: { region: RegionName; elements: BlockElement[] }[] = [
    { region: 'header', elements: layout.header.elements },
    { region: 'body', elements: layout.body.blocks },
    { region: 'footer', elements: layout.footer.elements },
  ]

  return (
    <>
      {regions.map(({ region, elements }) => {
        const addable = SPEC.regions[region].types.filter((type) => canAdd(layout, region, type))
        return (
          <PanelSection
            key={region}
            title={SPEC.regions[region].label}
            actions={
              addable.length > 0 && (
                <DropdownMenu
                  align="end"
                  trigger={
                    <Button size="xs" variant="ghost" aria-label={`Add to ${SPEC.regions[region].label.toLowerCase()}`}>
                      <Plus aria-hidden />
                      Add
                    </Button>
                  }
                >
                  {addable.map((type) => (
                    <MenuItem
                      key={type}
                      onSelect={() => {
                        const added = addElement(layout, region, type)
                        commit(added.layout)
                        select(added.id)
                      }}
                    >
                      {typeLabel(type)}
                    </MenuItem>
                  ))}
                </DropdownMenu>
              )
            }
          >
            <ul className="space-y-0.5">
              {elements.map((element) => (
                <ElementRow
                  key={element.id}
                  element={element}
                  selected={selectedId === element.id}
                  onSelect={() => select(element.id)}
                  onToggle={() => commit(updateElement(layout, element.id, { visible: !element.visible }))}
                />
              ))}
            </ul>
          </PanelSection>
        )
      })}
    </>
  )
}

function SortableBlock({ block, selected, onSelect }: { block: BlockElement; selected: boolean; onSelect: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: block.id })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('flex items-center gap-1 rounded-md border border-border bg-surface', selected && 'border-primary', isDragging && 'z-10 shadow-md')}
    >
      <button type="button" className="grid h-9 w-7 shrink-0 cursor-grab touch-none place-items-center text-text-muted active:cursor-grabbing" aria-label={`Reorder ${elementName(block)}`} {...attributes} {...listeners}>
        <GripVertical className="size-4" />
      </button>
      <button type="button" onClick={onSelect} className={cn('min-w-0 flex-1 truncate py-2 pr-2 text-left text-body-sm', !block.visible && 'text-text-muted line-through')}>
        {elementName(block)}
      </button>
    </li>
  )
}

function LayoutTab({ layout, commit, selectedId, select }: PanelProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const ids = layout.body.blocks.map((block) => block.id)

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    commit(moveBlock(layout, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))))
  }

  return (
    <PanelSection title="Body order">
      <p className="text-body-sm text-text-muted">Drag to reorder how sections flow down the page. With the keyboard: focus a handle, press Space, use the arrow keys, then Space again.</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ul className="space-y-1.5">
            {layout.body.blocks.map((block) => (
              <SortableBlock key={block.id} block={block} selected={selectedId === block.id} onSelect={() => select(block.id)} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </PanelSection>
  )
}

function StyleTab({ layout, commit }: PanelProps) {
  const theme = layout.theme
  const setTheme = (patch: Partial<Layout['theme']>, key?: string) => commit({ ...layout, theme: { ...theme, ...patch } }, key)
  return (
    <PanelSection title="Document">
      <Row label="Font" htmlFor="theme-font">
        <Select id="theme-font" className="h-8" value={theme.fontFamily} onChange={(event) => setTheme({ fontFamily: event.target.value })}>
          {SPEC.fonts.map((font) => (
            <option key={font} value={font}>
              {font}
            </option>
          ))}
        </Select>
      </Row>
      <Row label="Base size" htmlFor="theme-size">
        <NumberField id="theme-size" value={theme.baseSize} min={SPEC.limits.baseSize[0]} max={SPEC.limits.baseSize[1]} step={0.5} suffix="pt" onCommit={(value) => value !== null && setTheme({ baseSize: value })} />
      </Row>
      <Row label="Text color" htmlFor="theme-text">
        <ColorField id="theme-text" value={theme.textColor} onCommit={(value) => value && setTheme({ textColor: value }, 'theme-text')} />
      </Row>
      <Row label="Accent" htmlFor="theme-accent">
        <ColorField id="theme-accent" value={theme.accentColor} onCommit={(value) => value && setTheme({ accentColor: value }, 'theme-accent')} />
      </Row>
      <p className="text-body-sm text-text-muted">Individual elements can override these in their properties.</p>
    </PanelSection>
  )
}

function PageTab({ layout, commit, select }: PanelProps) {
  const [confirmReset, setConfirmReset] = useState(false)
  const { page } = layout
  const [minMargin, maxMargin] = SPEC.limits.margin

  return (
    <>
      <PanelSection title="Paper">
        <Row label="Size" htmlFor="page-size">
          <Select id="page-size" className="h-8" value={page.size} onChange={(event) => commit(updatePage(layout, { size: event.target.value as Layout['page']['size'] }))}>
            {Object.entries(SPEC.pageSizes).map(([value, size]) => (
              <option key={value} value={value}>
                {size.label}
              </option>
            ))}
          </Select>
        </Row>
        <Row label="Orientation" htmlFor="page-orientation">
          <Select id="page-orientation" className="h-8" value={page.orientation} onChange={(event) => commit(updatePage(layout, { orientation: event.target.value as Layout['page']['orientation'] }))}>
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </Select>
        </Row>
        <label className="flex items-center gap-2 text-body-sm">
          <Checkbox checked={page.pageNumbers} onCheckedChange={(checked) => commit(updatePage(layout, { pageNumbers: checked }))} />
          Show page numbers
        </label>
      </PanelSection>
      <PanelSection title="Margins">
        <div className="grid grid-cols-2 gap-2">
          {(['top', 'bottom', 'left', 'right'] as const).map((side) => (
            <div key={side}>
              <label htmlFor={`margin-${side}`} className="mb-1 block text-xs text-text-muted capitalize">
                {side}
              </label>
              <NumberField id={`margin-${side}`} value={page.margins[side]} min={minMargin} max={maxMargin} step={1} suffix="mm" onCommit={(value) => value !== null && commit(updatePage(layout, { margins: { ...page.margins, [side]: value } }))} />
            </div>
          ))}
        </div>
      </PanelSection>
      <PanelSection title="Bands">
        <Row label="Header height" htmlFor="header-height">
          <NumberField id="header-height" value={layout.header.height} min={SPEC.regions.header.minHeight ?? 20} max={SPEC.regions.header.maxHeight ?? 200} step={1} suffix="mm" onCommit={(value) => value !== null && commit(setBandHeight(layout, 'header', value))} />
        </Row>
        <Row label="Footer height" htmlFor="footer-height">
          <NumberField id="footer-height" value={layout.footer.height} min={SPEC.regions.footer.minHeight ?? 6} max={SPEC.regions.footer.maxHeight ?? 40} step={1} suffix="mm" onCommit={(value) => value !== null && commit(setBandHeight(layout, 'footer', value))} />
        </Row>
        <p className="text-body-sm text-text-muted">The header appears on the first page; the footer on every page.</p>
      </PanelSection>
      <PanelSection title="Start over">
        <Button size="sm" variant="danger" onClick={() => setConfirmReset(true)}>
          <RotateCcw aria-hidden />
          Reset layout
        </Button>
      </PanelSection>
      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset the layout?"
        description="The design goes back to the default layout. Your invoice content is not changed, and you can undo this."
        confirmLabel="Reset layout"
        onConfirm={() => {
          commit(defaultLayout())
          select(null)
          setConfirmReset(false)
        }}
      />
    </>
  )
}
