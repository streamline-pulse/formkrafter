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

  test('two zones picked on a map in the same task are both kept', async ({ page }) => {
    const zones = page.locator('.fk-geo__zone')
    await expect(zones).toHaveCount(3)
    await zones.evaluateAll((paths) => {
      for (const path of [paths[0], paths[2]]) {
        const box = path.getBoundingClientRect()
        const at = { bubbles: true, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }
        for (const type of ['mousedown', 'mouseup', 'click']) path.dispatchEvent(new MouseEvent(type, at))
      }
    })
    await expect(page.locator('.fk-geo__chip')).toHaveCount(2)
    expect((await data(page)).zones).toEqual([
      { code: 'north', name: 'North' },
      { code: 'south', name: 'South' },
    ])
  })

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

// The unit on screen is the one stored, whichever of the number and the unit comes first.
test.describe('a number and its unit', () => {
  const fields = [
    { key: 'price', number: '.fk-money__amount:not(.fk-measure__value)', unit: '.fk-money__currency:not(.fk-measure__unit)', units: ['XOF', 'EUR', 'USD'], amount: 'amount', name: 'currency' },
    { key: 'size', number: '.fk-measure__value', unit: '.fk-measure__unit', units: ['m', 'km', 'cm'], amount: 'value', name: 'unit' },
  ]

  for (const field of fields) {
    test(`${field.key}: chosen before, after, then changed twice`, async ({ page }) => {
      await page.goto(`${FIXTURES}/rapid-changes.html`)
      const number = page.locator(field.number)
      const unit = page.locator(field.unit)
      const [usual, other, third] = field.units
      // Real clicks and keys: right after the load, WebKit reports this visible form as hidden, and
      // the actions that wait for a visible element never start.
      const place = async (clickCount = 1) => {
        const box = (await number.boundingBox())!
        await page.mouse.click(box.x + 20, box.y + box.height / 2, { clickCount })
      }
      const type = async (text: string) => {
        await place()
        await page.keyboard.type(text)
      }
      const pick = (name: string) =>
        unit.evaluate((select: HTMLSelectElement, value) => {
          select.value = value
          select.dispatchEvent(new Event('change', { bubbles: true }))
        }, name)
      const agree = async (amount: number, name: string) => {
        await expect(unit).toHaveValue(name)
        await expect(number).toHaveValue(String(amount))
        await expect
          .poll(async () => (await data(page))[field.key])
          .toMatchObject({ [field.amount]: amount, [field.name]: name })
      }

      await pick(other)
      await type('12')
      await agree(12, other)

      await pick(third)
      await agree(12, third)
      await pick(usual)
      await agree(12, usual)

      await pick(other)
      await place(3)
      await page.keyboard.press('Backspace')
      await expect(unit).toHaveValue(other)
      await type('7')
      await agree(7, other)
    })
  }
})
