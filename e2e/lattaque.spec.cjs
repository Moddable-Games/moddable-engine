const { test, expect } = require('@playwright/test')
const BASE = process.env.BASE_URL || 'http://localhost:80/MODDABLE/moddable-engine'

// engine#222: the board drawn is the viewing seat's own, so the other side's
// ranks never reach the page.
test("L'Attaque shows Red's pieces covered and deploys on Ready", async ({ page }) => {
  await page.goto(`${BASE}/play/?family=lattaque&variant=standard`, { waitUntil: 'networkidle' })
  const pieces = () => page.locator('#game-play-root svg image').evaluateAll(els =>
    els.map(e => (e.getAttribute('href') || '').split('/').pop()))
  await expect.poll(async () => (await pieces()).length, { timeout: 15000 }).toBe(72)
  const drawn = await pieces()
  expect(drawn.filter(p => p === 'bHidden.svg')).toHaveLength(36)
  expect(drawn.filter(p => p.startsWith('b') && p !== 'bHidden.svg')).toEqual([])
  expect(drawn).toContain('wFlag.svg')

  await page.getByRole('button', { name: 'Ready' }).click()
  // The AI deploys and Blue's first move of play follows.
  await expect(page.locator('#game-play-root')).toContainText('Blue to move', { timeout: 20000 })
  await expect(page.getByRole('button', { name: 'Ready' })).toHaveCount(0, { timeout: 20000 })
  expect((await pieces()).filter(p => p.startsWith('b') && p !== 'bHidden.svg')).toEqual([])
})
