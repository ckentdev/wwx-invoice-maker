import { describe, expect, it } from 'vitest'
import { formatMoney } from '@/lib/format'
import { calculateInvoice } from '@/lib/invoice-calc'
import { buildTotals, totalsLabel, visibleTotals } from './document-data'

const formatting = { locale: 'en-US', currency_display: 'symbol' as const, thousands_separator: null, decimal_separator: null, date_format: 'medium' as const }
const money = (amount: string) => formatMoney(amount, 'USD', 2, formatting)
const rows = (lines: { unit_price: string; tax_rate?: string }[]) => buildTotals(calculateInvoice(lines.map((line) => ({ quantity: '1', ...line })), [], { decimal_places: 2, tax_mode: 'exclusive' }), money, 'USD', 2)

describe('invoice summary rows', () => {
  it('reads like the printed summary: amount without tax, each rate with its base, total and amount due', () => {
    expect(rows([{ unit_price: '20', tax_rate: '12' }]).map((row) => [totalsLabel(row, {}), row.value])).toEqual([
      ['Subtotal', '$20.00'],
      ['Discount', '$0.00'],
      ['Total excluding tax', '$20.00'],
      ['Tax (12% on $20.00)', '$2.40'],
      ['Total', '$22.40'],
      ['Amount due', '$22.40 USD'],
    ])
  })

  it('gives each tax rate its own row and has no tax rows when nothing is taxed', () => {
    const mixed = rows([{ unit_price: '100', tax_rate: '12' }, { unit_price: '50', tax_rate: '5' }])
    expect(mixed.filter((row) => row.kind === 'tax').map((row) => totalsLabel(row, {}))).toEqual(['Tax (5% on $50.00)', 'Tax (12% on $100.00)'])
    expect(rows([{ unit_price: '100' }]).map((row) => row.kind)).toEqual(['subtotal', 'discount', 'net', 'total', 'due'])
  })

  it('uses the names the user gave the totals element, falling back to the defaults', () => {
    const [subtotal, , net, tax, , due] = rows([{ unit_price: '20', tax_rate: '12' }])
    const labels = { labelTax: 'VAT', labelDue: 'Balance', labelNet: '  ', labelSubtotal: 'Sum' }
    expect([subtotal, net, tax, due].map((row) => totalsLabel(row, labels))).toEqual(['Sum', 'Total excluding tax', 'VAT (12% on $20.00)', 'Balance'])
  })

  it('hides rows the element switches off, but never the total', () => {
    const all = rows([{ unit_price: '20', tax_rate: '12' }])
    expect(visibleTotals(all, { showNet: false, showDue: false, showTax: false, showSubtotal: false, showDiscount: false }).map((row) => row.kind)).toEqual(['total'])
  })
})
