import { test, expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

const HOST = process.env.E2E_HOST ?? 'localhost'
const PAGE = `http://${HOST}:4182/builder-drag.html`

type Spec = { id: string; type: string; configs?: { key?: string }; children?: Spec[] }
type Harness = { __ready?: boolean; __specs: Spec[] }

/** `form[one,two,group[inGroup]]`: a field by its key, a new one (whose key is drawn) by its kind. */
const outline = (node: Spec): string => {
  const key = node.configs?.key ?? ''
  const name = key.startsWith(`${node.id}_`) ? `+${node.id}` : key
  return node.children ? `${name}[${node.children.map(outline).join(',')}]` : name
}

const FORM =
  'form[one,two,three,pages[page[inPage]],section[inSection],group[inGroup],list[inList]]'

async function open(page: Page, query = '') {
  await page.goto(`${PAGE}${query}`)
  await page.waitForFunction(() => (window as unknown as Harness).__ready)
  await expect(page.locator('fk-drop-area').first()).toBeVisible()
}

const emitted = (page: Page) => page.evaluate(() => (window as unknown as Harness).__specs)
/** What the builder last told its host, once it told `count` changes. */
async function told(page: Page, count = 1) {
  await expect.poll(async () => (await emitted(page)).length).toBe(count)
  return outline((await emitted(page)).at(-1)!)
}

const mold = (page: Page, name: string) =>
  page.locator('fk-brick-mold-item').filter({ hasText: new RegExp(`^${name}$`) })
const brick = (page: Page, key: string) =>
  page
    .locator('fk-brick-actions')
    .filter({ has: page.locator(`.fk-field__label:text-is("${key}")`) })
    .last()
const PATHS = { page: '0.3.0', section: '0.4', group: '0.5', list: '0.6' }
/** The « drop here » zone that ends a container. */
const endOf = (page: Page, container: keyof typeof PATHS) =>
  page.locator(`fk-drop-area[data-path="${PATHS[container]}"]`)

async function centre(locator: Locator) {
  const box = (await locator.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function middle(locator: Locator) {
  await locator.scrollIntoViewIfNeeded()
  return centre(locator)
}

/** Presses on one, moves to the other as a hand does, and holds. */
async function carry(page: Page, from: Locator, to: Locator) {
  await middle(to)
  const start = await middle(from)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 6, start.y + 6, { steps: 3 })

  // As a hand does: a target out of sight is brought in by holding near the edge, and one
  // that still scrolls is followed until it rests under the pointer.
  const bottom = page.viewportSize()!.height - 60
  let last = { x: 0, y: 0 }
  for (let tries = 0; tries < 60; tries++) {
    const at = await centre(to)
    if (at.x === last.x && at.y === last.y && at.y <= bottom) return
    last = at
    await page.mouse.move(at.x, at.y > bottom ? bottom + 50 : at.y, { steps: 5 })
    await page.waitForTimeout(40)
  }
  throw new Error('the target never came to rest under the pointer')
}

async function drag(page: Page, from: Locator, to: Locator) {
  await carry(page, from, to)
  await page.mouse.up()
}

test.use({ viewport: { width: 1400, height: 1000 } })

// However the host mounts it: the first is an ordinary page, the others are where every drag
// was lost, since a shadow root hides from the document which brick an event is about.
for (const host of ['page', 'shadow', 'moved', 'scaled']) {
  test.describe(`builder in host "${host}"`, () => {
    test.beforeEach(({ page }) => open(page, `?host=${host}`))

    test('a palette brick drops before the brick under the pointer', async ({ page }) => {
      await drag(page, mold(page, 'Email'), brick(page, 'two'))
      expect(await told(page)).toBe(FORM.replace('two', '+email,two'))
    })

    test('a brick moves by its handle', async ({ page }) => {
      await brick(page, 'three').hover()
      await drag(page, brick(page, 'three').locator('.fk-actions__handle'), brick(page, 'one'))
      expect(await told(page)).toBe(FORM.replace('one,two,three', 'three,one,two'))
    })

    for (const [container, key] of [
      ['page', 'inPage'],
      ['section', 'inSection'],
      ['group', 'inGroup'],
      ['list', 'inList'],
    ] as const) {
      test(`a palette brick drops at the end of a ${container}`, async ({ page }) => {
        await drag(page, mold(page, 'Email'), endOf(page, container))
        expect(await told(page)).toBe(FORM.replace(key, `${key},+email`))
      })
    }

    test('a brick moves into another container', async ({ page }) => {
      await brick(page, 'inPage').hover()
      await drag(page, brick(page, 'inPage').locator('.fk-actions__handle'), endOf(page, 'section'))
      expect(await told(page)).toBe(
        FORM.replace('page[inPage]', 'page[]').replace('inSection', 'inSection,inPage')
      )
    })
  })
}

test.describe('dragging', () => {
  test('drops the first brick in an empty form', async ({ page }) => {
    await open(page, '?host=shadow&empty')
    await drag(page, mold(page, 'Email'), page.locator('.fk-drop__empty'))
    expect(await told(page)).toBe('+column[+email]')
  })

  test('shows what is dragged and where it lands, then nothing', async ({ page }) => {
    await open(page, '?host=shadow')
    await carry(page, mold(page, 'Email'), brick(page, 'two'))
    await expect(page.locator('.fk-drag-ghost')).toHaveText('Email')
    await expect(page.locator('.fk-actions--drop-before')).toHaveCount(1)
    await page.mouse.up()
    await expect(page.locator('.fk-drag-ghost')).toHaveCount(0)
    await expect(page.locator('.fk-actions--drop-before')).toHaveCount(0)
  })

  test('Escape gives up, and the release that follows does nothing', async ({ page }) => {
    await open(page, '?host=shadow')
    await carry(page, mold(page, 'Email'), brick(page, 'two'))
    await page.keyboard.press('Escape')
    await expect(page.locator('.fk-drag-ghost')).toHaveCount(0)
    await page.mouse.up()
    await page.waitForTimeout(100)
    expect(await emitted(page)).toHaveLength(0)
  })

  test('released outside the form, or back on the palette, changes nothing', async ({ page }) => {
    await open(page, '?host=shadow')
    await carry(page, mold(page, 'Email'), mold(page, 'Number'))
    await page.mouse.up()
    await carry(page, mold(page, 'Email'), mold(page, 'Email'))
    await page.mouse.up()
    await page.waitForTimeout(100)
    expect(await emitted(page)).toHaveLength(0)
  })

  test('a drop is undone, then redone', async ({ page }) => {
    await open(page, '?host=shadow')
    await drag(page, mold(page, 'Email'), brick(page, 'two'))
    await told(page)
    await page.getByRole('button', { name: 'Undo' }).click()
    expect(await told(page, 2)).toBe(FORM)
    await page.getByRole('button', { name: 'Redo' }).click()
    expect(await told(page, 3)).toBe(FORM.replace('two', '+email,two'))
  })

  test('several in a row, onto bricks that were themselves just dropped', async ({ page }) => {
    await open(page, '?host=shadow')
    await drag(page, mold(page, 'Email'), endOf(page, 'group'))
    await told(page)
    await drag(page, mold(page, 'Number'), brick(page, 'Email'))
    expect(await told(page, 2)).toBe(FORM.replace('inGroup', 'inGroup,+number,+email'))
    await brick(page, 'Email').hover()
    await drag(page, brick(page, 'Email').locator('.fk-actions__handle'), brick(page, 'one'))
    expect(await told(page, 3)).toBe(
      FORM.replace('one', '+email,one').replace('inGroup', 'inGroup,+number')
    )
  })

  test('drags a brick whose text is selected, and selects none', async ({ page }) => {
    await open(page, '?host=shadow')
    const selected = () => page.evaluate(() => getSelection()?.toString() ?? '')
    const from = await middle(page.locator('.fk-field__label', { hasText: /^one$/ }))
    const to = await middle(page.locator('.fk-field__label', { hasText: /^inPage$/ }))
    await page.mouse.move(from.x - 10, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x + 10, to.y, { steps: 10 })
    await page.mouse.up()

    await brick(page, 'three').hover({ position: { x: 4, y: 4 } })
    await drag(page, brick(page, 'three').locator('.fk-actions__handle'), brick(page, 'one'))
    expect(await told(page)).toBe(FORM.replace('one,two,three', 'three,one,two'))

    await drag(page, mold(page, 'Email'), endOf(page, 'group'))
    expect(await told(page, 2)).toBe(
      FORM.replace('one,two,three', 'three,one,two').replace('inGroup', 'inGroup,+email')
    )
    expect(await selected()).toBe('')
  })

  test('scrolls the pane whose edge the pointer nears', async ({ page }) => {
    await open(page, '?host=scaled')
    const canvas = page.locator('.fk-builder__canvas')
    const start = await middle(mold(page, 'Email'))
    const box = (await canvas.boundingBox())!
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 8, { steps: 10 })
    await expect.poll(() => canvas.evaluate((el) => el.scrollTop)).toBeGreaterThan(50)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(await emitted(page)).toHaveLength(0)
  })
})

test.describe('without dragging', () => {
  test.beforeEach(({ page }) => open(page, '?host=shadow'))

  test('a click adds a brick last, then the next one after it', async ({ page }) => {
    await mold(page, 'Email').click()
    expect(await told(page)).toBe(FORM.replace(/\]$/, ',+email]'))
    await mold(page, 'Number').click()
    expect(await told(page, 2)).toBe(FORM.replace(/\]$/, ',+email,+number]'))
  })

  test('a click adds after the selected brick, or in the selected container', async ({ page }) => {
    await brick(page, 'inGroup').click({ position: { x: 4, y: 4 } })
    await mold(page, 'Email').click()
    expect(await told(page)).toBe(FORM.replace('inGroup', 'inGroup,+email'))

    await page.locator('fk-brick-actions[data-path="0.4"]').click({ position: { x: 3, y: 3 } })
    await mold(page, 'Number').click()
    expect(await told(page, 2)).toBe(
      FORM.replace('inGroup', 'inGroup,+email').replace('inSection', 'inSection,+number')
    )
  })

  test('the keyboard adds a brick and moves it, the handle keeping the focus', async ({ page }) => {
    await mold(page, 'Email').focus()
    await page.keyboard.press('Enter')
    await told(page)

    await brick(page, 'two').locator('.fk-actions__handle').focus()
    await page.keyboard.press('ArrowUp')
    expect(await told(page, 2)).toBe(FORM.replace('one,two', 'two,one').replace(/\]$/, ',+email]'))
    await expect(brick(page, 'two').locator('.fk-actions__handle')).toBeFocused()
    // Already first: nothing to tell.
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    expect(await told(page, 4)).toBe(
      FORM.replace('one,two,three', 'one,three,two').replace(/\]$/, ',+email]')
    )
    await expect(brick(page, 'two').locator('.fk-actions__handle')).toBeFocused()
  })
})

