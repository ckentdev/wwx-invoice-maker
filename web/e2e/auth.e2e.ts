import { expect, test } from '@playwright/test'
import { uniqueEmail } from './fixtures'

test('registers, signs out, rejects a wrong password and signs back in', async ({ page }) => {
  const email = uniqueEmail('auth')
  const password = 'correct-horse-battery'

  await page.goto('/')
  await page.getByRole('button', { name: 'Register' }).click()
  await page.getByLabel('Name').fill('Grace Hopper')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel(/^Password/).fill(password)
  await page.getByLabel('Confirm password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()

  await expect(page).toHaveURL(/\/invoices$/)
  await expect(page.getByRole('heading', { name: 'Invoices', level: 1 })).toBeVisible()

  // A new account starts with no invoices: nothing from other accounts shows up.
  await expect(page.getByText(/no invoices yet/i)).toBeVisible()

  await page.getByRole('button', { name: /Grace Hopper/ }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()

  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('not-the-password')
  await page.locator('form').getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('These credentials do not match our records.')).toBeVisible()

  await page.getByLabel('Password').fill(password)
  await page.locator('form').getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Invoices', level: 1 })).toBeVisible()
})
