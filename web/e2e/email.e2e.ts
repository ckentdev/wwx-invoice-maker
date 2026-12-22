import type { Page } from '@playwright/test'
import { Api, expect, openEditor, registerAccount, test } from './fixtures'

type Delivery = { id: number; status: string; recipient_email: string; last_error: string | null; attempt_count: number }

const SYSTEM = { provider: 'system', from_name: 'Northwind Studio', from_email: null, reply_to: null, smtp_host: null, smtp_port: null, smtp_encryption: null, smtp_username: null, smtp_password: null }
// A name under the reserved .invalid domain never resolves, so sending fails the way an unreachable server does.
const UNREACHABLE = { ...SYSTEM, provider: 'smtp', from_email: 'billing@northwind.test', smtp_host: 'smtp.unreachable.invalid', smtp_port: 587, smtp_encryption: 'tls', smtp_username: 'billing', smtp_password: 'e2e-secret-password' }

const useSettings = async (api: Api, settings: Record<string, unknown>) => expect((await api.call('PUT', '/settings/email', settings)).status).toBe(200)
const deliveries = async (api: Api, invoiceId: unknown) => (await api.call<{ data: Delivery[] }>('GET', `/invoices/${invoiceId}/email-history`)).body.data

async function sendFromEditor(page: Page, invoiceId: unknown) {
  await openEditor(page, `/invoices/${invoiceId}`)
  await page.getByRole('button', { name: 'Email', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: /^Email / })
  await expect(dialog.getByLabel(/^To/)).toHaveValue('ada@acme.test')
  return dialog
}

test('emails an invoice with its PDF after a review, then shows it as sent everywhere', async ({ page, api }) => {
  await useSettings(api, SYSTEM)
  const invoice = await api.createInvoice({ recipient_details: { name: 'Ada Lovelace', company: 'Acme Corporation', email: 'ada@acme.test' }, status: 'finalized' })
  const dialog = await sendFromEditor(page, invoice.id)

  await dialog.getByRole('button', { name: 'Add CC or BCC' }).click()
  await dialog.getByPlaceholder('Add an address, then Enter').first().fill('accounts@acme.test')
  await dialog.getByPlaceholder('Add an address, then Enter').first().press('Enter')
  await dialog.getByRole('button', { name: 'Review email' }).click()

  // The review step shows what will be sent before anything happens.
  await expect(dialog.getByText('ada@acme.test')).toBeVisible()
  await expect(dialog.getByText('accounts@acme.test')).toBeVisible()
  await expect(dialog.getByText(`Invoice ${invoice.invoice_number} from Northwind Studio`)).toBeVisible()
  await expect(dialog.getByText('$2,640.00').first()).toBeVisible()
  await expect(dialog.getByText(`${invoice.invoice_number}.pdf`)).toBeVisible()
  expect(await deliveries(api, invoice.id)).toEqual([])

  await dialog.getByRole('button', { name: 'Send now' }).click()
  await expect(dialog.getByRole('status')).toContainText('The mail server accepted the email with the PDF attached', { timeout: 60_000 })
  await dialog.getByRole('button', { name: 'Done' }).click()

  const [sent] = await deliveries(api, invoice.id)
  expect(sent).toMatchObject({ status: 'sent', recipient_email: 'ada@acme.test', attempt_count: 1 })
  expect((await api.invoice(Number(invoice.id))).status).toBe('sent')
  await expect(page.locator('form h1')).toContainText('Sent')

  await page.getByRole('button', { name: 'Activity' }).click()
  const activity = page.getByRole('dialog', { name: 'Invoice activity' })
  await expect(activity.getByText('Email sent to ada@acme.test')).toBeVisible()
  await expect(activity.getByText('Status changed from Finalized to Sent')).toBeVisible()
  await expect(activity.getByText('PDF generated for the email')).toBeVisible()
  await page.keyboard.press('Escape')

  await page.goto('/invoices/sent')
  await expect(page.getByRole('row').filter({ hasText: String(invoice.invoice_number) })).toHaveCount(1)
  await page.goto('/emails')
  await page.getByPlaceholder('Invoice number').fill(String(invoice.invoice_number))
  await expect(page.getByRole('row').filter({ hasText: 'ada@acme.test' }).getByText('Sent')).toBeVisible()
})

test('shows a failure with its reason and sends after a retry once the settings are fixed', async ({ page, api }) => {
  // Two failed attempts, a fix and a successful retry, each waited for through the real queue worker.
  test.setTimeout(150_000)
  await useSettings(api, UNREACHABLE)
  const invoice = await api.createInvoice({ recipient_details: { name: 'Ada Lovelace', email: 'ada@acme.test' } })
  const dialog = await sendFromEditor(page, invoice.id)
  await dialog.getByRole('button', { name: 'Review email' }).click()
  await dialog.getByRole('button', { name: 'Send now' }).click()

  // The first attempt fails, is retried once (quick in e2e), then the email is marked failed.
  await expect(dialog.getByRole('status')).toContainText('Failed', { timeout: 60_000 })
  await expect(dialog.getByText(/The mail server could not be reached/)).toBeVisible()
  const [failed] = await deliveries(api, invoice.id)
  expect(failed).toMatchObject({ status: 'failed', attempt_count: 2 })
  expect((await api.invoice(Number(invoice.id))).status).toBe('draft')
  await dialog.getByRole('button', { name: 'Done' }).click()

  await useSettings(api, SYSTEM)
  await page.goto('/emails')
  await page.getByLabel('Status').selectOption('failed')
  await page.getByRole('button', { name: 'Retry email to ada@acme.test' }).first().click()
  await expect.poll(async () => (await deliveries(api, invoice.id))[0].status, { timeout: 60_000 }).toBe('sent')
})

