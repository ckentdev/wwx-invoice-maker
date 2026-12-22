// Display formatting for invoice amounts and dates. Formatting never changes stored values: amounts stay
// decimal strings and dates stay YYYY-MM-DD; these helpers only decide how they read on screen and on paper.

export type CurrencyDisplay = 'symbol' | 'narrowSymbol' | 'code'
export type DateFormat = 'medium' | 'long' | 'iso' | 'us_numeric' | 'eu_numeric' | 'dot_numeric'

export interface Formatting {
  locale: string
  currency_display: CurrencyDisplay
  /** Overrides the locale's grouping separator; null keeps the locale's, "none" removes it. */
  thousands_separator: string | null
  /** Overrides the locale's decimal separator; null keeps the locale's. */
  decimal_separator: string | null
  date_format: DateFormat
}

export const DEFAULT_FORMATTING: Formatting = {
  locale: 'en-US',
  currency_display: 'symbol',
  thousands_separator: null,
  decimal_separator: null,
  date_format: 'medium',
}

export const LOCALES: { value: string; label: string }[] = [
  { value: 'en-US', label: 'English (United States)' },
  { value: 'en-GB', label: 'English (United Kingdom)' },
  { value: 'en-PH', label: 'English (Philippines)' },
  { value: 'en-AU', label: 'English (Australia)' },
  { value: 'en-CA', label: 'English (Canada)' },
  { value: 'en-IN', label: 'English (India)' },
  { value: 'en-SG', label: 'English (Singapore)' },
  { value: 'fil-PH', label: 'Filipino' },
  { value: 'de-DE', label: 'Deutsch' },
  { value: 'fr-FR', label: 'Français' },
  { value: 'es-ES', label: 'Español (España)' },
  { value: 'es-MX', label: 'Español (México)' },
  { value: 'it-IT', label: 'Italiano' },
  { value: 'nl-NL', label: 'Nederlands' },
  { value: 'pt-BR', label: 'Português (Brasil)' },
  { value: 'sv-SE', label: 'Svenska' },
  { value: 'pl-PL', label: 'Polski' },
  { value: 'ja-JP', label: '日本語' },
  { value: 'zh-CN', label: '中文 (简体)' },
  { value: 'ko-KR', label: '한국어' },
  { value: 'ar-AE', label: 'العربية' },
]

export const DATE_FORMATS: { value: DateFormat; label: string }[] = [
  { value: 'medium', label: 'Locale, short month' },
  { value: 'long', label: 'Locale, full month' },
  { value: 'iso', label: 'YYYY-MM-DD' },
  { value: 'us_numeric', label: 'MM/DD/YYYY' },
  { value: 'eu_numeric', label: 'DD/MM/YYYY' },
  { value: 'dot_numeric', label: 'DD.MM.YYYY' },
]

export function resolveFormatting(formatting: Partial<Formatting> | null | undefined): Formatting {
  return { ...DEFAULT_FORMATTING, ...(formatting ?? {}) }
}

/** An amount in a currency, e.g. "$1,234.50". Accepts decimal strings so large values keep their digits. */
export function formatMoney(amount: string | number | null | undefined, currency: string, places: number, formatting?: Partial<Formatting> | null): string {
  const settings = resolveFormatting(formatting)
  const value = amount === null || amount === undefined || amount === '' ? '0' : String(amount)
  let formatter: Intl.NumberFormat
  try {
    formatter = new Intl.NumberFormat(settings.locale, {
      style: 'currency',
      currency,
      currencyDisplay: settings.currency_display,
      minimumFractionDigits: places,
      maximumFractionDigits: places,
    })
  } catch {
    return `${currency} ${value}`
  }
  // Intl accepts numeric strings and keeps their precision; the cast only satisfies older lib typings.
  return formatter
    .formatToParts(value as unknown as number)
    .map((part) => {
      if (part.type === 'group' && settings.thousands_separator !== null) return settings.thousands_separator === 'none' ? '' : settings.thousands_separator
      if (part.type === 'decimal' && settings.decimal_separator !== null) return settings.decimal_separator
      return part.value
    })
    .join('')
}

/** A YYYY-MM-DD date in the chosen format. The date is read as a calendar day, never shifted by time zone. */
export function formatInvoiceDate(iso: string | null | undefined, formatting?: Partial<Formatting> | null): string {
  if (!iso) return '—'
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!match) return iso
  const [, year, month, day] = match
  const settings = resolveFormatting(formatting)
  switch (settings.date_format) {
    case 'iso':
      return `${year}-${month}-${day}`
    case 'us_numeric':
      return `${month}/${day}/${year}`
    case 'eu_numeric':
      return `${day}/${month}/${year}`
    case 'dot_numeric':
      return `${day}.${month}.${year}`
    default:
      try {
        return new Date(Number(year), Number(month) - 1, Number(day)).toLocaleDateString(settings.locale, { dateStyle: settings.date_format === 'long' ? 'long' : 'medium' })
      } catch {
        return `${year}-${month}-${day}`
      }
  }
}

/** Accept "1,5" as "1.5" while typing in a numeric field; leaves anything ambiguous untouched. */
export function normalizeDecimalInput(value: string): string {
  const trimmed = value.replace(/\s/g, '')
  return /^-?\d*,\d*$/.test(trimmed) ? trimmed.replace(',', '.') : trimmed
}
