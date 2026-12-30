import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const FIXTURES = `http://${process.env.E2E_HOST ?? 'localhost'}:4182`

const open = async (page: Page, theme = 'light') => {
  await page.goto(`${FIXTURES}/content-and-choices.html?theme=${theme}`)
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready)
  await expect(page.getByRole('heading', { level: 1, name: 'Workshop registration' })).toBeVisible()
}

const data = (page: Page) => page.evaluate(() => (window as unknown as { __data: Record<string, unknown> }).__data)

const verdict = (page: Page) =>
  page.locator('#renderer').evaluate((el) =>
    (el as HTMLElement & { validate: () => Promise<{ valid: boolean; errors: Record<string, string> }> }).validate()
  )

const violations = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((node) => node.target.join(' ')) }))
}

test.describe('content bricks', () => {
  test('say their kind, their title and their text to a screen reader', async ({ page }) => {
    await open(page)
    const notices = page.getByRole('note')
    await expect(notices).toHaveCount(4)
    await expect(notices.nth(0)).toMatchAriaSnapshot(`
      - note:
        - paragraph: Information Seats
        - paragraph:
          - text: "They are"
          - strong: limited
          - text: ":"
          - link "read more":
            - /url: https://example.org/seats
          - text: "."
    `)
    await expect(notices.nth(3)).toContainText('Danger')
    await expect(page.getByRole('listitem')).toHaveText(['a pen;', 'an identity card.', 'sign;', 'sit down.'])
    await expect(page.locator('ul.fk-content__list')).toHaveCSS('list-style-type', 'disc')
    await expect(page.locator('ol.fk-content__list')).toHaveCSS('list-style-type', 'decimal')
    await expect(page.getByRole('separator')).toHaveCount(1)
  })

  test('an alert is told by its background, without a coloured line on its side', async ({ page }) => {
    await open(page)
    const looks = await page.locator('.fk-alert').evaluateAll((all) =>
      all.map((el) => {
        const { backgroundColor, borderLeftWidth, borderRightWidth, borderLeftColor, borderRightColor } = getComputedStyle(el)
        return { backgroundColor, even: borderLeftWidth === borderRightWidth && borderLeftColor === borderRightColor }
      })
    )
    expect(new Set(looks.map(({ backgroundColor }) => backgroundColor)).size).toBe(4)
    expect(looks.every(({ even }) => even)).toBe(true)
  })

  test('an image has its text, a decorative one has none, an unsafe address shows nothing', async ({ page }) => {
    await open(page)
    await expect(page.getByRole('img', { name: 'The sun over the lagoon' })).toBeVisible()
    await expect(page.getByRole('figure').first()).toContainText('The place')
    await expect(page.locator('img')).toHaveCount(2)
    await expect(page.locator('img').nth(1)).toHaveAttribute('alt', '')
  })
})

