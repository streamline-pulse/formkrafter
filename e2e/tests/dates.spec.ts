import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { FIXTURES_PORT } from '../playwright.config'

const HOST = process.env.E2E_HOST ?? 'localhost'

const open = async (page: Page, locale = 'en') => {
  // A Monday.
  await page.clock.setFixedTime(new Date('2026-12-21T10:00:00Z'))
  await page.goto(`http://${HOST}:${FIXTURES_PORT}/dates.html?locale=${locale}`)
  await expect(page.locator('.fk-date__toggle').first()).toBeVisible()
}
const picker = (page: Page, index: number) => page.locator('fk-date-input').nth(index)
const data = async (page: Page) => JSON.parse((await page.getByTestId('data').textContent()) ?? '{}')
const focusedDay = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-day'))

test('greys out the forbidden days and says why', async ({ page }) => {
  await open(page)
  const visit = picker(page, 1)
  await visit.locator('.fk-date__toggle').click()

  await expect(visit.locator('[data-day="2026-12-22"]')).not.toHaveAttribute('aria-disabled')
  // Before today, a Saturday, a yearly closed day, a closed period.
  for (const day of ['2026-12-20', '2026-12-26', '2026-12-25', '2026-12-30']) {
    await expect(visit.locator(`[data-day="${day}"]`)).toHaveAttribute('aria-disabled', 'true')
    await expect(visit.locator(`[data-day="${day}"]`)).toHaveAttribute('title', /.+/)
  }
  // Playwright waits for an element that is not aria-disabled: a person can click it.
  await visit.locator('[data-day="2026-12-25"]').click({ force: true })
  await expect(visit.locator('.fk-date__pop')).toBeVisible()
  await expect(visit.locator('.fk-date__reason')).not.toBeEmpty()

  await visit.locator('[data-day="2026-12-22"]').click()
  await expect(visit.locator('.fk-date__pop')).toHaveCount(0)
  await expect(visit.locator('.fk-date__text')).toBeFocused()
  expect(await data(page)).toMatchObject({ visit: '2026-12-22' })
})

test('works with the keyboard alone', async ({ page }) => {
  await open(page)
  const visit = picker(page, 1)
  await visit.locator('.fk-date__text').focus()
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => focusedDay(page)).toBe('2026-12-21')
  for (const [key, day] of [
    ['ArrowRight', '2026-12-22'],
    ['ArrowDown', '2026-12-29'],
    ['Home', '2026-12-28'],
    ['End', '2027-01-03'],
    ['PageDown', '2027-02-03'],
    ['PageUp', '2027-01-03'],
    ['ArrowRight', '2027-01-04'],
  ]) {
    await page.keyboard.press(key)
    await expect.poll(() => focusedDay(page)).toBe(day)
  }
  await page.keyboard.press('Enter')
  expect(await data(page)).toMatchObject({ visit: '2027-01-04' })

  await page.keyboard.press('ArrowDown')
  await expect(visit.locator('.fk-date__pop')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(visit.locator('.fk-date__pop')).toHaveCount(0)
  await expect(visit.locator('.fk-date__text')).toBeFocused()
})

test('a typed date follows the order of the language, and a wrong one says so', async ({ page }) => {
  await open(page, 'fr')
  const birth = picker(page, 0)
  const text = birth.locator('.fk-date__text')
  await text.fill('5/3/1990')
  await text.blur()
  await expect(text).toHaveValue('05/03/1990')
  expect(await data(page)).toMatchObject({ birth: '1990-03-05' })

  await text.fill('31/02/1990')
  await text.blur()
  await expect(page.getByText('Date invalide')).toBeVisible()

  await text.fill('01012020')
  await text.blur()
  await expect(page.getByText('Il faut avoir 18 ans ou plus')).toBeVisible()
})

test('a limit follows the answer to another field, and the hour is kept', async ({ page }) => {
  await open(page)
  await picker(page, 1).locator('.fk-date__text').fill('2026-12-23')
  const delivery = picker(page, 2)
  await delivery.locator('.fk-date__toggle').click()
  await expect(delivery.locator('[data-day="2026-12-23"]')).toHaveAttribute('aria-disabled', 'true')
  await delivery.locator('[data-day="2026-12-24"]').click()
  await expect(delivery.locator('.fk-date__time')).toBeFocused()
  await delivery.locator('.fk-date__time').fill('09:30')
  expect(await data(page)).toMatchObject({ delivery: '2026-12-24T09:30' })
  await delivery.locator('.fk-date__time').fill('07:00')
  await expect(page.locator('.fk-field__error')).toContainText('08:00')
})

test('the end of a period never comes before its start', async ({ page }) => {
  await open(page)
  await picker(page, 3).locator('.fk-date__text').fill('2026-12-28')
  const end = picker(page, 4)
  await end.locator('.fk-date__toggle').click()
  await expect(end.locator('[data-day="2026-12-27"]')).toHaveAttribute('aria-disabled', 'true')
  await end.locator('[data-day="2026-12-28"]').click()
  expect(await data(page)).toMatchObject({ stay: { from: '2026-12-28', to: '2026-12-28' } })
})

test('the calendar fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await open(page, 'fr')
  await picker(page, 4).locator('.fk-date__toggle').click()
  const box = await picker(page, 4).locator('.fk-date__pop').boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.y).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(320)
  expect(box!.y + box!.height).toBeLessThanOrEqual(640)
  const day = await picker(page, 4).locator('.fk-date__day').first().boundingBox()
  expect(day!.height).toBeGreaterThanOrEqual(40)
})
