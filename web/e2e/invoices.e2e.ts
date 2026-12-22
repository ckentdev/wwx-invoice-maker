import { expect, line, openEditor, test } from './fixtures'

const header = (page: import('@playwright/test').Page) => page.locator('form h1 + p')

test('creates an invoice with live totals that match the server calculation', async ({ page, api }) => {
  await openEditor(page, '/invoices/new')
  await expect(header(page)).toContainText('Not saved yet')

  await page.getByLabel('Business or your name').fill('Northwind Studio')
  await page.getByLabel('Client name').fill('Ada Lovelace')
  await page.getByRole('button', { name: 'Add the first item' }).click()
  await line(page, 1).getByLabel('Description').fill('Consulting')
  await line(page, 1).getByLabel('Qty').fill('3')
  await line(page, 1).getByLabel('Unit price').fill('19.99')
  await line(page, 1).getByLabel('Tax %').fill('10')

  // 3 × 19.99 = 59.97, plus 10% tax (5.997 → 6.00) = 65.97, calculated in the browser as you type.
  await expect(header(page)).toContainText('65.97')

  await page.getByRole('button', { name: 'Create invoice' }).click()
  await expect(page).toHaveURL(/\/invoices\/\d+$/)
  const id = Number(page.url().split('/').pop())

  const saved = await api.invoice(id)
  expect(Number(saved.subtotal)).toBe(59.97)
  expect(Number(saved.tax_total)).toBe(6)
  expect(Number(saved.grand_total)).toBe(65.97)
  await expect(header(page)).toContainText('Saved')
  await expect(page.getByRole('heading', { level: 1 })).toContainText(String(saved.invoice_number))
})

test('autosaves edits without pressing Save', async ({ page, api }) => {
  const invoice = await api.createInvoice()
  await openEditor(page, `/invoices/${invoice.id}`)

  await page.getByLabel('Client name').fill('Charles Babbage')
  await expect(header(page)).toContainText('Unsaved changes')
  await expect(header(page)).toContainText(/^Saved/, { timeout: 15_000 })

  const saved = await api.invoice(Number(invoice.id))
  expect((saved.recipient_details as { name: string }).name).toBe('Charles Babbage')
  expect(saved.lock_version).toBe(Number(invoice.lock_version) + 1)
})

test('waits to autosave while a required field is empty', async ({ page, api }) => {
  const invoice = await api.createInvoice()
  await openEditor(page, `/invoices/${invoice.id}`)

  await line(page, 1).getByLabel('Description').fill('')
  await expect(header(page)).toContainText('autosave waits for required fields', { timeout: 15_000 })
  expect((await api.invoice(Number(invoice.id))).lock_version).toBe(invoice.lock_version)
})

test('offers to restore unsaved changes after the tab closes before saving', async ({ page, context, api }) => {
  const invoice = await api.createInvoice()
  await openEditor(page, `/invoices/${invoice.id}`)

  await page.getByLabel('Client name').fill('Unsaved Client')
  // The browser copy is written within half a second; autosave would need 1.5 s, so closing now loses the save.
  await page.waitForTimeout(700)
  await page.close()

  const reopened = await context.newPage()
  await openEditor(reopened, `/invoices/${invoice.id}`)
  await expect(reopened.getByText(/You have unsaved changes from/)).toBeVisible()
  await expect(reopened.getByLabel('Client name')).toHaveValue('Ada Lovelace')

  await reopened.getByRole('button', { name: 'Restore' }).click()
  await expect(reopened.getByLabel('Client name')).toHaveValue('Unsaved Client')
  await expect(header(reopened)).toContainText(/^Saved/, { timeout: 15_000 })
  expect(((await api.invoice(Number(invoice.id))).recipient_details as { name: string }).name).toBe('Unsaved Client')
})

