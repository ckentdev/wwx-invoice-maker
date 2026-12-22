import { readFileSync, writeFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { Api, expect, line, openEditor, registerAccount, test } from './fixtures'

type Contact = { id: number; display_name: string; primary_email: string | null; emails: { email: string }[] }
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1000)}`

async function createContact(api: Api, overrides: Record<string, unknown> = {}): Promise<Contact> {
  const response = await api.call<{ data: Contact }>('POST', '/contacts', {
    contact_type: 'company',
    first_name: 'Ada',
    last_name: 'Lovelace',
    company_name: `Engines ${unique()}`,
    primary_email: `ada-${unique()}@engines.test`,
    emails: [{ email: `accounts-${unique()}@engines.test`, label: 'Accounts' }],
    phone: '+63 900 000 0000',
    billing_address: { line1: '21 Engine Way', city: 'Cagayan de Oro', postal_code: '9000', country: 'Philippines' },
    default_currency: 'PHP',
    default_payment_terms: 'Net 15',
    default_tax_settings: { tax_rate: '12' },
    ...overrides,
  })
  expect(response.status, JSON.stringify(response.body)).toBe(201)
  return response.body.data
}

const recipient = (page: Page) => ({
  name: page.getByLabel('Client name'),
  company: page.getByLabel(/^Company/),
  address: page.getByLabel('Billing address'),
})

test('adds a contact with several emails, finds it, and warns about a duplicate', async ({ page }) => {
  const company = `Globex ${unique()}`
  const email = `hank-${unique()}@globex.test`
  await page.goto('/contacts/new')
  await page.getByRole('button', { name: 'Company' }).click()
  await page.getByLabel('Company name').fill(company)
  await page.getByLabel(/^Contact person: first name/).fill('Hank')
  await page.getByLabel(/^Email/).fill(email)
  await page.getByRole('button', { name: 'Add another email' }).click()
  await page.getByRole('textbox', { name: 'Other email 1' }).fill(`accounts-${email}`)
  await page.getByLabel('Street address').fill('1 Cypress Creek')
  await page.getByLabel('City').fill('Springfield')
  await page.getByRole('button', { name: 'Add contact', exact: true }).click()

  await expect(page).toHaveURL(/\/contacts\/\d+$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(company)

  await page.goto('/contacts')
  await page.getByPlaceholder('Search name, company or email').fill(`accounts-${email}`)
  await expect(page.getByRole('row').filter({ hasText: company })).toHaveCount(1)

  // Entering the same email again warns, without blocking.
  await page.goto('/contacts/new')
  await page.getByLabel(/^First name/).fill('Someone')
  await page.getByLabel(/^Email/).fill(email)
  await expect(page.getByText(/already exists/)).toBeVisible()
  await expect(page.getByRole('link', { name: company })).toBeVisible()
})

test('fills an invoice from a contact, and editing the contact later leaves the invoice as it was', async ({ page, api }) => {
  const contact = await createContact(api)
  await openEditor(page, '/invoices/new')
  await page.getByRole('combobox', { name: 'Find a contact' }).fill(contact.display_name.slice(0, 12))
  await page.getByRole('option', { name: new RegExp(contact.display_name) }).click()

  await expect(recipient(page).name).toHaveValue('Ada Lovelace')
  await expect(recipient(page).company).toHaveValue(contact.display_name)
  await expect(recipient(page).address).toHaveValue('21 Engine Way\nCagayan de Oro 9000\nPhilippines')
  await expect(page.locator('select[name="currency"]')).toHaveValue('PHP')
  await expect(page.getByText(`Linked to ${contact.display_name}`)).toBeVisible()

  await page.getByRole('button', { name: 'Add the first item' }).click()
  await line(page, 1).getByLabel('Description').fill('Consulting')
  await line(page, 1).getByLabel('Unit price').fill('100')
  await page.getByRole('button', { name: 'Create invoice' }).click()
  await expect(page).toHaveURL(/\/invoices\/\d+$/)
  const invoiceId = Number(page.url().split('/').pop())
  expect((await api.invoice(invoiceId)).contact_id).toBe(contact.id)

  // The contact moves; the invoice keeps the address it was issued with.
  const moved = { contact_type: 'company', first_name: 'Ada', last_name: 'Lovelace', company_name: contact.display_name, primary_email: contact.primary_email, billing_address: { line1: '99 New Street', city: 'Manila', country: 'Philippines' } }
  expect((await api.call('PUT', `/contacts/${contact.id}`, moved)).status).toBe(200)
  expect(((await api.invoice(invoiceId)).recipient_details as { address: string }).address).toBe('21 Engine Way\nCagayan de Oro 9000\nPhilippines')

  // The editor points out the difference and only updates when asked.
  await page.reload()
  await expect(page.getByText(/differ from .*saved contact/)).toBeVisible()
  await expect(recipient(page).address).toHaveValue('21 Engine Way\nCagayan de Oro 9000\nPhilippines')
  await page.getByRole('button', { name: 'Use the contact’s current details' }).click()
  await expect(recipient(page).address).toHaveValue('99 New Street\nManila\nPhilippines')
  await expect(page.getByText(/differ from .*saved contact/)).toHaveCount(0)
})

test('starts a new invoice from the contact list with the contact chosen', async ({ page, api }) => {
  const contact = await createContact(api, { default_currency: null })
  await page.goto('/contacts')
  await page.getByPlaceholder('Search name, company or email').fill(contact.display_name)
  await page.getByRole('button', { name: `New invoice for ${contact.display_name}` }).click()
  await expect(page).toHaveURL(new RegExp(`/invoices/new\\?contact=${contact.id}`))
  await expect(recipient(page).company).toHaveValue(contact.display_name)
  await expect(page.getByText(`Linked to ${contact.display_name}`)).toBeVisible()
  await expect(page.getByLabel(/Payment terms/)).toHaveValue('Net 15')
})

test('saves an invoice recipient as a new contact without leaving the invoice', async ({ page, api }) => {
  const invoice = await api.createInvoice({ recipient_details: { name: `Grace Hopper ${unique()}`, company: 'Navy', email: `grace-${unique()}@navy.test` } })
  const name = (invoice.recipient_details as { name: string }).name
  await openEditor(page, `/invoices/${invoice.id}`)
  await page.getByRole('button', { name: 'Save as contact' }).click()

  const dialog = page.getByRole('dialog', { name: 'New contact' })
  await expect(dialog.getByLabel(/^First name/)).toHaveValue('Grace')
  await expect(dialog.getByLabel(/^Email/)).toHaveValue((invoice.recipient_details as { email: string }).email)
  await dialog.getByRole('button', { name: 'Save contact' }).click()

  await expect(page.getByText(new RegExp(`Linked to ${name}`))).toBeVisible()
  await expect(page.locator('form h1 + p')).toContainText(/^Saved/, { timeout: 15_000 })
  const contactId = (await api.invoice(Number(invoice.id))).contact_id
  expect(contactId).toEqual(expect.any(Number))
  expect((await api.call<{ data: Contact }>('GET', `/contacts/${contactId}`)).body.data.display_name).toBe(name)
})

test('imports contacts from a CSV file after showing the rows with errors', async ({ page, api }, testInfo) => {
  const tag = unique()
  const file = testInfo.outputPath('contacts.csv')
  writeFileSync(file, `name,company,email,city\nImported One ${tag},,one-${tag}@x.test,Cebu\nImported Two ${tag},Two Co,not-an-email,\n,Imported Three ${tag},three-${tag}@x.test,Davao\n`)
  expect(readFileSync(file, 'utf8')).toContain(tag)

  await page.goto('/contacts')
  await page.getByRole('button', { name: 'Import CSV' }).click()
  const dialog = page.getByRole('dialog', { name: 'Import contacts' })
  await dialog.getByLabel('CSV file').setInputFiles(file)
  await expect(dialog.getByRole('status')).toContainText('2 ready to import, 1 with errors')
  await expect(dialog.getByText('The email field must be a valid email address.')).toBeVisible()

  await dialog.getByRole('button', { name: 'Import 2 contacts' }).click()
  await expect(dialog.getByRole('status')).toContainText('2 imported')
  await dialog.getByRole('button', { name: 'Done' }).click()

  const listed = (await api.call<{ data: Contact[] }>('GET', `/contacts?q=${tag}`)).body.data.map((contact) => contact.display_name).sort()
  expect(listed).toEqual([`Imported One ${tag}`, `Imported Three ${tag}`])
})

test('deleting a contact keeps the invoices addressed to it', async ({ page, api }) => {
  const contact = await createContact(api)
  const invoice = await api.createInvoice({ contact_id: contact.id, recipient_details: { name: 'Ada Lovelace', company: contact.display_name } })
  await page.goto(`/contacts/${contact.id}`)
  await expect(page.getByRole('link', { name: new RegExp(String(invoice.invoice_number)) })).toBeVisible()
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Delete contact' }).click()
  await expect(page).toHaveURL(/\/contacts$/)

  await openEditor(page, `/invoices/${invoice.id}`)
  await expect(page.getByText('The linked contact was deleted. This invoice keeps its own copy of their details.')).toBeVisible()
  await expect(recipient(page).company).toHaveValue(contact.display_name)
})

test('contacts belong to the account: another account cannot read or use them', async ({ api }) => {
  const contact = await createContact(api)
  const stranger = new Api((await registerAccount('contacts')).token)

  expect((await stranger.call('GET', `/contacts/${contact.id}`)).status).toBe(404)
  expect((await stranger.call<{ data: Contact[] }>('GET', '/contacts')).body.data).toEqual([])
  const defaults = (await stranger.call<{ data: Record<string, unknown> }>('GET', '/invoices/defaults')).body.data
  const { invoice_number_preview: _p, default_tax_rate: _r, ...payload } = defaults
  void _p
  void _r
  const sender = { ...(payload.sender_details as Record<string, unknown>) }
  delete sender.logo_url
  const attempt = await stranger.call('POST', '/invoices', { ...payload, sender_details: sender, invoice_number: null, contact_id: contact.id, items: [] })
  expect(attempt.status).toBe(422)
})
