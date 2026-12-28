import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

const HOST = process.env.E2E_HOST ?? 'localhost'
const PAGE = `http://${HOST}:4182/builder-drag.html`

type Harness = { __ready?: boolean; __specs: unknown[] }

async function open(page: Page, query: string) {
  await page.goto(`${PAGE}${query}`)
  await page.waitForFunction(() => (window as unknown as Harness).__ready)
  await expect(page.locator('fk-brick-mold-item').first()).toBeVisible()
}

const top = async (page: Page, selector: string) =>
  Math.round((await page.locator(selector).first().boundingBox())!.y)

test('a builder of a given height keeps to it, and only its bricks scroll', async ({ page }) => {
  await open(page, '?height=600px')
  const builder = (await page.locator('#builder').boundingBox())!
  expect(Math.round(builder.height)).toBe(600)

  const still = ['.fk-builder__toolbar', '.fk-builder__canvas', '.fk-builder__inspector', '.fk-palette__search']
  const before = await Promise.all(still.map((part) => top(page, part)))
  const last = page.locator('fk-brick-mold-item').last()
  await expect(last).not.toBeInViewport()

  await page.locator('.fk-builder__palette').hover()
  await page.mouse.wheel(0, 700)
  await expect.poll(() => page.locator('.fk-builder__palette').evaluate((pane) => pane.scrollTop)).toBeGreaterThan(400)
  const after = await Promise.all(still.map((part) => top(page, part)))
  // The search only closes the gap above it.
  expect(after.slice(0, 3)).toEqual(before.slice(0, 3))
  expect(Math.abs(after[3] - before[3])).toBeLessThanOrEqual(1)
  expect(await page.evaluate(() => scrollY)).toBe(0)
})

test('a brick from the end of the palette is dropped on the form', async ({ page }) => {
  await open(page, '?height=600px')
  const tabs = page.locator('fk-brick-mold-item').last()
  await tabs.scrollIntoViewIfNeeded()
  const from = (await tabs.boundingBox())!
  const to = (await page.locator('.fk-field__label:text-is("two")').boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + 40, to.y + 10, { steps: 12 })
  await page.mouse.up()
  await expect.poll(() => page.evaluate(() => (window as unknown as Harness).__specs.length)).toBe(1)
})

test('on a narrow screen the builder keeps its height, with a band of bricks', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 800 })
  await open(page, '?height=640px')
  expect(Math.round((await page.locator('#builder').boundingBox())!.height)).toBe(640)
  const palette = (await page.locator('.fk-builder__palette').boundingBox())!
  expect(palette.height).toBeLessThanOrEqual(257)
  await expect(page.locator('.fk-builder__toolbar')).toBeInViewport()
  const main = (await page.locator('.fk-builder__main').boundingBox())!
  expect(main.width).toBeGreaterThan(500)
  expect(main.y).toBeGreaterThan(palette.y + palette.height)
  await page.locator('.fk-builder__inspector').scrollIntoViewIfNeeded()
  await expect(page.locator('.fk-builder__inspector')).toBeInViewport()
})

test('without a height, the builder is as tall as what it holds', async ({ page }) => {
  await open(page, '')
  const builder = (await page.locator('#builder').boundingBox())!
  const palette = page.locator('.fk-builder__palette')
  expect(builder.height).toBeGreaterThan(1000)
  expect(await palette.evaluate((pane) => pane.scrollHeight - pane.clientHeight)).toBeLessThanOrEqual(1)
})
