// @vitest-environment jsdom
import '@/test/dom-setup'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/menu'
import type { InvoiceTemplate } from '@/features/invoices/types'
import { toFormValues } from '@/features/invoices/editor/form'
import type { InvoiceDefaults } from '@/features/invoices/types'
import { calculateInvoice } from '@/lib/invoice-calc'
import { Designer } from './Designer'
import { buildDocumentData } from './document-data'
import { PX_PER_MM } from './geometry'
import { useHistory } from './history'
import { addElement } from './layout-ops'
import { defaultLayout, type Layout } from './spec'

function invoice(items: number): InvoiceDefaults {
  return {
    invoice_number_preview: 'INV-2026-0042',
    default_tax_rate: '0',
    status: 'draft',
    name: null,
    title: 'Invoice',
    invoice_date: '2026-10-27',
    due_date: '2026-11-26',
    currency: 'USD',
    decimal_places: 2,
    formatting: { locale: 'en-US', currency_display: 'symbol', thousands_separator: null, decimal_separator: null, date_format: 'iso' },
    tax_mode: 'exclusive',
    invoice_discount_type: null,
    invoice_discount_value: null,
    discount_applies: 'before_tax',
    extra_charges: [],
    sender_details: { name: 'Studio North', address: '1 Harbour St' },
    recipient_details: { name: 'Ada Lovelace', company: 'Acme Corp' },
    reference_number: null,
    purchase_order_number: null,
    payment_terms: null,
    introduction: null,
    notes: 'Thank you!',
    terms: null,
    payment_instructions: null,
    footer_text: 'Studio North · studio.test',
    hidden_fields: [],
    items: Array.from({ length: items }, (_, index) => ({
      item_code: null,
      description: `Design work ${index + 1}`,
      quantity: '1',
      unit: null,
      unit_price: '100',
      discount_type: null,
      discount_value: null,
      tax_rate: null,
    })),
    layout_config: defaultLayout(),
  }
}

// The template picker loads templates through the API client; serve one in-memory template instead.
// (vi.mock is hoisted above the imports, so the template is built when first requested.)
function templateLayout(): Layout {
  const layout = defaultLayout()
  layout.theme.accentColor = '#DB2777'
  layout.header.elements[0] = { ...layout.header.elements[0], x: 135 }
  return layout
}
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  const get = async (path: string) => {
    if (path !== '/templates') return actual.api.get(path)
    const template: InvoiceTemplate = { id: 7, name: 'Creative', description: null, is_system: true, system_key: 'creative', based_on: null, layout_config: templateLayout(), updated_at: '2026-10-27T00:00:00Z' }
    return { data: [template] }
  }
  return { ...actual, api: { ...actual.api, get } }
})

const probe: { layout: Layout; templateId: number | null } = { layout: defaultLayout(), templateId: null }
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })

function Harness({ items = 2, initial }: { items?: number; initial?: Layout }) {
  const values = toFormValues(invoice(items))
  const [layout, setLayout] = useState<Layout>(initial ?? values.layout_config)
  const history = useHistory(layout, setLayout)
  useEffect(() => {
    probe.layout = layout
  }, [layout])
  const result = calculateInvoice(values.items.map((item) => ({ ...item, discount_type: item.discount_type || null })), [], { decimal_places: 2, tax_mode: 'exclusive' })
  const data = buildDocumentData(values, result, 'INV-2026-0042')
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Designer layout={layout} data={data} onChange={setLayout} history={history} onEditDetails={() => {}} onInlineText={() => {}} inlineValue={() => ''} onTemplateApplied={(template) => (probe.templateId = template.id)} />
      </TooltipProvider>
    </QueryClientProvider>
  )
}

const header = (id: string) => probe.layout.header.elements.find((element) => element.id === id)!
const tools = () => within(screen.getByRole('complementary', { name: 'Design tools' }))
const properties = () => within(screen.getByRole('complementary', { name: 'Properties' }))
const page1 = () => within(screen.getByRole('region', { name: /^Page 1 of/ }))

afterEach(() => vi.restoreAllMocks())