test.describe('with a finger', () => {
  test.use({ hasTouch: true })
  test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium plays real touches')

  async function finger(page: Page) {
    const cdp = await page.context().newCDPSession(page)
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] })
    return {
      down: (at: { x: number; y: number }) => send('touchStart', at),
      up: () => send('touchEnd'),
      async slide(from: { x: number; y: number }, to: { x: number; y: number }) {
        for (let i = 1; i <= 10; i++) {
          await send('touchMove', {
            x: from.x + ((to.x - from.x) * i) / 10,
            y: from.y + ((to.y - from.y) * i) / 10,
          })
        }
      },
    }
  }

  test('a long press on the palette, then a slide, drops a brick', async ({ page }) => {
    await open(page, '?host=shadow')
    const touch = await finger(page)
    const to = await middle(brick(page, 'two'))
    const from = await middle(mold(page, 'Email'))
    await touch.down(from)
    await expect(page.locator('.fk-drag-ghost')).toHaveCount(1)
    await touch.slide(from, to)
    await touch.up()
    expect(await told(page)).toBe(FORM.replace('two', '+email,two'))
  })

  test('the handle drags at once', async ({ page }) => {
    await open(page, '?host=shadow')
    const touch = await finger(page)
    await brick(page, 'three').tap({ position: { x: 4, y: 4 } })
    const from = await middle(brick(page, 'three').locator('.fk-actions__handle'))
    const to = await middle(brick(page, 'one'))
    await touch.down(from)
    await touch.slide(from, to)
    await touch.up()
    expect(await told(page)).toBe(FORM.replace('one,two,three', 'three,one,two'))
  })

  test('a slide on the palette scrolls and drags nothing', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 })
    await open(page, '?host=shadow')
    const touch = await finger(page)
    const from = await middle(mold(page, 'Email'))
    await touch.down(from)
    await touch.slide(from, { x: from.x, y: from.y - 250 })
    await expect(page.locator('.fk-drag-ghost')).toHaveCount(0)
    await touch.up()
    // On a narrow screen the palette is a band that scrolls by itself.
    const palette = page.locator('.fk-builder__palette')
    await expect.poll(() => palette.evaluate((pane) => pane.scrollTop + window.scrollY)).toBeGreaterThan(100)
    expect(await emitted(page)).toHaveLength(0)
  })

  test('a tap adds the brick, once', async ({ page }) => {
    await open(page, '?host=shadow')
    await mold(page, 'Email').tap()
    expect(await told(page)).toBe(FORM.replace(/\]$/, ',+email]'))
  })
})