test.describe('choice bricks, with the keyboard alone', () => {
  test('answer a whole form', async ({ page }) => {
    await open(page)
    expect((await verdict(page)).valid).toBe(false)

    await page.getByRole('combobox', { name: /^Country/ }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.fk-select__search')).toBeFocused()
    await page.keyboard.type('gha')
    await expect(page.locator('.fk-select__dropdown').getByRole('option')).toHaveText([/Afghanistan/, /Ghana/])
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await data(page)).country).toBe('GH')

    await page.keyboard.press('Tab')
    await expect(page.getByRole('combobox', { name: 'Phone, country' })).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.type('01 97 12 34 56')
    await expect.poll(async () => (await data(page)).phone).toBe('+2290197123456')

    await page.keyboard.press('Tab')
    await expect(page.getByRole('radio', { name: 'Yes' })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => (await data(page)).first).toBe(false)

    await page.keyboard.press('Tab')
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('radio', { name: '3 out of 5' })).toBeChecked()
    await expect.poll(async () => (await data(page)).rating).toBe(3)

    await page.getByRole('checkbox').focus()
    await page.keyboard.press('Space')
    await expect.poll(async () => (await data(page)).terms).toBe(true)
    expect(await verdict(page)).toMatchObject({ valid: true })
  })

  // The search box takes the focus by a timer after each drawing: one still pending when an
  // option is chosen must not take it back from the field.
  test('a country chosen at once leaves the focus on its field', async ({ page }) => {
    await open(page)
    const country = page.getByRole('combobox', { name: /^Country/ })
    await country.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.fk-select__search')).toBeFocused()
    await page.evaluate(async () => {
      const pending: (() => void)[] = []
      const real = window.setTimeout
      window.setTimeout = ((run: () => void, ms?: number) => (ms ? real(run, ms) : pending.push(run))) as typeof setTimeout
      const press = (key: string) =>
        document.querySelector('.fk-select__search')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      press('ArrowDown')
      await new Promise((resolve) => real(resolve, 200))
      press('Enter')
      pending.forEach((run) => run())
      window.setTimeout = real
    })
    await expect(page.locator('.fk-select__search')).toHaveCount(0)
    await expect(country).toBeFocused()
  })

  test('Tab pressed before the list is gone goes to the next field', async ({ page }) => {
    await open(page)
    await page.getByRole('combobox', { name: /^Country/ }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.fk-select__search')).toBeFocused()
    await page.evaluate(() => {
      const real = window.requestAnimationFrame
      window.requestAnimationFrame = (run) => setTimeout(() => real(run), 400) as unknown as number
    })
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await expect(page.locator('.fk-select__search')).toHaveCount(0)
    await expect(page.getByRole('combobox', { name: 'Phone, country' })).toBeFocused()
  })

  test('the focused star and choice show it', async ({ page }) => {
    await open(page)
    for (const [role, shape] of [['Yes', '.fk-yes-no__choice'], ['1 out of 5', '.fk-rating__star']]) {
      await page.keyboard.press('Shift')
      await page.getByRole('radio', { name: role }).focus()
      const ring = await page.locator(shape).first().evaluate((el) => {
        const look = [el, ...el.querySelectorAll('*')].map((node) => getComputedStyle(node))
        return look.some((style) => (style.outlineStyle !== 'none' && style.outlineWidth !== '0px') || style.boxShadow !== 'none')
      })
      expect(ring, shape).toBe(true)
    }
  })
})

test('a consent ticked then unticked is refused', async ({ page }) => {
  await open(page)
  const box = page.getByRole('checkbox')
  await box.check()
  await box.uncheck()
  await expect.poll(async () => (await data(page)).terms).toBe(false)
  expect((await verdict(page)).errors).toHaveProperty('terms')
})

test('a phone pasted with its code brings its country, and one not offered is refused', async ({ page }) => {
  await open(page)
  const number = page.getByRole('textbox', { name: 'Phone' })
  const country = page.getByRole('combobox', { name: 'Phone, country' })

  await number.fill('+33 6 12 34 56 78')
  await number.blur()
  await expect(country).toHaveValue('FR')
  await expect.poll(async () => (await data(page)).phone).toBe('+33612345678')
  expect((await verdict(page)).errors).not.toHaveProperty('phone')

  await number.fill('+234 803 123 4567')
  await expect.poll(async () => (await data(page)).phone).toBe('+2348031234567')
  expect((await verdict(page)).errors).toHaveProperty('phone')
})

for (const theme of ['light', 'dark']) {
  test(`no accessibility violation, empty then refused, ${theme}`, async ({ page }) => {
    await open(page, theme)
    expect(await violations(page)).toEqual([])
    await verdict(page)
    await expect(page.locator('.fk-field__error').first()).toBeVisible()
    expect(await violations(page)).toEqual([])
  })
}

test('nothing overflows on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await open(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test.describe('the JavaScript parser', () => {
  const parserReady = (page: Page) =>
    page.evaluate(() => {
      const runtime = (globalThis as unknown as Record<symbol, { parse?: unknown } | undefined>)[Symbol.for('formkrafter.core.jsRuntime')]
      return !!runtime?.parse
    })

  test('is not downloaded for a form without JavaScript', async ({ page }) => {
    await open(page)
    await verdict(page)
    expect(await parserReady(page)).toBe(false)
  })

  test('is there before a form that has some shows', async ({ page }) => {
    await open(page)
    await page.locator('#renderer').evaluate((el) => {
      ;(el as HTMLElement & { spec: unknown }).spec = {
        type: 'panel', id: 'column', name: 'Form', configs: { key: 'form' },
        children: [
          {
            type: 'input', dataType: 'string', id: 'text', name: 'Code', configs: { key: 'code', label: 'Code' },
            validations: [{ validator: 'custom', customValidator: "return value === 'ok';", message: 'Not ok' }],
          },
        ],
      }
    })
    const code = page.getByRole('textbox', { name: 'Code' })
    await expect(code).toBeVisible()
    expect(await parserReady(page)).toBe(true)
    await code.fill('no')
    expect((await verdict(page)).errors).toEqual({ code: 'Not ok' })
    await code.fill('ok')
    expect((await verdict(page)).valid).toBe(true)
  })
})
