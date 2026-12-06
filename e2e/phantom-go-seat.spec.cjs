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

// engine#177: White is offered every point empty on his own board. Clicking
// the one Black's hidden stone fills is a try the referee turns down; before,
// the click did nothing, and that silence told him the point was taken.
test('Phantom Go: a try on a hidden stone is answered "Illegal move" and the turn stays', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(`${BASE}/play/?family=go&variant=phantom-go&opponent=human`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-sq="e5"]', { timeout: 15000 })
  await page.locator('[data-sq="e5"]').click()
  await expect(page.locator('.game-play-status')).toContainText(/white to move/i)
  await page.locator('[data-sq="e5"]').click()
  await expect(page.locator('.game-play-status')).toContainText(/Illegal move/)
  await expect(page.locator('.game-play-status')).toContainText(/white to move/i)
  await expect(page.locator('.move-pair')).toHaveCount(1)
  await page.locator('[data-sq="d4"]').click()
  await expect(page.locator('.game-play-status')).toContainText(/black to move/i)
  expect(errors).toEqual([])
})

// engine#177: an embedding page is another site. It is told the game as the
// viewing seat sees it, never the master board or the opponent's point.
test('Phantom Go embedded: the host page is not sent the AI\'s point or stones', async ({ page }) => {
  await page.setContent(`<iframe id="game" width="600" height="600" src="${BASE}/play/?embed=1&family=go&variant=phantom-go&opponent=ai"></iframe>
    <script>window.msgs = []; addEventListener('message', e => window.msgs.push(e.data))</script>`)
  const frame = page.frameLocator('#game')
  await frame.locator('[data-sq="e5"]').waitFor({ timeout: 15000 })
  await frame.locator('[data-sq="e5"]').click()
  // The bridge posts each message under every namespace it answers to.
  const movesPosted = () => page.evaluate(() => window.msgs.filter(m => m.type === 'go:move'))
  await expect.poll(async () => (await movesPosted()).length, { timeout: 20000 }).toBeGreaterThanOrEqual(2)
  const moves = await movesPosted()
  const [mine, theirs] = moves
  expect(mine.move.coord).toBeDefined()
  expect(theirs.move.coord).toBeUndefined()
  expect(theirs.move.told).toMatch(/^\?$|^captures/)
  const board = theirs.state.slice.board
  expect(board.filter(cell => cell === 'white')).toEqual([])
  expect(board.filter(cell => cell === 'black').length).toBe(1)
  expect(theirs.state.slice.previousStates).toBeUndefined()
})
