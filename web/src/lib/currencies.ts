import shared from '../../../shared/currencies.json'

export interface Currency {
  code: string
  name: string
  /** Usual minor-unit digits, used as the default decimal places. */
  decimals: number
}

/** The currencies the API accepts (shared/currencies.json is the single source). */
export const CURRENCIES: Currency[] = shared.currencies

export function currencyDecimals(code: string): number {
  return CURRENCIES.find((currency) => currency.code === code)?.decimals ?? 2
}
