// Decimal arithmetic on BigInt fixed-point values, so money never passes through a float. It mirrors
// api/app/Support/Decimal.php: 12 places, intermediate results truncated toward zero exactly as bcmath does,
// and rounding half away from zero. Keep the two in step; shared/calculation-cases.json tests both.

const SCALE = 12
const FACTOR = 10n ** BigInt(SCALE)

/** A decimal scaled by 10^12. */
export type Decimal = bigint

const PLAIN = /^-?\d+(\.\d+)?$/

/** Parse user or API input. Empty values are zero; anything that is not a plain decimal is null. */
export function tryParse(value: string | number | null | undefined): Decimal | null {
  if (value === null || value === undefined) return 0n
  let text = typeof value === 'number' ? (Number.isFinite(value) ? value.toFixed(10) : '') : value.trim()
  if (text === '') return 0n
  if (!PLAIN.test(text)) return null
  const negative = text.startsWith('-')
  if (negative) text = text.slice(1)
  const [whole, fraction = ''] = text.split('.')
  const scaled = BigInt(whole) * FACTOR + BigInt(fraction.slice(0, SCALE).padEnd(SCALE, '0'))
  return negative ? -scaled : scaled
}

export function parse(value: string | number | null | undefined): Decimal {
  return tryParse(value) ?? 0n
}

export const add = (a: Decimal, b: Decimal): Decimal => a + b
export const sub = (a: Decimal, b: Decimal): Decimal => a - b
export const mul = (a: Decimal, b: Decimal): Decimal => (a * b) / FACTOR
export const div = (a: Decimal, b: Decimal): Decimal => (b === 0n ? 0n : (a * FACTOR) / b)
export const compare = (a: Decimal, b: Decimal): number => (a < b ? -1 : a > b ? 1 : 0)
export const min = (a: Decimal, b: Decimal): Decimal => (a <= b ? a : b)
export const sum = (values: Decimal[]): Decimal => values.reduce((total, value) => total + value, 0n)

/** Drop digits beyond `places` (toward zero). */
export function truncate(value: Decimal, places: number): Decimal {
  const unit = 10n ** BigInt(SCALE - places)
  return (value / unit) * unit
}

/** Round half away from zero to `places`. */
export function round(value: Decimal, places: number): Decimal {
  const half = 5n * 10n ** BigInt(SCALE - places - 1)
  return truncate(value >= 0n ? value + half : value - half, places)
}

/** Fixed-point string with exactly `places` decimals, e.g. "12.50". */
export function toFixed(value: Decimal, places: number): string {
  const rounded = round(value, places)
  const negative = rounded < 0n
  const digits = (negative ? -rounded : rounded).toString().padStart(SCALE + 1, '0')
  const whole = digits.slice(0, digits.length - SCALE)
  const fraction = digits.slice(digits.length - SCALE, digits.length - SCALE + places)
  return `${negative ? '-' : ''}${whole}${places > 0 ? `.${fraction}` : ''}`
}

/** The smallest unit at `places`, e.g. 0.01 for two places. */
export function unit(places: number): Decimal {
  return 10n ** BigInt(SCALE - places)
}
