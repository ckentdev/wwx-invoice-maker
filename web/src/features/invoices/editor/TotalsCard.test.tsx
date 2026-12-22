// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ElementProps } from '@/features/designer/spec'
import { calculateInvoice } from '@/lib/invoice-calc'
import { TotalsCard } from './TotalsCard'

afterEach(cleanup)

const formatting = { locale: 'en-US', currency_display: 'symbol' as const, thousands_separator: null, decimal_separator: null, date_format: 'medium' as const }
const result = calculateInvoice(
  [
    { quantity: '1', unit_price: '20', tax_rate: '12' },
    { quantity: '1', unit_price: '10', tax_rate: '5' },
  ],
  [],
  { decimal_places: 2, tax_mode: 'exclusive' },
)

function Harness({ renameable = true }: { renameable?: boolean }) {
  const [labels, setLabels] = useState<ElementProps>({})
  return <TotalsCard result={result} currency="USD" places={2} formatting={formatting} labels={labels} onRename={renameable ? (key, value) => setLabels({ ...labels, [key]: value }) : undefined} />
}

const rowText = () => screen.getAllByRole('term').map((term) => term.textContent)

describe('TotalsCard', () => {
  it('shows the summary in the printed wording', () => {
    render(<Harness />)
    expect(rowText()).toEqual(['Subtotal', 'Total excluding tax', 'Tax (5% on $10.00)', 'Tax (12% on $20.00)', 'Total', 'Amount due'])
    expect(screen.getByText('$32.90 USD')).toBeTruthy()
  })

  it('shows the discount row once a discount applies', () => {
    const discounted = calculateInvoice([{ quantity: '1', unit_price: '100', discount_type: 'percent', discount_value: '10' }], [], { decimal_places: 2, tax_mode: 'exclusive' })
    render(<TotalsCard result={discounted} currency="USD" places={2} formatting={formatting} labels={{}} />)
    expect(rowText()).toContain('Discount')
    expect(screen.getByText('−$10.00')).toBeTruthy()
  })

  it('renames labels in place, once for all tax rates, and an empty label goes back to the default', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Edit labels' }))

    expect(screen.getAllByRole('textbox', { name: 'Tax label' })).toHaveLength(1)
    await user.type(screen.getByRole('textbox', { name: 'Tax label' }), 'VAT')
    await user.type(screen.getByRole('textbox', { name: 'Amount due label' }), 'Balance')
    await user.clear(screen.getByRole('textbox', { name: 'Subtotal label' }))
    await user.click(screen.getByRole('button', { name: 'Done' }))

    expect(rowText()).toEqual(['Subtotal', 'Total excluding tax', 'VAT (5% on $10.00)', 'VAT (12% on $20.00)', 'Total', 'Balance'])
  })

  it('offers no renaming when the design has no totals element', () => {
    render(<Harness renameable={false} />)
    expect(screen.queryByRole('button', { name: 'Edit labels' })).toBeNull()
  })
})
