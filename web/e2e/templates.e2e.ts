import { Api, expect, registerAccount, test } from './fixtures'

type Template = { id: number; name: string; is_system: boolean; based_on: string | null; layout_config: { body: { blocks: { type: string; props: Record<string, unknown> }[] } } }
const templates = async (api: Api) => (await api.call<{ data: Template[] }>('GET', '/templates')).body.data
const tableProps = (template: Template) => template.layout_config.body.blocks.find((block) => block.type === 'line_items')!.props

test('customizes a built-in template into a personal copy, edits it and saves, leaving the built-in untouched', async ({ page, api }) => {
  const mine = `Corporate mine ${Date.now()}`
  await page.goto('/templates')
  await page.getByRole('button', { name: 'Customize Corporate' }).click()
  await expect(page).toHaveURL(/\/templates\/\d+\/edit$/)
  const nameField = page.getByLabel('Template name')
  await expect(nameField).toHaveValue(/^Corporate \(copy\)/)
  await expect(page.getByRole('status').filter({ hasText: /^Saved/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save template' })).toBeDisabled()

  await nameField.fill(mine)
  await page.getByLabel('Template description').fill('Net amount column on')
  await page.getByRole('complementary', { name: 'Design tools' }).getByText('Line items', { exact: true }).click()
  await page.getByRole('complementary', { name: 'Properties' }).getByLabel('Show Total excl. VAT column').check()
  await expect(page.getByRole('status').filter({ hasText: 'Unsaved changes' })).toBeVisible()

  await page.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByRole('status').filter({ hasText: /^Saved/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save template' })).toBeDisabled()

  const all = await templates(api)
  const copy = all.find((template) => template.name === mine)!
  expect(copy).toMatchObject({ is_system: false, based_on: 'corporate' })
  expect(tableProps(copy).showTotalExcl).toBe(true)
  expect(tableProps(all.find((template) => template.is_system && template.name === 'Corporate')!).showTotalExcl).toBeUndefined()

  // It is listed under the account's own templates, can be reopened, and starts new invoices with its design.
  await page.goto('/templates')
  await expect(page.getByRole('region', { name: 'Your templates' }).or(page.locator('section', { hasText: 'Your templates' })).getByText(mine)).toBeVisible()
  await page.getByRole('button', { name: `Edit ${mine}` }).click()
  await expect(page.getByLabel('Template name')).toHaveValue(mine)
  await page.getByRole('button', { name: 'Use for a new invoice' }).click()
  await expect.poll(() => page.url()).toContain(`/invoices/new?template=${copy.id}`)
})

test('built-in templates cannot be opened for editing, only copied', async ({ page, api }) => {
  const builtIn = (await templates(api)).find((template) => template.is_system && template.name === 'Elegant')!
  await page.goto(`/templates/${builtIn.id}/edit`)
  await expect(page.getByText('“Elegant” is a built-in template')).toBeVisible()
  await expect(page.getByLabel('Template name')).toHaveCount(0)

  await page.getByRole('button', { name: 'Customize a copy' }).click()
  await expect(page).toHaveURL(/\/templates\/\d+\/edit$/)
  await expect(page.getByLabel('Template name')).toHaveValue(/^Elegant \(copy\)/)
})

test('creates a new template from scratch and opens it in the designer', async ({ page, api }) => {
  const name = `Fresh start ${Date.now()}`
  await page.goto('/templates')
  await page.getByRole('button', { name: 'New template' }).click()
  await page.getByRole('dialog', { name: 'New template' }).getByLabel(/Name/).fill(name)
  await page.getByRole('button', { name: 'Create and design' }).click()

  await expect(page).toHaveURL(/\/templates\/\d+\/edit$/)
  await expect(page.getByLabel('Template name')).toHaveValue(name)
  expect((await templates(api)).find((template) => template.name === name)).toMatchObject({ is_system: false, based_on: null })
  // The designer is there, without the invoice-only controls.
  await expect(page.getByRole('complementary', { name: 'Design tools' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save as template' })).toHaveCount(0)
})

test('keeps a name clash and a discarded edit from changing the saved template', async ({ page, api }) => {
  const first = `Clash A ${Date.now()}`
  const second = `Clash B ${Date.now()}`
  const base = (await templates(api)).find((template) => template.is_system)!
  for (const name of [first, second]) expect((await api.call('POST', '/templates', { name, description: null, layout_config: base.layout_config })).status).toBe(201)
  const target = (await templates(api)).find((template) => template.name === second)!

  await page.goto(`/templates/${target.id}/edit`)
  await page.getByLabel('Template name').fill(first)
  await page.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByText(/already have a template/i)).toBeVisible()
  expect((await templates(api)).find((template) => template.id === target.id)!.name).toBe(second)

  // Leaving with unsaved changes asks first; discarding keeps the saved name.
  await page.getByRole('link', { name: 'Back to templates' }).click()
  await page.getByRole('button', { name: 'Discard changes' }).click()
  await expect(page).toHaveURL(/\/templates$/)
  expect((await templates(api)).find((template) => template.id === target.id)!.name).toBe(second)
})

test('templates belong to the account: another account cannot see or change them', async ({ api }) => {
  const mine = (await api.call<{ data: Template }>('POST', '/templates', { name: `Private ${Date.now()}`, description: null, layout_config: (await templates(api)).find((template) => template.is_system)!.layout_config })).body.data
  const stranger = new Api((await registerAccount('templates')).token)

  expect((await templates(stranger)).some((template) => template.id === mine.id)).toBe(false)
  expect((await stranger.call('GET', `/templates/${mine.id}`)).status).toBe(404)
  expect((await stranger.call('PATCH', `/templates/${mine.id}`, { name: 'Taken over' })).status).toBe(404)
  expect((await stranger.call('DELETE', `/templates/${mine.id}`)).status).toBe(404)
  expect((await templates(stranger)).every((template) => template.is_system)).toBe(true)
})
