import { Field, Select } from '@/components/ui/form'
import { DATE_FORMATS, formatInvoiceDate, formatMoney, LOCALES, type Formatting } from '@/lib/format'

const THOUSANDS: { value: string; label: string }[] = [
  { value: 'locale', label: 'Locale default' },
  { value: ',', label: 'Comma (1,000)' },
  { value: '.', label: 'Period (1.000)' },
  { value: ' ', label: 'Space (1 000)' },
  { value: "'", label: "Apostrophe (1'000)" },
  { value: 'none', label: 'None (1000)' },
]

const DECIMALS: { value: string; label: string }[] = [
  { value: 'locale', label: 'Locale default' },
  { value: '.', label: 'Period (0.50)' },
  { value: ',', label: 'Comma (0,50)' },
]

/**
 * Locale, currency display, separators and date format, with a live sample. Used for one invoice in the editor
 * and for the account defaults in settings. Changing these never changes stored amounts.
 */
export function FormattingFields({ value, onChange, currency, places }: { value: Formatting; onChange: (value: Formatting) => void; currency: string; places: number }) {
  const set = (patch: Partial<Formatting>) => onChange({ ...value, ...patch })
  const sampleDate = '2026-03-09'

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Language and region">
          <Select value={value.locale} onChange={(event) => set({ locale: event.target.value })}>
            {LOCALES.map((locale) => (
              <option key={locale.value} value={locale.value}>
                {locale.label}
              </option>
            ))}
            {!LOCALES.some((locale) => locale.value === value.locale) && <option value={value.locale}>{value.locale}</option>}
          </Select>
        </Field>
        <Field label="Currency shown as">
          <Select value={value.currency_display} onChange={(event) => set({ currency_display: event.target.value as Formatting['currency_display'] })}>
            <option value="symbol">Symbol</option>
            <option value="narrowSymbol">Narrow symbol</option>
            <option value="code">Code ({currency})</option>
          </Select>
        </Field>
        <Field label="Thousands separator">
          <Select value={value.thousands_separator ?? 'locale'} onChange={(event) => set({ thousands_separator: event.target.value === 'locale' ? null : event.target.value })}>
            {THOUSANDS.map((option) => (
              <option key={option.label} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Decimal separator">
          <Select value={value.decimal_separator ?? 'locale'} onChange={(event) => set({ decimal_separator: event.target.value === 'locale' ? null : event.target.value })}>
            {DECIMALS.map((option) => (
              <option key={option.label} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Date format" className="sm:col-span-2">
          <Select value={value.date_format} onChange={(event) => set({ date_format: event.target.value as Formatting['date_format'] })}>
            {DATE_FORMATS.map((format) => (
              <option key={format.value} value={format.value}>
                {format.label} — {formatInvoiceDate(sampleDate, { ...value, date_format: format.value })}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <p className="rounded-md border border-border bg-canvas px-3 py-2 text-body-sm">
        <span className="text-text-muted">Preview: </span>
        <span className="font-medium tabular-nums">{formatMoney('1234567.5', currency, places, value)}</span>
        <span className="text-text-muted"> · </span>
        <span className="font-medium">{formatInvoiceDate(sampleDate, value)}</span>
      </p>
    </div>
  )
}
