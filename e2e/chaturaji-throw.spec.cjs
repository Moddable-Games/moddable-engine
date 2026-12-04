const { test, expect } = require('@playwright/test')
const BASE = process.env.BASE_URL || 'http://localhost:80/MODDABLE/moddable-engine'

// engine#217. Chaturaji throws a die before each move, and the die names the
// piece that moves. The turn starts with a Throw button, and the seat panel
// says what was thrown and what it lets the player move.
test('Chaturaji is played by throwing the die first', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${BASE}/play/?family=chess&variant=four-handed-chess&opponent=human`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-sq]', { timeout: 15000 })
  const throwButton = page.locator('#game-play-root button', { hasText: /^Throw$/ })
  await expect(throwButton).toHaveCount(1)
  await throwButton.click()
  await page.waitForTimeout(300)
  // Red's throw is shown whether it gave a move or passed the turn.
  const red = page.locator('.seat-line', { hasText: /^Red/ })
  await expect(red.locator('.seat-detail')).toHaveText(/threw [2-5]: (pawn or king|elephant|horse|boat)/)
  expect(errors).toEqual([])
})
