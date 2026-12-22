import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { Api, expect, openEditor, test } from './fixtures'
import { API_ENV } from './env'

type Run = { id: number; status: string; kind: string; invoice: { id: number; invoice_number: string } | null; email: { status: string } | null }
type Rule = { id: number; name: string; status: string; generated_count: number; next_run_at: string | null }

const SYSTEM = { provider: 'system', from_name: 'Northwind Studio', from_email: null, reply_to: null, smtp_host: null, smtp_port: null, smtp_encryption: null, smtp_username: null, smtp_password: null }
const apiDir = fileURLToPath(new URL('../../api', import.meta.url))

/** What the cron entry does every minute in production: plan due runs and queue them for the worker. */
const artisan = (...args: string[]) => execFileSync('php', ['artisan', ...args, '--no-interaction'], { cwd: apiDir, env: { ...process.env, ...API_ENV }, stdio: 'ignore' })
const runScheduler = () => artisan('recurring-invoices:dispatch')
/** As if the scheduler had been down: the rule's next run is moved back to midnight UTC some days ago. */
const missDays = (ruleId: number, days: number) => artisan('tinker', String.raw`--execute=App\Models\RecurringInvoiceRule::whereKey(${ruleId})->update(['next_run_at' => now('UTC')->startOfDay()->subDays(${days})]);`)
const runs = async (api: Api, ruleId: number) => (await api.call<{ data: Run[] }>('GET', `/recurring-invoices/${ruleId}/runs`)).body.data
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)

test('makes an invoice recurring from the editor and emails the one made now', async ({ page, api }) => {
  expect((await api.call('PUT', '/settings/email', SYSTEM)).status).toBe(200)
  const invoice = await api.createInvoice({ name: 'Monthly retainer', recipient_details: { name: 'Ada Lovelace', email: 'ada@acme.test' } })
  await openEditor(page, `/invoices/${invoice.id}`)

  await page.getByRole('button', { name: 'Make recurring' }).click()
  const dialog = page.getByRole('dialog', { name: 'Make recurring' })
  await expect(dialog.getByText(String(invoice.invoice_number))).toBeVisible()
  await expect(dialog.getByLabel('Name')).toHaveValue('Monthly retainer (recurring)')
  await dialog.getByLabel('Day of the month').selectOption('31')
  // The preview shows the next dates as they will happen: months without a 31st use their last day.
  await expect(dialog.getByRole('list', { name: 'Next invoices' }).getByRole('listitem')).toHaveCount(5)
  await expect(dialog.getByRole('list', { name: 'Next invoices' })).toContainText(/Nov 30/)
  await dialog.getByRole('radio', { name: /Email it automatically/ }).check()
  await dialog.getByRole('button', { name: 'Create recurring invoice' }).click()

  await expect(page).toHaveURL(/\/automations\/recurring\/\d+$/)
  await expect(page.getByRole('heading', { name: 'Monthly retainer (recurring)' })).toBeVisible()
  await expect(page.getByText('Active', { exact: true })).toBeVisible()
  const ruleId = Number(page.url().split('/').pop())

  await page.getByRole('button', { name: 'Make one now' }).click()
  const runsCard = page.getByRole('table').last()
  await expect(runsCard.getByText('Invoice made')).toBeVisible({ timeout: 60_000 })
  await expect(runsCard.getByText('Sent')).toBeVisible({ timeout: 60_000 })

  const [made] = await runs(api, ruleId)
  expect(made).toMatchObject({ kind: 'manual', status: 'succeeded', email: { status: 'sent' } })
  expect(made.invoice?.invoice_number).not.toBe(invoice.invoice_number)
  const copy = await api.invoice(made.invoice!.id)
  expect(copy).toMatchObject({ status: 'sent', recipient_details: { email: 'ada@acme.test' } })

  await page.goto('/automations/recurring')
  await expect(page.getByRole('row').filter({ hasText: 'Monthly retainer (recurring)' }).getByText('Invoice made')).toBeVisible()
})

test('the scheduler makes each missed date once, however often it runs', async ({ page, api }) => {
  const invoice = await api.createInvoice({ recipient_details: { name: 'Grace Hopper', email: 'grace@navy.test' } })
  const created = await api.call<{ data: Rule }>('POST', '/recurring-invoices', {
    source_invoice_id: invoice.id,
    name: 'Daily standup fee',
    recurrence_type: 'daily',
    time: '00:00',
    timezone: 'UTC',
    start_at: daysAgo(2),
    auto_send: false,
  })
  expect(created.status).toBe(201)
  const rule = created.body.data
  // A new schedule starts at its next date; dates before it are not made up.
  expect(new Date(rule.next_run_at!).getTime()).toBeGreaterThan(Date.now())

  missDays(rule.id, 2)
  runScheduler()
  runScheduler()
  await expect.poll(async () => (await runs(api, rule.id)).map((run) => run.status), { timeout: 60_000 }).toEqual(expect.arrayContaining(['succeeded']))
  await expect.poll(async () => (await runs(api, rule.id)).every((run) => run.status === 'succeeded'), { timeout: 60_000 }).toBe(true)

  // Two days ago, yesterday and today: one run and one invoice each, made as drafts because auto-send is off.
  const made = await runs(api, rule.id)
  expect(made).toHaveLength(3)
  expect(new Set(made.map((run) => run.invoice?.id)).size).toBe(3)
  for (const run of made) expect((await api.invoice(run.invoice!.id)).status).toBe('draft')

  await page.goto(`/automations/recurring/${rule.id}`)
  await expect(page.getByText('3 made so far', { exact: false })).toBeVisible()
  await expect(page.getByRole('table').last().getByText('Invoice made')).toHaveCount(3)
})

test('pauses, resumes and cancels a schedule, and edits what the next invoices contain', async ({ page, api }) => {
  const invoice = await api.createInvoice({ recipient_details: { name: 'Ada Lovelace', email: 'ada@acme.test' } })
  const rule = (await api.call<{ data: Rule }>('POST', '/recurring-invoices', { source_invoice_id: invoice.id, name: 'Hosting', recurrence_type: 'monthly', time: '09:00', timezone: 'UTC', start_at: daysAgo(-10), auto_send: false })).body.data

  await page.goto(`/automations/recurring/${rule.id}`)
  await page.getByLabel('Line 1 description').fill('Hosting, premium plan')
  await page.getByLabel('Due after (days)').fill('14')
  await expect(page.getByText('Unsaved changes')).toBeVisible()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Recurring invoice saved')).toBeVisible()
  await expect(page.getByText('Unsaved changes')).toBeHidden()
  const saved = (await api.call<{ data: { invoice: { due_days: number; items: { description: string }[] } } }>('GET', `/recurring-invoices/${rule.id}`)).body.data
  expect(saved.invoice).toMatchObject({ due_days: 14, items: [{ description: 'Hosting, premium plan' }] })

  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByText('Paused', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(page.getByText('Active', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Cancel schedule' }).click()
  await page.getByRole('dialog', { name: 'Cancel this schedule?' }).getByRole('button', { name: 'Cancel schedule' }).click()
  await expect(page.getByText('Canceled', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Make one now' })).toBeHidden()
  expect((await api.call<{ data: Rule }>('GET', `/recurring-invoices/${rule.id}`)).body.data).toMatchObject({ status: 'canceled', next_run_at: null })

  // A canceled schedule can be started again as a paused copy.
  await page.getByRole('button', { name: 'Duplicate' }).click()
  await expect(page.getByRole('heading', { name: 'Hosting (copy)' })).toBeVisible()
  await expect(page.getByText('Paused', { exact: true })).toBeVisible()
})
