import { test as base, expect, type Page } from '@playwright/test'
import { API_URL } from './env'

export { expect }

type Json = Record<string, unknown>

/** A thin client for setting up and checking data through the API, as the signed-in test account. */
export class Api {
  constructor(readonly token: string) {}

  async call<T = Json>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
    const response = await fetch(API_URL + path, {
      method,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: (text && response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text) as T }
  }

  async invoice(id: number): Promise<Json> {
    return (await this.call<{ data: Json }>('GET', `/invoices/${id}`)).body.data
  }

  /** Creates an invoice from the account defaults, with one line unless `items` is given. */
  async createInvoice(overrides: Json = {}): Promise<Json> {
    const { data: defaults } = (await this.call<{ data: Json }>('GET', '/invoices/defaults')).body
    const { invoice_number_preview: _preview, default_tax_rate: _rate, ...payload } = defaults
    void _preview
    void _rate
    const sender = { ...(payload.sender_details as Json) }
    delete sender.logo_url
    const response = await this.call<{ data: Json }>('POST', '/invoices', {
      ...payload,
      invoice_number: null,
      sender_details: { ...sender, name: 'Northwind Studio' },
      recipient_details: { name: 'Ada Lovelace', company: 'Acme Corporation' },
      items: [{ item_code: null, description: 'Brand identity design', quantity: '2', unit: null, unit_price: '1200', discount_type: null, discount_value: null, tax_rate: '10' }],
      ...overrides,
    })
    expect(response.status, JSON.stringify(response.body)).toBe(201)
    return response.body.data
  }
}

export type Account = { email: string; password: string; token: string }

let counter = 0
export const uniqueEmail = (label: string) => `e2e-${label}-${Date.now()}-${++counter}@example.test`

export async function registerAccount(label: string): Promise<Account> {
  const email = uniqueEmail(label)
  const password = 'correct-horse-battery'
  const response = await fetch(`${API_URL}/auth/register`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'E2E Tester', email, password, password_confirmation: password, device_name: 'e2e' }),
  })
  expect(response.status).toBe(201)
  const { token } = (await response.json()) as { token: string }
  return { email, password, token }
}

/**
 * `page` arrives signed in as one account shared by the worker (registration is rate limited, so not one per test).
 * Tests create their own invoices and never assume the account is otherwise empty.
 */
export const test = base.extend<{ api: Api }, { account: Account }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright reads fixture dependencies from the destructuring.
  account: [async ({}, use) => use(await registerAccount('worker')), { scope: 'worker' }],
  // Signed in for every tab the test opens, not just the first page.
  context: async ({ context, account }, use) => {
    await context.addInitScript((token) => sessionStorage.setItem('invoice-maker.token', token), account.token)
    await use(context)
  },
  api: async ({ account }, use) => use(new Api(account.token)),
})

/** The line item row by its 1-based position. */
export const line = (page: Page, position: number) => page.getByRole('listitem', { name: `Line ${position}` })

/** Waits for the editor to finish loading an invoice (or the new-invoice defaults). */
export async function openEditor(page: Page, path: string) {
  await page.goto(path)
  // The editor makes a dozen API calls, and the e2e API server (php -S) answers one at a time, so allow longer
  // than the default when the suite is busy.
  await expect(page.getByRole('button', { name: /^(Save|Create invoice)$/ })).toBeVisible({ timeout: 30_000 })
}
