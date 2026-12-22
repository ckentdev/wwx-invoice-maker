import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { Api, expect, openEditor, test } from './fixtures'
import { API_ENV } from './env'

type Delivery = { id: number; status: string; scheduled_at: string | null; recipient_email: string; subject: string }
type Run = { id: number; status: string; approval_status: string | null; invoice: { id: number; invoice_number: string } | null; email: { status: string } | null }

const SYSTEM = { provider: 'system', from_name: 'Northwind Studio', from_email: null, reply_to: null, smtp_host: null, smtp_port: null, smtp_encryption: null, smtp_username: null, smtp_password: null }
const SETTINGS = { timezone: 'UTC', send_on_finalize: false, finalize_send_delay: 10, catch_up_days: 30, notify_review: true, notify_failures: true, notify_by_email: false }
const apiDir = fileURLToPath(new URL('../../api', import.meta.url))
const artisan = (...args: string[]) => execFileSync('php', ['artisan', ...args, '--no-interaction'], { cwd: apiDir, env: { ...process.env, ...API_ENV }, stdio: 'ignore' })
/** As if its time had come: the scheduled email is moved a minute into the past. */
const makeDue = (deliveryId: number) => artisan('tinker', String.raw`--execute=App\Models\InvoiceEmailDelivery::whereKey(${deliveryId})->update(['scheduled_at' => now()->subMinute()]);`)
const history = async (api: Api, invoiceId: unknown) => (await api.call<{ data: Delivery[] }>('GET', `/invoices/${invoiceId}/email-history`)).body.data

async function prepare(api: Api) {
  expect((await api.call('PUT', '/settings/email', SYSTEM)).status).toBe(200)
  expect((await api.call('PUT', '/settings/automation', SETTINGS)).status).toBe(200)
}

test('schedules an email from the editor, changes it, then sends it early', async ({ page, api }) => {
  await prepare(api)
  const invoice = await api.createInvoice({ recipient_details: { name: 'Ada Lovelace', email: 'ada@acme.test' }, status: 'finalized' })
  await openEditor(page, `/invoices/${invoice.id}`)

  await page.getByRole('button', { name: 'Email', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: /^Email / })
  await dialog.getByRole('button', { name: 'Schedule' }).click()
  await expect(dialog.getByLabel('Send at')).toHaveValue(/T09:00$/)
  await dialog.getByRole('button', { name: 'Review email' }).click()
  await expect(dialog.getByText('When')).toBeVisible()
  await dialog.getByRole('button', { name: 'Schedule email' }).click()
  await expect(dialog.getByRole('status')).toContainText('Scheduled for')
  await dialog.getByRole('button', { name: 'Done' }).click()

  const [scheduled] = await history(api, invoice.id)
  expect(scheduled).toMatchObject({ status: 'pending', recipient_email: 'ada@acme.test' })
  expect(scheduled.scheduled_at).toMatch(/T09:00:00/)
  expect((await api.invoice(Number(invoice.id))).status).toBe('scheduled')
  await expect(page.locator('form h1')).toContainText('Scheduled')

  await page.goto('/invoices/scheduled')
  await expect(page.getByRole('row').filter({ hasText: String(invoice.invoice_number) })).toHaveCount(1)

  // Change it in Automated sending.
  await page.goto('/automations/sending')
  const row = page.getByRole('row').filter({ hasText: String(invoice.invoice_number) })
  await row.getByRole('button', { name: 'Change scheduled email to ada@acme.test' }).click()
  const edit = page.getByRole('dialog', { name: 'Change scheduled email' })
  await edit.getByLabel(/^To/).fill('billing@acme.test')
  await edit.getByRole('button', { name: 'Save changes' }).click()
  await expect(edit).toBeHidden()
  await expect(row).toContainText('billing@acme.test')

  // Send it now, after confirming.
  await row.getByRole('button', { name: 'Send email to billing@acme.test now' }).click()
  await page.getByRole('dialog', { name: 'Send this email now?' }).getByRole('button', { name: 'Send now' }).click()
  await expect.poll(async () => (await history(api, invoice.id))[0].status, { timeout: 60_000 }).toBe('sent')
  expect((await api.invoice(Number(invoice.id))).status).toBe('sent')
  await expect(page.getByText('No emails scheduled')).toBeVisible()
})

test('the scheduler sends a scheduled email once its time comes, and canceling one restores the invoice', async ({ page, api }) => {
  await prepare(api)
  const invoice = await api.createInvoice({ recipient_details: { name: 'Grace Hopper', email: 'grace@navy.test' }, status: 'finalized' })
  const email = { to: 'grace@navy.test', cc: [], bcc: [], subject: 'Invoice {{invoice_number}}', body: 'Hello {{recipient_name}}', attach_pdf: true, template_id: null }
  const later = new Date(Date.now() + 3 * 86_400_000).toISOString()
  const first = await api.call<{ data: Delivery }>('POST', `/invoices/${invoice.id}/schedule-email`, { ...email, idempotency_key: `e2e-sched-${invoice.id}-a`, send_at: later })
  expect(first.status).toBe(201)

  makeDue(first.body.data.id)
  artisan('invoice-emails:dispatch-scheduled')
  artisan('invoice-emails:dispatch-scheduled')
  await expect.poll(async () => (await history(api, invoice.id))[0].status, { timeout: 60_000 }).toBe('sent')
  expect(await history(api, invoice.id)).toHaveLength(1)
  expect((await history(api, invoice.id))[0].subject).toBe(`Invoice ${invoice.invoice_number}`)

  // A second invoice: scheduled, then canceled from Automated sending.
  const other = await api.createInvoice({ recipient_details: { name: 'Grace Hopper', email: 'grace@navy.test' }, status: 'finalized' })
  await api.call('POST', `/invoices/${other.id}/schedule-email`, { ...email, idempotency_key: `e2e-sched-${other.id}-b`, send_at: later })
  await page.goto('/automations/sending')
  // The scheduler ran just now, so no warning about it.
  await expect(page.getByText('The scheduler is not running')).toBeHidden()
  const row = page.getByRole('row').filter({ hasText: String(other.invoice_number) })
  await row.getByRole('button', { name: 'Cancel scheduled email to grace@navy.test' }).click()
  await page.getByRole('dialog', { name: 'Cancel this scheduled email?' }).getByRole('button', { name: 'Cancel email' }).click()
  await expect(row).toBeHidden()
  expect((await api.invoice(Number(other.id))).status).toBe('finalized')
})

