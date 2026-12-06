const { test, expect } = require('@playwright/test')
const BASE = process.env.BASE_URL || 'http://localhost:80/MODDABLE/moddable-engine'

// engine#177: in Kriegspiel a player tries moves on his own board and the
// referee rules on them. The page offers the moves White's own board allows,
// turns down the ones the master board refuses, and tells White nothing of
// Black's moves.
test('Kriegspiel: a blocked push is answered "Illegal move", and the opponent\'s moves are "?"', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(`${BASE}/play/?family=chess&variant=kriegspiel&opponent=human`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-sq="e2"]', { timeout: 15000 })
  const status = page.locator('.game-play-status')
  const move = async (from, to) => { await page.locator(`[data-sq="${from}"]`).click(); await page.locator(`[data-sq="${to}"]`).click() }

  await move('e2', 'e4')
  await expect(status).toContainText(/black to move/i)
  await move('e7', 'e5')
  await expect(status).toContainText(/white to move/i)
  await move('e4', 'e5')
  await expect(status).toContainText(/Illegal move/)
  await expect(status).toContainText(/white to move/i)
  await move('d2', 'd4')
  await expect(status).toContainText(/black to move/i)
  await expect(page.locator('.move-pair')).toHaveText([/^1\. e4 \?$/, /^2\. d4$/])
  expect(errors).toEqual([])
})