describe('Designer', () => {
  it('renders the invoice with live data on the page', () => {
    render(<Harness />)
    const page = screen.getByRole('region', { name: 'Page 1 of 1' })
    expect(within(page).getByText('INV-2026-0042')).toBeTruthy()
    expect(within(page).getByText('Design work 2')).toBeTruthy()
    expect(within(page).getAllByText('$200.00').length).toBeGreaterThan(0)
    expect(within(page).getByText('Studio North · studio.test')).toBeTruthy()
  })

  it('selects an element from the list and hides it from the page', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(tools().getByRole('button', { name: 'Due date' }))
    expect(properties().getByRole('heading', { name: 'Due date' })).toBeTruthy()

    await user.click(tools().getByRole('button', { name: 'Hide Due date' }))
    expect(header('due_date').visible).toBe(false)
    expect(within(screen.getByRole('region', { name: 'Page 1 of 1' })).queryByText('2026-11-26')).toBeNull()
  })

  it('changes a style property, then undoes and redoes it', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(tools().getByRole('button', { name: 'Invoice title' }))

    const size = properties().getByLabelText('Size')
    await user.clear(size)
    await user.type(size, '30{Enter}')
    expect(header('invoice_title').style.fontSize).toBe(30)

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(header('invoice_title').style.fontSize).toBe(22)

    await user.click(screen.getByRole('button', { name: 'Redo' }))
    expect(header('invoice_title').style.fontSize).toBe(30)
  })

  it('nudges the selected element with the arrow keys and clamps at the margin', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(tools().getByRole('button', { name: 'Logo' }))

    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(header('logo').x).toBe(1)
    fireEvent.keyDown(window, { key: 'ArrowRight', shiftKey: true })
    expect(header('logo').x).toBe(6)
    fireEvent.keyDown(window, { key: 'ArrowLeft', shiftKey: true })
    fireEvent.keyDown(window, { key: 'ArrowLeft', shiftKey: true })
    expect(header('logo').x).toBe(0)
  })

  it('deletes a text element but only hides a built-in one', async () => {
    const user = userEvent.setup()
    const { layout, id } = addElement(defaultLayout(), 'header', 'custom_text')
    render(<Harness initial={layout} />)

    await user.click(tools().getByRole('button', { name: 'Text: Text' }))
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(probe.layout.header.elements.some((element) => element.id === id)).toBe(false)

    await user.click(tools().getByRole('button', { name: 'Logo' }))
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(header('logo').visible).toBe(false)
  })

  it('moves an element by dragging it on the canvas, as one undo step', async () => {
    render(<Harness />)
    const element = page1().getByRole('button', { name: 'Logo' })

    // At the test zoom (1), 10 mm is 10 × PX_PER_MM pixels.
    fireEvent.pointerDown(element, { button: 0, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(window, { clientX: 100 + 20.3 * PX_PER_MM, clientY: 100 + 3 * PX_PER_MM })
    fireEvent.pointerUp(window)

    expect(header('logo').x).toBeCloseTo(20.3, 1)
    expect(header('logo').y).toBeCloseTo(3, 1)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(header('logo').x).toBe(0)
  })

  it('applies a template after confirming, keeps the invoice content, and can undo it', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(screen.getByRole('button', { name: 'Templates' }))
    await user.click(await screen.findByRole('button', { name: /Creative/ }))
    await user.click(screen.getByRole('button', { name: 'Apply template' }))

    expect(probe.layout.theme.accentColor).toBe('#DB2777')
    expect(header('logo').x).toBe(135)
    expect(probe.templateId).toBe(7)
    expect(page1().getByText('INV-2026-0042')).toBeTruthy()
    expect(page1().getByText('Design work 1')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(probe.layout.theme.accentColor).toBe('#4F46E5')
    expect(header('logo').x).toBe(0)
  })

  it('preview mode hides the editing panels', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    expect(screen.queryByRole('tab', { name: 'Elements' })).toBeNull()
    expect(screen.getByRole('region', { name: 'Page 1 of 1' })).toBeTruthy()
  })

  it('arranges the table columns from the properties panel and prints them in that order', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(tools().getByRole('button', { name: 'Line items' }))
    expect(properties().getByRole('button', { name: 'Reset' }).hasAttribute('disabled')).toBe(true)

    for (let n = 0; n < 7; n++) await user.click(properties().getByRole('button', { name: 'Move Amount up' }))
    expect(properties().getByRole('button', { name: 'Move Amount up' }).hasAttribute('disabled')).toBe(true)

    const body = probe.layout.body.blocks.find((block) => block.type === 'line_items')!
    expect(body.props.columnOrder).toEqual(['amount', 'code', 'description', 'quantity', 'unit', 'unit_price', 'discount', 'tax'])
    const headings = within(screen.getByRole('region', { name: /^Page 1 of/ })).getAllByRole('columnheader')
    expect(headings.map((heading) => heading.textContent)).toEqual(['Amount', 'Code', 'Description', 'Qty', 'Unit', 'Unit price', 'Discount', 'Tax'])

    await user.click(properties().getByRole('button', { name: 'Reset' }))
    expect(within(screen.getByRole('region', { name: /^Page 1 of/ })).getAllByRole('columnheader')[0].textContent).toBe('Code')
  })

  it('merges unit price and quantity into one column, keeps the arrangement, and can rename it', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(tools().getByRole('button', { name: 'Line items' }))
    await user.click(properties().getByRole('checkbox', { name: 'Price and quantity in one column' }))

    const page = () => within(screen.getByRole('region', { name: /^Page 1 of/ }))
    expect(page().getAllByRole('columnheader').map((heading) => heading.textContent)).toEqual(['Code', 'Description', 'Unit', 'Price x Qty', 'Discount', 'Tax', 'Amount'])
    expect(page().getAllByText('$100.00 x 1')).toHaveLength(2)

    // The merged column is arranged like any other; the stored order still lists every column.
    await user.click(properties().getByRole('button', { name: 'Move Price x Qty up' }))
    const block = () => probe.layout.body.blocks.find((candidate) => candidate.type === 'line_items')!
    expect(block().props.columnOrder).toEqual(['code', 'description', 'quantity', 'unit_price', 'unit', 'discount', 'tax', 'amount'])
    expect(page().getAllByRole('columnheader').map((heading) => heading.textContent).slice(0, 4)).toEqual(['Code', 'Description', 'Price x Qty', 'Unit'])

    await user.type(properties().getByLabelText('Price x Qty'), 'Rate')
    fireEvent.blur(properties().getByLabelText('Price x Qty'))
    expect(page().getAllByRole('columnheader').map((heading) => heading.textContent)).toContain('Rate')

    await user.click(properties().getByRole('checkbox', { name: 'Price and quantity in one column' }))
    expect(page().getAllByRole('columnheader').map((heading) => heading.textContent).slice(0, 5)).toEqual(['Code', 'Description', 'Qty', 'Unit price', 'Unit'])
  })

  it('hides and shows any table column, including Amount, but always keeps one', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const headings = () => within(screen.getByRole('region', { name: /^Page 1 of/ })).getAllByRole('columnheader').map((heading) => heading.textContent)
    await user.click(tools().getByRole('button', { name: 'Line items' }))

    await user.click(properties().getByRole('button', { name: 'Hide Amount' }))
    await user.click(properties().getByRole('button', { name: 'Hide Qty' }))
    expect(headings()).toEqual(['Code', 'Description', 'Unit', 'Unit price', 'Discount', 'Tax'])
    const table = () => probe.layout.body.blocks.find((block) => block.type === 'line_items')!
    expect(table().props.hiddenColumns).toEqual(['amount', 'quantity'])

    await user.click(properties().getByRole('button', { name: 'Show Amount' }))
    expect(headings()).toEqual(['Code', 'Description', 'Unit', 'Unit price', 'Discount', 'Tax', 'Amount'])

    // Hide everything but one: the last visible column cannot be hidden.
    for (const name of ['Code', 'Unit', 'Unit price', 'Discount', 'Tax', 'Amount']) await user.click(properties().getByRole('button', { name: `Hide ${name}` }))
    expect(headings()).toEqual(['Description'])
    expect(properties().getByRole('button', { name: 'Hide Description' }).hasAttribute('disabled')).toBe(true)
  })

  it('shows a "Total excl. VAT" column on demand, renames it, and hides it again', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const headings = () => within(screen.getByRole('region', { name: /^Page 1 of/ })).getAllByRole('columnheader').map((heading) => heading.textContent)
    await user.click(tools().getByRole('button', { name: 'Line items' }))
    expect(headings()).not.toContain('Total excl. VAT')

    await user.click(properties().getByRole('checkbox', { name: 'Show Total excl. VAT column' }))
    expect(headings().at(-1)).toBe('Total excl. VAT')
    expect(within(screen.getByRole('region', { name: /^Page 1 of/ })).getAllByText('$100.00').length).toBeGreaterThanOrEqual(4)

    await user.type(properties().getByLabelText('Total excl. VAT'), 'Net')
    fireEvent.blur(properties().getByLabelText('Total excl. VAT'))
    expect(headings().at(-1)).toBe('Net')

    await user.click(properties().getByRole('checkbox', { name: 'Show Total excl. VAT column' }))
    expect(headings()).not.toContain('Net')

    // With no tax on the sample lines both totals equal the amount; the new column comes last and can be hidden too.
    await user.click(properties().getByRole('checkbox', { name: 'Show Total incl. VAT column' }))
    expect(headings().at(-1)).toBe('Total incl. VAT')
    await user.click(properties().getByRole('checkbox', { name: 'Show Total incl. VAT column' }))
    expect(headings()).not.toContain('Total incl. VAT')
  })

  it('copies the selected text element and pastes it as another one with the same style', async () => {
    const user = userEvent.setup()
    const { layout, id } = addElement(defaultLayout(), 'header', 'custom_text')
    render(<Harness initial={layout} />)
    await user.click(tools().getByRole('button', { name: 'Text: Text' }))
    await user.clear(properties().getByLabelText('Size'))
    await user.type(properties().getByLabelText('Size'), '14{Enter}')

    const setData = vi.fn()
    fireEvent.copy(document.body, { clipboardData: { setData } })
    expect(setData).toHaveBeenCalledWith('text/plain', 'Text')

    fireEvent.paste(document.body, { clipboardData: { getData: () => 'Text' } })
    const texts = probe.layout.header.elements.filter((element) => element.type === 'custom_text')
    expect(texts).toHaveLength(2)
    expect(texts[1].id).not.toBe(id)
    expect(texts[1].style.fontSize).toBe(14)
  })

  it('pastes text copied elsewhere as a new text element after the selected block', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(tools().getByRole('button', { name: 'Line items' }))

    fireEvent.paste(document.body, { clipboardData: { getData: () => 'Pay within 14 days.\r\nThank you!' } })
    const blocks = probe.layout.body.blocks
    const at = blocks.findIndex((block) => block.type === 'line_items')
    expect(blocks[at + 1].type).toBe('custom_text')
    expect(blocks[at + 1].props.text).toBe('Pay within 14 days.\nThank you!')
  })

  it('copies what a built-in element shows, and pastes it as plain text', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(tools().getByRole('button', { name: 'Business name' }))

    const setData = vi.fn()
    fireEvent.copy(document.body, { clipboardData: { setData } })
    expect(setData).toHaveBeenCalledWith('text/plain', 'Studio North')
    fireEvent.paste(document.body, { clipboardData: { getData: () => 'Studio North' } })

    expect(probe.layout.header.elements.filter((element) => element.type === 'business_name')).toHaveLength(1)
    expect(probe.layout.header.elements.find((element) => element.type === 'custom_text')?.props.text).toBe('Studio North')
  })

  it('leaves copy and paste to the browser inside text fields', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(tools().getByRole('button', { name: 'Business name' }))
    const size = properties().getByLabelText('Size')

    const before = probe.layout
    fireEvent.paste(size, { clipboardData: { getData: () => '12' } })
    expect(probe.layout).toBe(before)
  })

  it('duplicates a text element with Ctrl+D', async () => {
    const user = userEvent.setup()
    const { layout } = addElement(defaultLayout(), 'header', 'custom_text')
    render(<Harness initial={layout} />)
    await user.click(tools().getByRole('button', { name: 'Text: Text' }))
    fireEvent.keyDown(window, { key: 'd', ctrlKey: true })
    expect(probe.layout.header.elements.filter((element) => element.type === 'custom_text')).toHaveLength(2)
  })

  it('flows a long line-item table onto more pages', async () => {
    // jsdom has no layout engine: give each measured row a height of 12 mm and the table head 8 mm.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const mm = this.dataset.head ? 8 : this.dataset.atom?.startsWith('line_items:') ? 12 : this.dataset.atom ? 6 : 0
      return { height: mm * PX_PER_MM, width: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
    })
    render(<Harness items={40} />)
    await act(async () => {})

    const pages = screen.getAllByRole('region', { name: /^Page \d+ of \d+$/ })
    expect(pages.length).toBeGreaterThanOrEqual(3)
    // Every row appears exactly once across the pages, and the table head repeats on each page holding rows.
    // The off-screen measuring copy is not a page, so only rows inside pages are counted.
    for (let n = 1; n <= 40; n++) expect(pages.flatMap((page) => within(page).queryAllByText(`Design work ${n}`)).length).toBe(1)
    const pagesWithRows = pages.filter((page) => within(page).queryAllByText(/^Design work/).length > 0)
    for (const page of pagesWithRows) expect(within(page).getByText('Unit price')).toBeTruthy()
    expect(within(pages[0]).getByText('Page 1 of ' + pages.length)).toBeTruthy()
  })
})
