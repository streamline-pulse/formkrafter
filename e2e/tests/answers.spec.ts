import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { FIXTURES_PORT } from '../playwright.config'

const HOST = process.env.E2E_HOST ?? 'localhost'

const open = async (page: Page, locale = 'en') => {
  await page.goto(`http://${HOST}:${FIXTURES_PORT}/answers.html?locale=${locale}`)
  await expect(page.getByLabel(/^(Plate|Plaque)/)).toBeVisible()
}
const data = async (page: Page) => JSON.parse((await page.getByTestId('data').textContent()) ?? '{}')

test('a text is tidied when it is left, then looked up', async ({ page }) => {
  await open(page, 'fr')
  await page.getByLabel(/^Plaque/).fill(' tg 1234 ab ')
  await page.keyboard.press('Tab')
  await expect(page.getByLabel(/^Plaque/)).toHaveValue('TG 1234 AB')
  await expect(page.getByText('Plaque déjà enregistrée')).toBeVisible()
  await page.getByLabel(/^Plaque/).fill('TG 9')
  await expect(page.getByText('Plaque déjà enregistrée')).toHaveCount(0)
})

test('a number is typed plainly and shown with its thousands apart', async ({ page }) => {
  await open(page, 'fr')
  const value = page.getByLabel(/^Valeur déclarée/)
  await value.pressSequentially('1250250')
  await expect(value).toHaveValue('1250250')
  await page.keyboard.press('Tab')
  await expect(value).toHaveValue(/^1\s250\s250$/)
  await expect(page.getByText('Doit être un multiple de 500')).toBeVisible()
  expect(await data(page)).toMatchObject({ value: 1250250 })
})

test('a field can wait to be left before it shows its error', async ({ page }) => {
  await open(page)
  const reason = page.getByLabel(/^Reason/)
  await reason.pressSequentially('too short')
  await expect(page.getByText('At least 3 word(s)')).toHaveCount(0)
  await reason.blur()
  await expect(page.getByText('At least 3 word(s)')).toBeVisible()
  await reason.pressSequentially(' no more')
  await expect(page.getByText('At least 3 word(s)')).toHaveCount(0)
})

test('files are refused before they are sent, and rows are counted', async ({ page }) => {
  await open(page)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('a') },
    { name: 'b.txt', mimeType: 'text/plain', buffer: Buffer.from('b') },
    { name: 'c.png', mimeType: 'image/png', buffer: Buffer.alloc(20_000) },
  ])
  await expect(page.getByText('b.txt — This type of file is not accepted')).toBeVisible()
  await expect(page.getByText('c.png — File too large')).toBeVisible()
  await expect(page.locator('.fk-file__selected')).toHaveCount(1)

  await page.getByRole('button', { name: 'Submit' }).click()
  await expect(page.getByText('Owners: one at least')).toBeVisible()
  await page.locator('.fk-grid__add').click()
  await page.locator('.fk-grid__add').click()
  await page.getByLabel(/^Card/).nth(0).fill('7')
  await page.getByLabel(/^Card/).nth(1).fill('7')
  await expect(page.getByText('This value is already taken')).toHaveCount(1)
})
