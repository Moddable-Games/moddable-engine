const { test, expect } = require('@playwright/test')
const BASE = process.env.BASE_URL || 'http://localhost:80/MODDABLE/moddable-engine'

// engine#220. Tamerlane's board names its own files: Murray's a-k between the
// citadels x9 and y2. A click on e3 must pick up the Firzan's Pawn standing
// there, and the move log must write the move in the same names.
test('Tamerlane answers to Murray\'s square names', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${BASE}/play/?family=chess&variant=tamerlane&opponent=human`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-sq]', { timeout: 15000 })
  await expect(page.locator('#game-play-root [data-sq="x9"]')).toHaveCount(1)
  await expect(page.locator('#game-play-root [data-sq="y2"]')).toHaveCount(1)
  await page.locator('#game-play-root [data-sq="e3"]').first().click()
  await page.waitForTimeout(250)
  await page.locator('#game-play-root [data-sq="e4"]').first().click()
  await page.waitForTimeout(300)
  await expect(page.locator('#game-play-root')).toContainText('1. Pe4')
  expect(errors).toEqual([])
})
