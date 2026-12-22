import { describe, expect, it } from 'vitest'
import shared from '../../../shared/formatting-cases.json'
import { formatInvoiceDate, formatMoney, type Formatting } from './format'

// The same cases the PDF formatter (api/app/Support/InvoiceFormatter.php) is tested against.
describe('formatMoney matches the PDF', () => {
  it.each(shared.money.map((item) => [item.expected, item] as const))('%s', (_, item) => {
    expect(formatMoney(item.amount, item.currency, item.places, item.formatting as Partial<Formatting>)).toBe(item.expected)
  })
})

describe('formatInvoiceDate matches the PDF', () => {
  it.each(shared.dates.map((item) => [`${item.formatting.date_format} ${item.formatting.locale}`, item] as const))('%s', (_, item) => {
    expect(formatInvoiceDate(item.date, item.formatting as Partial<Formatting>)).toBe(item.expected)
  })
})