test('an invoice made for review waits, is notified, and is emailed once approved', async ({ page, api }) => {
  await prepare(api)
  const source = await api.createInvoice({ name: 'Support plan', recipient_details: { name: 'Ada Lovelace', email: 'ada@acme.test' } })
  const created = await api.call<{ data: { id: number } }>('POST', '/recurring-invoices', {
    source_invoice_id: source.id,
    name: 'Support plan',
    recurrence_type: 'monthly',
    time: '09:00',
    timezone: 'UTC',
    start_at: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10),
    auto_send: true,
    requires_approval: true,
  })
  const ruleId = created.body.data.id
  expect((await api.call('POST', `/recurring-invoices/${ruleId}/run-now`)).status).toBe(202)
  const runs = async () => (await api.call<{ data: Run[] }>('GET', `/recurring-invoices/${ruleId}/runs`)).body.data
  await expect.poll(async () => (await runs())[0]?.approval_status, { timeout: 60_000 }).toBe('awaiting')
  const [run] = await runs()
  expect(run.email).toBeNull()

  // The bell shows it; following it leads to the review.
  await page.goto('/invoices')
  await expect.poll(async () => (await api.call<{ unread: number }>('GET', '/notifications')).body.unread, { timeout: 30_000 }).toBeGreaterThan(0)
  await page.reload()
  await page.getByRole('button', { name: /^Notifications, \d+ unread/ }).click()
  await page.getByRole('button', { name: /An invoice is ready for review/ }).first().click()
  await expect(page).toHaveURL(/\/automations\/sending$/)

  const row = page.getByRole('row').filter({ hasText: run.invoice!.invoice_number })
  await row.getByRole('button', { name: `Review ${run.invoice!.invoice_number}` }).click()
  const dialog = page.getByRole('dialog', { name: `Review ${run.invoice!.invoice_number}` })
  await expect(dialog.getByText('ada@acme.test')).toBeVisible()
  await expect(dialog.getByText('Invoice PDF')).toBeVisible()
  await dialog.getByRole('button', { name: 'Approve and send' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Nothing to review')).toBeVisible()

  await expect.poll(async () => (await runs())[0].email?.status, { timeout: 60_000 }).toBe('sent')
  expect((await runs())[0].approval_status).toBe('approved')
  expect((await api.call('POST', `/recurring-invoices/runs/${run.id}/approve`)).status).toBe(422)

  await page.goto('/automations/history')
  await expect(page.getByRole('row').filter({ hasText: 'approved' }).first()).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: `emailed to ada@acme.test` })).toHaveCount(1)
})

test('automation settings: time zone, emailing on finalize and notifications', async ({ page, api }) => {
  await prepare(api)
  await page.goto('/settings/automation')
  await page.getByLabel('Time zone').selectOption('Asia/Manila')
  await page.getByRole('checkbox', { name: /Email invoices to the client when I finalize them/ }).check()
  await page.getByLabel('Wait before sending (minutes)').fill('15')
  await page.getByRole('button', { name: 'Save automation settings' }).click()
  await expect(page.getByText('Automation settings saved')).toBeVisible()
  expect((await api.call<{ data: typeof SETTINGS }>('GET', '/settings/automation')).body.data).toMatchObject({ timezone: 'Asia/Manila', send_on_finalize: true, finalize_send_delay: 15 })

  // Finalizing an invoice in the editor now schedules its email 15 minutes later.
  const invoice = await api.createInvoice({ recipient_details: { name: 'Ada Lovelace', email: 'ada@acme.test' } })
  await openEditor(page, `/invoices/${invoice.id}`)
  await page.getByLabel('Status', { exact: true }).selectOption('finalized')
  await page.keyboard.press('Control+s')
  await expect.poll(async () => (await api.invoice(Number(invoice.id))).status, { timeout: 30_000 }).toBe('scheduled')
  const [scheduled] = await history(api, invoice.id)
  expect(scheduled.status).toBe('pending')
  expect(new Date(scheduled.scheduled_at!).getTime() - Date.now()).toBeGreaterThan(13 * 60_000)

  await page.goto('/automations/sending')
  await expect(page.getByText('On, 15 minutes after finalizing')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: String(invoice.invoice_number) })).toContainText('On finalizing')
  await expect(page.getByText('Times in Asia/Manila')).toBeVisible()
})