test('keeps the SMTP password private and refuses servers on private networks', async ({ page, api }) => {
  await page.goto('/settings/email')
  await page.getByRole('button', { name: 'My own SMTP server' }).click()
  await page.getByLabel(/^From address/).fill('billing@northwind.test')
  await page.getByLabel(/^Server/).fill('127.0.0.1')
  await page.getByLabel(/^Password/).fill('hunter2-very-secret')
  await page.getByRole('button', { name: 'Save email settings' }).click()
  await expect(page.getByText('This mail server is on a private or local network address, which is not allowed.')).toBeVisible()

  await page.getByLabel(/^Server/).fill('smtp.unreachable.invalid')
  await page.getByRole('button', { name: 'Save email settings' }).click()
  await expect(page.getByText('A password is saved. Type a new one to replace it.')).toBeVisible()
  await expect(page.getByLabel(/^Password/)).toHaveValue('')

  const settings = await api.call('GET', '/settings/email')
  expect(JSON.stringify(settings.body)).not.toContain('hunter2')
  expect(settings.body).toMatchObject({ data: { provider: 'smtp', smtp_password_set: true } })

  await page.getByRole('button', { name: 'Send test email' }).click()
  await expect(page.getByText(/The mail server could not be reached/)).toBeVisible({ timeout: 30_000 })
  await useSettings(api, SYSTEM)
})

test('creates an email template with placeholders and uses it as the default', async ({ page, api }) => {
  await useSettings(api, SYSTEM)
  const name = `Friendly ${Date.now()}`
  await page.goto('/settings/email/templates')
  await page.getByRole('button', { name: 'New template' }).click()
  const editor = page.getByRole('dialog', { name: 'New email template' })
  await editor.getByLabel(/^Name/).fill(name)
  await editor.getByLabel(/^Subject/).fill('Your invoice ')
  await editor.getByRole('button', { name: '{{invoice_number}}' }).click()
  await editor.getByLabel(/^Message/).fill('Hi {{recipient_name}}, total {{invoice_total}}. {{nope}}')
  await editor.getByText('Use this template by default').click()
  await expect(editor.getByText('Your invoice INV-2026-0042')).toBeVisible()
  await editor.getByRole('button', { name: 'Save template' }).click()
  await expect(editor.getByText('Unknown placeholder: {{nope}}.')).toBeVisible()
  await editor.getByLabel(/^Message/).fill('Hi {{recipient_name}}, total {{invoice_total}}.')
  await editor.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()

  const invoice = await api.createInvoice({ recipient_details: { name: 'Ada Lovelace', email: 'ada@acme.test' } })
  const dialog = await sendFromEditor(page, invoice.id)
  await expect(dialog.getByLabel(/^Subject/)).toHaveValue('Your invoice {{invoice_number}}')
  await dialog.getByRole('button', { name: 'Review email' }).click()
  await expect(dialog.getByText(`Your invoice ${invoice.invoice_number}`)).toBeVisible()
  await expect(dialog.getByText('Hi Ada Lovelace, total $2,640.00.')).toBeVisible()

  // Put the standard template back as the default for the other tests.
  const templates = (await api.call<{ data: { id: number; name: string; subject: string; body: string }[] }>('GET', '/invoice-email-templates')).body.data
  const standard = templates.find((template) => template.name === 'Standard')!
  await api.call('PUT', `/invoice-email-templates/${standard.id}`, { name: standard.name, subject: standard.subject, body: standard.body, is_default: true })
})

test('emails and email settings belong to the account', async ({ api }) => {
  await useSettings(api, SYSTEM)
  const invoice = await api.createInvoice({ recipient_details: { name: 'Ada', email: 'ada@acme.test' } })
  const queued = await api.call<{ data: Delivery }>('POST', `/invoices/${invoice.id}/send`, { to: 'ada@acme.test', subject: 'Hi', body: 'Hello', attach_pdf: false, idempotency_key: `iso-${Date.now()}` })
  expect(queued.status).toBe(202)

  const stranger = new Api((await registerAccount('email')).token)
  expect((await stranger.call('GET', `/invoice-email-deliveries/${queued.body.data.id}`)).status).toBe(404)
  expect((await stranger.call('POST', `/invoice-email-deliveries/${queued.body.data.id}/retry`)).status).toBe(404)
  expect((await stranger.call<{ data: unknown[] }>('GET', '/invoice-email-deliveries')).body.data).toEqual([])
  expect((await stranger.call('POST', `/invoices/${invoice.id}/send`, { to: 'x@y.test', subject: 'x', body: 'y', attach_pdf: false, idempotency_key: 'stranger-key-1' })).status).toBe(404)
  expect((await stranger.call('GET', '/settings/email')).body).toMatchObject({ data: { provider: 'system' } })
})
