import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, openEditor, test } from './fixtures'

/** The "New recurring invoice" dialog with the newest invoice picked, at its schedule step. */
async function openRecurringSetup(page: Page) {
  await page.goto('/automations/recurring')
  await page.getByRole('button', { name: 'New recurring invoice' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Make recurring' })
  await dialog.getByRole('listitem').first().getByRole('button').click()
  await expect(dialog.getByRole('list', { name: 'Next invoices' })).toBeVisible()
  return dialog
}

/** Pages to audit, each opened by `visit` and settled before checking. */
const pages: { name: string; visit: (page: Page, invoiceId: number) => Promise<void> }[] = [
  {
    name: 'invoices',
    visit: async (page) => {
      await page.goto('/invoices')
      await expect(page.getByRole('heading', { name: 'Invoices', level: 1 })).toBeVisible()
      await expect(page.getByRole('table')).toBeVisible()
    },
  },
  { name: 'editor-details', visit: (page, id) => openEditor(page, `/invoices/${id}`) },
  {
    name: 'editor-design',
    visit: async (page, id) => {
      await openEditor(page, `/invoices/${id}?view=design`)
      await expect(page.getByLabel('Page size')).toBeVisible()
    },
  },
  { name: 'new-invoice', visit: (page) => openEditor(page, '/invoices/new') },
  {
    name: 'templates',
    visit: async (page) => {
      await page.goto('/templates')
      await expect(page.getByRole('button', { name: 'New invoice from Modern Business' })).toBeVisible()
    },
  },
  {
    name: 'template-editor',
    visit: async (page) => {
      await page.goto('/templates')
      await page.getByRole('button', { name: 'Customize Corporate' }).click()
      await expect(page.getByLabel('Template name')).toBeVisible()
      await expect(page.getByLabel('Page size')).toBeVisible()
    },
  },
  {
    name: 'contacts',
    visit: async (page) => {
      await page.goto('/contacts')
      await expect(page.getByRole('heading', { name: 'Contacts', level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
    },
  },
  {
    name: 'contact-new',
    visit: async (page) => {
      await page.goto('/contacts/new')
      await expect(page.getByLabel('Street address')).toBeVisible()
    },
  },
  {
    name: 'emails',
    visit: async (page) => {
      await page.goto('/emails')
      await expect(page.getByRole('heading', { name: 'Emails', level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
    },
  },
  {
    name: 'settings-email-templates',
    visit: async (page) => {
      await page.goto('/settings/email/templates')
      await expect(page.getByRole('heading', { name: 'Standard' })).toBeVisible()
    },
  },
  {
    name: 'recurring',
    visit: async (page) => {
      await page.goto('/automations/recurring')
      await expect(page.getByRole('heading', { name: 'Recurring invoices', level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
    },
  },
  {
    name: 'recurring-new',
    visit: async (page) => {
      await openRecurringSetup(page)
    },
  },
  {
    name: 'recurring-detail',
    visit: async (page) => {
      const dialog = await openRecurringSetup(page)
      await dialog.getByRole('button', { name: 'Create recurring invoice' }).click()
      await expect(page.getByRole('heading', { name: 'Runs' })).toBeVisible()
      await page.waitForLoadState('networkidle')
    },
  },
  ...(['sending', 'history'] as const).map((slug) => ({
    name: `automations-${slug}`,
    visit: async (page: Page) => {
      await page.goto(`/automations/${slug}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
    },
  })),
  {
    name: 'invoices-scheduled',
    visit: async (page) => {
      await page.goto('/invoices/scheduled')
      await expect(page.getByRole('heading', { name: 'Scheduled', level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
    },
  },
  ...['numbering', 'general', 'email', 'automation', 'appearance'].map((slug) => ({
    name: `settings-${slug}`,
    visit: async (page: Page) => {
      await page.goto(`/settings/${slug}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
    },
  })),
]

/**
 * Serious and critical WCAG 2.1 AA violations. Colour contrast inside a rendered invoice page is left out: those
 * colours are the user's own printed design (and template thumbnails are pictures of one), not the app's UI.
 */
async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const violations = []
  for (const violation of results.violations) {
    if (violation.impact !== 'serious' && violation.impact !== 'critical') continue
    const nodes = []
    for (const node of violation.nodes) {
      const selector = node.target.join(' ')
      const inInvoice = violation.id === 'color-contrast' && (await page.evaluate((target) => document.querySelector(target)?.closest('.invoice-page') != null, selector))
      if (!inInvoice) nodes.push(selector)
    }
    if (nodes.length) violations.push({ rule: violation.id, impact: violation.impact, help: violation.help, targets: nodes.slice(0, 5) })
  }
  return violations
}

test.describe('accessibility (axe, WCAG 2.1 AA)', () => {
  test('sign-in page has no serious or critical violations', async ({ browser }) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
    expect(await seriousViolations(page)).toEqual([])
    await page.getByRole('button', { name: 'Register' }).click()
    expect(await seriousViolations(page)).toEqual([])
    await context.close()
  })

  for (const entry of pages) {
    test(`${entry.name} has no serious or critical violations`, async ({ page, api }) => {
      const invoice = await api.createInvoice()
      await entry.visit(page, Number(invoice.id))
      expect(await seriousViolations(page)).toEqual([])
    })
  }

  test('the email dialog has no serious or critical violations while composing or reviewing', async ({ page, api }) => {
    await api.call('PUT', '/settings/email', { provider: 'system', from_name: null, from_email: null, reply_to: null, smtp_host: null, smtp_port: null, smtp_encryption: null, smtp_username: null, smtp_password: null })
    const invoice = await api.createInvoice({ recipient_details: { name: 'Ada', email: 'ada@acme.test' } })
    await openEditor(page, `/invoices/${invoice.id}`)
    await page.getByRole('button', { name: 'Email', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: /^Email / })
    await expect(dialog.getByRole('button', { name: 'Review email' })).toBeVisible()
    expect(await seriousViolations(page)).toEqual([])
    await dialog.getByRole('button', { name: 'Review email' }).click()
    await expect(dialog.getByRole('button', { name: 'Send now' })).toBeVisible()
    expect(await seriousViolations(page)).toEqual([])
  })

  test('dark mode keeps sufficient contrast on the editor', async ({ page, api }) => {
    const invoice = await api.createInvoice()
    await page.emulateMedia({ colorScheme: 'dark' })
    await openEditor(page, `/invoices/${invoice.id}`)
    expect(await seriousViolations(page)).toEqual([])
  })
})

test('one parent menu lists every module in its child menu', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/automations/recurring')
  const rail = page.getByRole('navigation', { name: 'Workspace' })
  await expect(rail.getByRole('button', { name: 'Invoice Maker' })).toHaveAttribute('aria-current', 'page')
  await expect(rail.getByRole('button')).toHaveCount(3) // the menu, hide menu, and the account menu
  const menu = page.getByRole('complementary', { name: 'Invoice Maker' })
  for (const heading of ['Invoices', 'Contacts', 'Automations', 'Settings']) await expect(menu.getByText(heading, { exact: true })).toBeVisible()
  for (const link of ['All invoices', 'Emails', 'Templates', 'All contacts', 'Recurring invoices', 'Numbering', 'Appearance']) await expect(menu.getByRole('link', { name: link })).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Recurring invoices' })).toHaveAttribute('aria-current', 'page')
  await page.screenshot({ path: testInfo.outputPath('menu.png') })
})

test.describe('responsive layout', () => {
  for (const width of [375, 768, 1280]) {
    test(`no horizontal scrolling at ${width}px`, async ({ page, api }, testInfo) => {
      // One test walks every page, so it needs longer than the default per-test limit.
      test.setTimeout(360_000)
      const invoice = await api.createInvoice()
      await page.setViewportSize({ width, height: width < 768 ? 812 : 900 })
      for (const entry of pages) {
        await entry.visit(page, Number(invoice.id))
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        await page.screenshot({ path: testInfo.outputPath(`${entry.name}-${width}.png`), fullPage: true })
        expect(overflow, `${entry.name} at ${width}px scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(0)
      }
    })
  }
})