test('does not overwrite changes saved in another tab', async ({ page, context, api }) => {
  const invoice = await api.createInvoice()
  const other = await context.newPage()
  await openEditor(page, `/invoices/${invoice.id}`)
  await openEditor(other, `/invoices/${invoice.id}`)

  await other.getByLabel('Client name').fill('Saved In Other Tab')
  await expect(header(other)).toContainText(/^Saved/, { timeout: 15_000 })

  await page.getByLabel('Client name').fill('Stale Edit')
  await expect(header(page)).toContainText('Not saved: changed elsewhere', { timeout: 15_000 })
  await expect(page.getByText(/changed somewhere else since you opened it/)).toBeVisible()
  expect(((await api.invoice(Number(invoice.id))).recipient_details as { name: string }).name).toBe('Saved In Other Tab')

  // Loading the latest version shows the other tab's save, and keeps this tab's edit as a draft to restore.
  await page.getByRole('button', { name: 'Load the latest version' }).click()
  await expect(page.getByLabel('Client name')).toHaveValue('Saved In Other Tab')
  await expect(page.getByText(/The invoice has been saved since then/)).toBeVisible()

  await page.getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByLabel('Client name')).toHaveValue('Stale Edit')
  await expect(header(page)).toContainText(/^Saved/, { timeout: 15_000 })
  expect(((await api.invoice(Number(invoice.id))).recipient_details as { name: string }).name).toBe('Stale Edit')
})

test('rejects a manual invoice number that is already used', async ({ page, api }) => {
  const taken = `E2E-${Date.now()}`
  await api.createInvoice({ invoice_number: taken })

  await openEditor(page, '/invoices/new')
  await page.getByLabel('Invoice number').fill(taken)
  await page.getByLabel('Client name').fill('Someone Else')
  await page.getByRole('button', { name: 'Add the first item' }).click()
  await line(page, 1).getByLabel('Description').fill('Work')
  await line(page, 1).getByLabel('Unit price').fill('100')
  await page.getByRole('button', { name: 'Create invoice' }).click()

  await expect(page.getByText('This invoice number is already used by another invoice.')).toBeVisible()
  await expect(page).toHaveURL(/\/invoices\/new$/)

  // A free manual number is accepted as typed.
  await page.getByLabel('Invoice number').fill(`${taken}-B`)
  await page.getByRole('button', { name: 'Create invoice' }).click()
  await expect(page).toHaveURL(/\/invoices\/\d+$/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`${taken}-B`)
})

test('duplicates an invoice into a new draft and leaves the original unchanged', async ({ page, api }) => {
  const original = await api.createInvoice({ notes: 'Thanks for the work together.' })
  await openEditor(page, `/invoices/${original.id}`)

  await page.getByRole('button', { name: 'Duplicate invoice' }).click()
  const dialog = page.getByRole('dialog', { name: `Duplicate ${original.invoice_number}` })
  await dialog.getByRole('button', { name: 'Duplicate' }).click()

  await expect(page).not.toHaveURL(new RegExp(`/invoices/${original.id}$`))
  await expect(page).toHaveURL(/\/invoices\/\d+$/)
  const copy = await api.invoice(Number(page.url().split('/').pop()))
  await expect(page.getByText(`${original.invoice_number} is unchanged`)).toBeVisible()

  expect(copy.invoice_number).not.toBe(original.invoice_number)
  expect(copy.status).toBe('draft')
  expect(copy.notes).toBe('Thanks for the work together.')
  expect(copy.grand_total).toBe(original.grand_total)
  expect((copy.items as { description: string }[]).map((item) => item.description)).toEqual(['Brand identity design'])

  const after = await api.invoice(Number(original.id))
  expect(after.lock_version).toBe(original.lock_version)
  expect(after.invoice_number).toBe(original.invoice_number)
})

test('names an invoice and finds it by that name in the list', async ({ page, api }) => {
  const name = `Website redesign ${Date.now()}`
  await openEditor(page, '/invoices/new')
  await page.getByLabel('Invoice name').fill(name)
  await page.getByLabel('Client name').fill('Ada Lovelace')
  await page.getByRole('button', { name: 'Add the first item' }).click()
  await line(page, 1).getByLabel('Description').fill('Design')
  await line(page, 1).getByLabel('Unit price').fill('100')
  await page.getByRole('button', { name: 'Create invoice' }).click()
  await expect(page).toHaveURL(/\/invoices\/\d+$/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(name)
  const id = Number(page.url().split('/').pop())
  expect((await api.invoice(id)).name).toBe(name)

  await api.createInvoice({ name: 'Unrelated retainer' })
  await page.goto('/invoices')
  await page.getByPlaceholder('Search number, name or client').fill('redesign')
  const rows = page.getByRole('row').filter({ hasText: name })
  await expect(rows).toHaveCount(1)
  await expect(page.getByRole('row').filter({ hasText: 'Unrelated retainer' })).toHaveCount(0)

  // The name is only for the list: the printed document does not carry it.
  const links = await api.call<{ data: { url: string } }>('POST', `/invoices/${id}/pdf`)
  expect(links.status).toBe(200)
})
