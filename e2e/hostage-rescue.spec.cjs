const { test, expect } = require('@playwright/test')
const BASE = process.env.BASE_URL || 'http://localhost:80/MODDABLE/moddable-engine'

// engine#217. Hostage Chess holds captured men in the capturer's prison. The
// hand panel shows each side's men held by the other, and arming one rescues
// it: the hostage of equal value is released and the man dropped at once.
test('a man held hostage is rescued from the hand panel', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${BASE}/play/?family=chess&variant=hostage-chess&opponent=human`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-sq]', { timeout: 15000 })
  const click = async (sq) => {
    await page.locator(`#game-play-root [data-sq="${sq}"]`).first().click()
    await page.waitForTimeout(300)
  }
  for (const [from, to] of [['e2', 'e4'], ['d7', 'd5'], ['e4', 'd5'], ['d8', 'd5']]) {
    await click(from)
    await click(to)
  }
  const labels = await page.locator('.hand-label').allTextContents()
  expect(labels).toEqual(['white men held by black:', 'black men held by white:'])

  await page.locator('.hand-row', { hasText: 'white men held by black' }).locator('.hand-piece').first().click()
  await click('e3')
  const after = await page.locator('.hand-label').allTextContents()
  // White's pawn is back on the board; Black's pawn waits in Black's airfield.
  expect(after).toEqual(['black airfield:'])
  expect(errors).toEqual([])
})
