import { describe, expect, it } from 'vitest'
import shared from '../../../shared/calculation-cases.json'
import { parse, toFixed } from './decimal'
import { allocate, calculateInvoice, type CalcCharge, type CalcLine, type CalcOptions } from './invoice-calc'

interface SharedCase {
  name: string
  options: CalcOptions
  lines: CalcLine[]
  charges: CalcCharge[]
  expected: { lines: unknown[]; charges?: unknown[]; totals: unknown; tax_breakdown?: unknown[] }
}

describe('calculateInvoice matches the shared cases the API is tested against', () => {
  it.each((shared.cases as SharedCase[]).map((item) => [item.name, item] as const))('%s', (_, item) => {
    const result = calculateInvoice(item.lines, item.charges, item.options)

    expect(result.lines).toEqual(item.expected.lines)
    expect(result.totals).toEqual(item.expected.totals)
    if (item.expected.charges) expect(result.charges).toEqual(item.expected.charges)
    if (item.expected.tax_breakdown) expect(result.tax_breakdown).toEqual(item.expected.tax_breakdown)
  })
})

describe('allocate', () => {
  it('gives the leftover cent to the earliest of equal remainders', () => {
    expect(allocate(parse('100.00'), [parse(1), parse(1), parse(1)], 2).map((share) => toFixed(share, 2))).toEqual(['33.34', '33.33', '33.33'])
  })

  it('returns zero shares when nothing has weight', () => {
    expect(allocate(parse('5'), [0n, 0n], 2)).toEqual([0n, 0n])
  })
})

describe('decimal parsing', () => {
  it('adds 0.1 and 0.2 exactly', () => {
    expect(toFixed(parse(0.1) + parse(0.2), 2)).toBe('0.30')
  })

  it('treats half-typed input as zero instead of failing', () => {
    expect(calculateInvoice([{ quantity: '2.', unit_price: 'abc' }], [], { decimal_places: 2, tax_mode: 'exclusive' }).totals.grand_total).toBe('0.00')
  })
})
