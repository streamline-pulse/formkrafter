import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { FIXTURES_PORT } from '../playwright.config'

const HOST = process.env.E2E_HOST ?? 'localhost'

const open = async (page: Page, locale = 'en') => {
  await page.clock.setFixedTime(new Date('2026-12-21T10:00:00Z'))
  await page.goto(`http://${HOST}:${FIXTURES_PORT}/following.html?locale=${locale}`)
  await expect(page.locator('.fk-date__text').first()).toBeVisible()
}
const data = async (page: Page) => JSON.parse((await page.getByTestId('data').textContent()) ?? '{}')
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true })

test('a rule hides, empties and requires a field from a calculated one', async ({ page }) => {
  await open(page)
  await page.locator('.fk-date__text').first().fill('2015-05-01')
  await expect(field(page, 'Age')).toHaveValue('11')
  await expect(field(page, 'Age')).toHaveAttribute('readonly', '')
  const guardian = page.getByLabel(/^Guardian/)
  await guardian.fill('Afi')
  await guardian.fill('')
  await guardian.blur()
  await expect(page.getByText('This field is required')).toBeVisible()
  await guardian.fill('Afi')
  expect(await data(page)).toMatchObject({ guardian: 'Afi', age: 11 })

  await page.locator('.fk-date__text').first().fill('1990-05-01')
  await expect(guardian).toHaveCount(0)
  expect(await data(page)).toEqual({ birth: '1990-05-01', age: 36, start: '2026-12-22' })
})

test('a total follows its parts', async ({ page }) => {
  await open(page)
  await field(page, 'Quantity').fill('3')
  await field(page, 'Unit price').fill('0.335')
  await expect(field(page, 'Total')).toHaveValue('1.01')
})

test('two patterns and a comparison, each with its message', async ({ page }) => {
  await open(page, 'fr')
  await page.getByLabel(/^Compte(?!,)/).fill('12')
  await page.getByLabel(/^Compte(?!,)/).blur()
  await expect(page.getByText('Commencez par les deux lettres du pays')).toBeVisible()
  await page.getByLabel(/^Compte(?!,)/).fill('TG12')
  await expect(page.getByText('Terminez par quatre chiffres')).toBeVisible()
  await page.getByLabel(/^Compte(?!,)/).fill('TG1234')
  await page.getByLabel(/^Compte, encore/).fill('TG1235')
  await page.getByLabel(/^Compte, encore/).blur()
  await expect(page.getByText('Les deux comptes sont différents')).toBeVisible()
  await page.getByLabel(/^Compte(?!,)/).fill('TG1235')
  await expect(page.getByText('Les deux comptes sont différents')).toHaveCount(0)
})
