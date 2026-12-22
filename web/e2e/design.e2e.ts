import { Api, expect, openEditor, registerAccount, test } from './fixtures'

test('switches designer tools with the mouse and the keyboard', async ({ page, api }) => {
  const invoice = await api.createInvoice()
  await openEditor(page, `/invoices/${invoice.id}`)
  await page.getByRole('button', { name: 'Design' }).click()

  const tabs = page.getByRole('tablist', { name: 'Design tools' })
  await expect(tabs.getByRole('tab')).toHaveText(['Elements', 'Layout', 'Style', 'Page'])
  await expect(tabs.getByRole('tab', { name: 'Elements' })).toHaveAttribute('aria-selected', 'true')

  await tabs.getByRole('tab', { name: 'Style' }).click()
  await expect(tabs.getByRole('tab', { name: 'Style' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'tools-tab-style')

  await page.keyboard.press('ArrowRight')
  await expect(tabs.getByRole('tab', { name: 'Page' })).toBeFocused()
  await expect(tabs.getByRole('tab', { name: 'Page' })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Home')
  await expect(tabs.getByRole('tab', { name: 'Elements' })).toHaveAttribute('aria-selected', 'true')
})

test('applies a template to the design and keeps the invoice content', async ({ page, api }) => {
  const invoice = await api.createInvoice()
  const templates = (await api.call<{ data: { id: number; name: string }[] }>('GET', '/templates')).body.data
  const creative = templates.find((template) => template.name === 'Creative')!
  expect(creative).toBeTruthy()

  await openEditor(page, `/invoices/${invoice.id}`)
  await page.getByRole('button', { name: 'Design' }).click()
  await page.getByRole('button', { name: 'Templates' }).click()
  await page.getByRole('dialog', { name: 'Choose a template' }).getByRole('button', { name: /Creative/ }).click()
  await page.getByRole('button', { name: 'Apply template' }).click()
  await expect(page.getByText('Applied “Creative”. Your content is unchanged.')).toBeVisible()

  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('form h1 + p')).toContainText(/^Saved/)

  const saved = await api.invoice(Number(invoice.id))
  expect(saved.template_id).toBe(creative.id)
  expect((saved.layout_config as { theme: { accentColor: string } }).theme.accentColor.toUpperCase()).toBe('#DB2777')
  expect(saved.grand_total).toBe(invoice.grand_total)
  expect((saved.recipient_details as { name: string }).name).toBe('Ada Lovelace')
})

test('previews and downloads the PDF the server renders', async ({ page, api }) => {
  const invoice = await api.createInvoice()
  await openEditor(page, `/invoices/${invoice.id}`)

  await page.getByRole('button', { name: 'PDF', exact: true }).click()
  const preview = page.getByRole('dialog', { name: `${invoice.invoice_number} — PDF` })
  await expect(preview.locator('iframe')).toBeVisible({ timeout: 30_000 })

  const downloadPromise = page.waitForEvent('download', { timeout: 30_000 })
  await preview.getByRole('button', { name: /Download/ }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toContain(String(invoice.invoice_number))
  expect(download.suggestedFilename()).toMatch(/\.pdf$/)
  // Automated Edge cancels saving proxied downloads to disk, so the file behind the download link is checked directly.
  const file = await page.request.get(download.url())
  expect(file.headers()['content-type']).toBe('application/pdf')
  expect(file.headers()['content-disposition']).toContain('attachment')
  const bytes = await file.body()
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-')
  expect(Number(file.headers()['content-length'])).toBe(bytes.byteLength)
})

test('refuses another account’s invoice and its PDF', async ({ page, api }) => {
  const mine = await api.createInvoice()
  const stranger = new Api((await registerAccount('stranger')).token)

  expect((await stranger.call('GET', `/invoices/${mine.id}`)).status).toBe(404)
  expect((await stranger.call('GET', `/invoices/${mine.id}/pdf`)).status).toBe(404)
  expect((await stranger.call('POST', `/invoices/${mine.id}/duplicate`, {})).status).toBe(404)

  await page.goto(`/invoices/${mine.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(String(mine.invoice_number))
})

test('renames summary labels from the editor and shows them on the design', async ({ page, api }) => {
  const invoice = await api.createInvoice()
  await openEditor(page, `/invoices/${invoice.id}`)

  const summary = page.locator('dl').filter({ hasText: 'Total excluding tax' })
  await expect(summary.getByRole('term')).toHaveText(['Subtotal', 'Total excluding tax', 'Tax (10% on $2,400.00)', 'Total', 'Amount due'])

  await page.getByRole('button', { name: 'Edit labels' }).click()
  await page.getByRole('textbox', { name: 'Tax label', exact: true }).fill('VAT')
  await page.getByRole('textbox', { name: 'Amount due label' }).fill('Balance due')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(summary.getByRole('term')).toHaveText(['Subtotal', 'Total excluding tax', 'VAT (10% on $2,400.00)', 'Total', 'Balance due'])
  await expect(page.locator('form h1 + p')).toContainText(/^Saved/, { timeout: 15_000 })

  const saved = await api.invoice(Number(invoice.id))
  const totals = (saved.layout_config as { body: { blocks: { type: string; props: Record<string, unknown> }[] } }).body.blocks.find((block) => block.type === 'totals')!
  expect(totals.props).toMatchObject({ labelTax: 'VAT', labelDue: 'Balance due' })

  await page.getByRole('button', { name: 'Design' }).click()
  await expect(page.getByText('VAT (10% on $2,400.00)')).toBeVisible()
  await expect(page.getByText('$2,640.00 USD')).toBeVisible()
})

test('arranges the table columns and merges price and quantity, then saves the design', async ({ page, api }) => {
  const invoice = await api.createInvoice()
  await openEditor(page, `/invoices/${invoice.id}?view=design`)
  await page.getByRole('complementary', { name: 'Design tools' }).getByText('Line items', { exact: true }).click()
  const properties = page.getByRole('complementary', { name: 'Properties' })
  const headings = () => page.getByRole('region', { name: /^Page 1 of/ }).getByRole('columnheader').allTextContents()

  expect(await headings()).toEqual(['Code', 'Description', 'Qty', 'Unit', 'Unit price', 'Discount', 'Tax', 'Amount'])
  await properties.getByRole('button', { name: 'Move Amount up' }).click()
  await expect.poll(headings).toEqual(['Code', 'Description', 'Qty', 'Unit', 'Unit price', 'Discount', 'Amount', 'Tax'])

  await properties.getByLabel('Price and quantity in one column').check()
  await expect.poll(headings).toEqual(['Code', 'Description', 'Unit', 'Price x Qty', 'Discount', 'Amount', 'Tax'])
  await expect(page.getByRole('region', { name: /^Page 1 of/ }).getByText('$1,200.00 x 2')).toBeVisible()

  await properties.getByRole('button', { name: 'Hide Discount' }).click()
  await expect.poll(headings).toEqual(['Code', 'Description', 'Unit', 'Price x Qty', 'Amount', 'Tax'])
  await properties.getByRole('button', { name: 'Show Discount' }).click()
  await properties.getByLabel('Show Total excl. VAT column').check()
  await properties.getByLabel('Show Total incl. VAT column').check()
  await expect.poll(headings).toEqual(['Code', 'Description', 'Unit', 'Price x Qty', 'Discount', 'Amount', 'Tax', 'Total excl. VAT', 'Total incl. VAT'])

  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('form h1 + p')).toContainText(/^Saved/)
  const saved = (await api.invoice(Number(invoice.id))).layout_config as { body: { blocks: { type: string; props: Record<string, unknown> }[] } }
  const table = saved.body.blocks.find((block) => block.type === 'line_items')!
  expect(table.props.mergePriceQuantity).toBe(true)
  expect(table.props.showTotalExcl).toBe(true)
  expect(table.props.showTotalIncl).toBe(true)
  expect(table.props.columnOrder).toEqual(['code', 'description', 'quantity', 'unit', 'unit_price', 'discount', 'amount', 'tax'])
})
