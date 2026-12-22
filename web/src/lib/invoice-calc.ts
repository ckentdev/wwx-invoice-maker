// Live-preview invoice arithmetic. It mirrors api/app/Services/InvoiceCalculator.php step for step so the
// editor shows the same totals the server will save; the server recalculates on every save regardless.
// Both are tested against shared/calculation-cases.json.
import { add, compare, div, min, mul, parse, round, sub, sum, toFixed, truncate, unit, type Decimal } from './decimal'

export type TaxMode = 'exclusive' | 'inclusive'
export type DiscountType = 'percent' | 'fixed'
export type DiscountApplies = 'before_tax' | 'after_tax'

type Amount = string | number | null | undefined

export interface CalcLine {
  quantity: Amount
  unit_price: Amount
  discount_type?: DiscountType | null
  discount_value?: Amount
  tax_rate?: Amount
}

export interface CalcCharge {
  amount: Amount
  tax_rate?: Amount
}

export interface CalcOptions {
  decimal_places: number
  tax_mode: TaxMode
  invoice_discount_type?: DiscountType | null
  invoice_discount_value?: Amount
  discount_applies?: DiscountApplies | null
}

export interface CalcTotals {
  subtotal: string
  line_discount_total: string
  invoice_discount: string
  discount_total: string
  tax_total: string
  extra_charges_total: string
  grand_total: string
}

export interface CalcResult {
  lines: { line_subtotal: string; line_discount: string; line_tax: string; line_total: string }[]
  charges: { amount: string; tax: string }[]
  totals: CalcTotals
  /** Per non-zero rate, ordered by rate: the taxable amount without tax and the tax on it. */
  tax_breakdown: { rate: string; taxable: string; tax: string }[]
}

export function calculateInvoice(lines: CalcLine[], charges: CalcCharge[], options: CalcOptions): CalcResult {
  const places = options.decimal_places
  const taxMode = options.tax_mode
  const applies = options.discount_applies ?? 'before_tax'
  const r = (value: Decimal) => round(value, places)

  const computed = lines.map((line) => {
    const subtotal = r(mul(parse(line.quantity), parse(line.unit_price)))
    const discount = min(discountAmount(line.discount_type, line.discount_value, subtotal, places), subtotal)
    return { subtotal, discount, net: sub(subtotal, discount), rate: parse(line.tax_rate) }
  })

  const nets = computed.map((line) => line.net)
  const netTotal = sum(nets)
  const taxOnNets = computed.map((line) => tax(line.net, line.rate, taxMode, places))

  const base = applies === 'after_tax' && taxMode === 'exclusive' ? add(netTotal, sum(taxOnNets)) : netTotal
  const invoiceDiscount = min(discountAmount(options.invoice_discount_type, options.invoice_discount_value, base, places), base)

  let lineTaxes = taxOnNets
  let taxedAmounts = nets
  if (applies === 'before_tax' && compare(invoiceDiscount, 0n) > 0) {
    const shares = allocate(invoiceDiscount, nets, places)
    taxedAmounts = computed.map((line, index) => sub(line.net, shares[index]))
    lineTaxes = computed.map((line, index) => tax(taxedAmounts[index], line.rate, taxMode, places))
  }

  const chargeResults = charges.map((charge) => {
    const amount = r(parse(charge.amount))
    return { amount, tax: tax(amount, parse(charge.tax_rate), taxMode, places) }
  })

  const subtotal = sum(computed.map((line) => line.subtotal))
  const lineDiscountTotal = sum(computed.map((line) => line.discount))
  const discountTotal = add(lineDiscountTotal, invoiceDiscount)
  const taxTotal = add(sum(lineTaxes), sum(chargeResults.map((charge) => charge.tax)))
  const extraTotal = sum(chargeResults.map((charge) => charge.amount))
  let grandTotal = add(sub(subtotal, discountTotal), extraTotal)
  if (taxMode === 'exclusive') grandTotal = add(grandTotal, taxTotal)

  // Group by rate; inclusive amounts already hold their tax, so the taxable amount is what is left without it.
  const groups = new Map<string, { rate: Decimal; taxable: Decimal; tax: Decimal }>()
  const taxed = [
    ...computed.map((line, index) => ({ rate: line.rate, amount: taxedAmounts[index], tax: lineTaxes[index] })),
    ...chargeResults.map((charge, index) => ({ rate: parse(charges[index].tax_rate), amount: charge.amount, tax: charge.tax })),
  ]
  for (const entry of taxed) {
    if (compare(entry.rate, 0n) === 0) continue
    const key = trimmed(entry.rate)
    const group = groups.get(key) ?? { rate: entry.rate, taxable: 0n, tax: 0n }
    group.taxable = add(group.taxable, taxMode === 'inclusive' ? sub(entry.amount, entry.tax) : entry.amount)
    group.tax = add(group.tax, entry.tax)
    groups.set(key, group)
  }

  const f = (value: Decimal) => toFixed(value, places)
  return {
    lines: computed.map((line, index) => ({
      line_subtotal: f(line.subtotal),
      line_discount: f(line.discount),
      line_tax: f(lineTaxes[index]),
      line_total: f(line.net),
    })),
    charges: chargeResults.map((charge) => ({ amount: f(charge.amount), tax: f(charge.tax) })),
    totals: {
      subtotal: f(subtotal),
      line_discount_total: f(lineDiscountTotal),
      invoice_discount: f(invoiceDiscount),
      discount_total: f(discountTotal),
      tax_total: f(taxTotal),
      extra_charges_total: f(extraTotal),
      grand_total: f(grandTotal),
    },
    tax_breakdown: [...groups.values()]
      .sort((a, b) => compare(a.rate, b.rate))
      .map((group) => ({ rate: trimmed(group.rate), taxable: f(group.taxable), tax: f(group.tax) })),
  }
}

/** The shortest form of a value: 12.5 → "12.5", 7 → "7". */
function trimmed(value: Decimal): string {
  const text = toFixed(value, 6)
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text
}

/** Split an amount over weights so the shares sum to it exactly (largest remainder; earlier lines win ties). */
export function allocate(amount: Decimal, weights: Decimal[], places: number): Decimal[] {
  const totalWeight = sum(weights)
  if (totalWeight <= 0n) return weights.map(() => 0n)

  const exact = weights.map((weight) => div(mul(amount, weight), totalWeight))
  const shares = exact.map((value) => truncate(value, places))
  const remainders = exact.map((value, index) => sub(value, shares[index]))
  const step = unit(places)
  const leftover = Number(sub(amount, sum(shares)) / step)

  const order = remainders.map((_, index) => index).sort((a, b) => compare(remainders[b], remainders[a]) || a - b)
  for (const index of order.slice(0, leftover)) shares[index] = add(shares[index], step)
  return shares
}

function discountAmount(type: DiscountType | null | undefined, value: Amount, base: Decimal, places: number): Decimal {
  if (type === 'percent') return round(div(mul(base, parse(value)), parse(100)), places)
  if (type === 'fixed') return round(parse(value), places)
  return 0n
}

function tax(amount: Decimal, rate: Decimal, mode: TaxMode, places: number): Decimal {
  if (rate === 0n) return 0n
  const divisor = mode === 'exclusive' ? parse(100) : add(parse(100), rate)
  return round(div(mul(amount, rate), divisor), places)
}
