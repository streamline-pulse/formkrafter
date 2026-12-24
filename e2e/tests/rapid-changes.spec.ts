import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

const FIXTURES = `http://${process.env.E2E_HOST ?? 'localhost'}:4182`

const data = async (page: Page) =>
  JSON.parse((await page.getByTestId('data').textContent()) ?? '{}')

type Gap = 'task' | 'frame'

// Fills the inputs one after the other from inside the page: in one task, as an
// autofill does, or in separate tasks with the next frame held back until the end.
const fillAll = (page: Page, selector: string, values: string[], gap: Gap) =>
  page.evaluate(
    async ({ selector, values, gap }) => {
      const inputs = [...document.querySelectorAll<HTMLInputElement>(selector)]
      const frame = window.requestAnimationFrame
      const held: FrameRequestCallback[] = []
      if (gap === 'frame') window.requestAnimationFrame = (callback) => held.push(callback)

      for (const [index, value] of values.entries()) {
        inputs[index].value = value
        inputs[index].dispatchEvent(new Event('input', { bubbles: true }))
        if (gap === 'frame') await new Promise((resolve) => setTimeout(resolve, 5))
      }

      window.requestAnimationFrame = frame
      for (const callback of held) frame(callback)
    },
    { selector, values, gap },
  )

test.describe('changes that follow each other before a render', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${FIXTURES}/rapid-changes.html`)
    await expect(page.locator('.fk-grid__add')).toBeVisible()
  })

  for (const gap of ['task', 'frame'] as const) {
    const when = `in the same ${gap}`

    test(`two cells of a grid row keep both values, ${when}`, async ({ page }) => {
      await page.locator('.fk-grid__add').click()
      await expect(page.locator('.fk-grid__row')).toHaveCount(1)

      await fillAll(page, '.fk-grid__row input', ['Review', 'Direction'], gap)

      await expect(page.locator('.fk-grid__row input').first()).toHaveValue('Review')
      await expect(page.locator('.fk-grid__row input').last()).toHaveValue('Direction')
      expect((await data(page)).steps).toEqual([{ step: 'Review', actor: 'Direction' }])
    })

    test(`the parts of an address keep all their values, ${when}`, async ({ page }) => {
      const parts = await page.locator('.fk-address input').count()
      const values = Array.from({ length: parts }, (_, index) => `part ${index + 1}`)

      await fillAll(page, '.fk-address input', values, gap)

      expect(Object.values((await data(page)).address)).toEqual(values)
    })

    test(`both ends of a period are kept, ${when}`, async ({ page }) => {
      await fillAll(page, '.fk-range input', ['2026-01-05', '2026-01-09'], gap)

      expect((await data(page)).period).toEqual({ from: '2026-01-05', to: '2026-01-09' })
    })
  }

  test('a row added then filled without a pause keeps every cell', async ({ page }) => {
    for (let row = 0; row < 12; row++) {
      await page.locator('.fk-grid__add').click()
      const cells = page.locator('.fk-grid__row').nth(row).locator('input')
      await cells.first().fill(`step ${row}`)
      await cells.last().fill(`actor ${row}`)
    }

    expect((await data(page)).steps).toEqual(
      Array.from({ length: 12 }, (_, row) => ({ step: `step ${row}`, actor: `actor ${row}` })),
    )
  })
})
