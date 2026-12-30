import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

const FIXTURES = `http://${process.env.E2E_HOST ?? 'localhost'}:4182`

// Per form: the form itself, two rows of `items` with two rows of `parts` each, two rows of `others`.
const PLACES = 1 + 2 + 2 * 2 + 2
const KINDS = 3

const open = async (page: Page) => {
  await page.goto(`${FIXTURES}/radio-groups.html`)
  await expect(page.getByRole('radiogroup')).toHaveCount(2 * PLACES * KINDS)
}

/** What each group of the page shows as chosen, as its position in the group. */
const shown = (page: Page) =>
  page.getByRole('radiogroup').evaluateAll((groups) =>
    groups.map((group) => [...group.querySelectorAll<HTMLInputElement>('input[type=radio]')].findIndex((radio) => radio.checked))
  )

test('no two fields of the page share a group name', async ({ page }) => {
  await open(page)
  const names = await page.getByRole('radiogroup').evaluateAll((groups) =>
    groups.map((group) => [...new Set([...group.querySelectorAll('input')].map((radio) => radio.name))])
  )
  expect(names.every((own) => own.length === 1 && own[0] !== '')).toBe(true)
  expect(new Set(names.flat()).size).toBe(names.length)
})

test('every field shows its own answer, and a choice changes that one alone', async ({ page }) => {
  await open(page)
  const expected = Array.from({ length: 2 * PLACES }, () => [1, 1, 2]).flat()
  expect(await shown(page)).toEqual(expected)

  for (let index = 0; index < expected.length; index++) {
    await page.getByRole('radiogroup').nth(index).locator('input').first().check({ force: true })
    expected[index] = 0
    expect(await shown(page), `after field ${index}`).toEqual(expected)
  }

  const chosen = { size: 'Small', ready: true, stars: 1 }
  const row = { ...chosen, parts: [chosen, chosen] }
  const answers = { ...chosen, items: [row, row], others: [chosen, chosen] }
  await expect.poll(() => page.evaluate(() => (window as unknown as { __data: unknown }).__data)).toEqual({ first: answers, second: answers })
})

test('the arrows stay in the field, and Tab goes to the next row', async ({ page }) => {
  await open(page)
  const sizes = page.locator('#first [data-grid-row]').getByRole('radio', { name: 'Large' })
  await sizes.first().focus()
  await page.keyboard.press('ArrowRight')
  const own = page.locator('#first [data-grid-row]').first().getByRole('radiogroup').first()
  await expect(own.getByRole('radio', { name: 'Small' })).toBeFocused()
  await expect(own.getByRole('radio', { name: 'Small' })).toBeChecked()
  await page.keyboard.press('Tab')
  await expect(page.locator('#first [data-grid-row]').first().getByRole('radiogroup').nth(1).getByRole('radio', { name: 'No' })).toBeFocused()
})

test('a row moved or removed leaves the other answers where they are', async ({ page }) => {
  await open(page)
  const others = page.locator('#second .fk-grid').last().locator('[data-grid-row]')
  await others.nth(0).getByRole('radio', { name: 'Small' }).check()
  await others.nth(0).getByRole('button', { name: 'Move row down' }).click()
  await expect(others.nth(1).getByRole('radio', { name: 'Small' })).toBeChecked()
  await expect(others.nth(0).getByRole('radio', { name: 'Large' })).toBeChecked()
})
