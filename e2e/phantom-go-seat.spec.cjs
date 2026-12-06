const { test, expect } = require('@playwright/test')
const BASE = process.env.BASE_URL || 'http://localhost:80/MODDABLE/moddable-engine'

// engine#224: in Phantom Go the opponent's stones are hidden, and so is where
// he played. The move list shows his move as "?" and nothing marks his point.
test('Phantom Go: the AI\'s point is neither named nor highlighted', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(`${BASE}/play/?family=go&variant=phantom-go&opponent=ai`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-sq="e5"]', { timeout: 15000 })
  await page.locator('[data-sq="e5"]').click()
  const round = page.locator('.move-pair').first()
  await expect(round).toHaveText(/^1\. e5 \S+/, { timeout: 20000 })
  const text = (await round.innerText()).trim()
  expect(text === '1. e5 ?' || /^1\. e5 captures( [a-j]\d+)+$/.test(text)).toBe(true)
  await expect(page.locator('g.highlights rect')).toHaveCount(0)
  expect(errors).toEqual([])
})
