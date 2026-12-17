const { test, expect } = require('@playwright/test')

const BASE = process.env.BASE_URL || 'http://localhost:80/MODDABLE/moddable-engine'

// The Generate page lists what the registries hold. The hex maps had no page
// of their own: they opened from /play/?game=<key>, and the only links to them
// were in one docs page, so a generator could be added and nobody would find
// it. This checks the page draws a card, with a map in it, for every
// generator the registry holds, and that each card and RPG tool opens where it
// always has.

test('every map generator has a card with a drawn preview', async ({ page }) => {
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  await page.goto(`${BASE}/generate/`, { waitUntil: 'networkidle' })

  const keys = await page.evaluate(async () => {
    const mod = await import('../packages/hex-generators/index.js')
    return Object.keys(mod.getAllGames())
  })
  expect(keys.length).toBeGreaterThan(0)

  const cards = page.locator('#maps-grid .generate-card')
  await expect(cards).toHaveCount(keys.length)
  for (const key of keys) {
    const card = page.locator(`#maps-grid a[href="../play/?game=${key}"]`)
    await expect(card).toHaveCount(1)
    await expect(card.locator('.generate-preview svg polygon').first()).toBeVisible()
  }
  expect(errors).toEqual([])
})

test('RPG tools are listed from the rules manifest and open on the play page', async ({ page }) => {
  await page.goto(`${BASE}/generate/`, { waitUntil: 'networkidle' })
  const sheets = page.locator('#characters-list a')
  await expect(sheets.first()).toBeVisible()
  expect(await sheets.count()).toBeGreaterThan(1)
  const href = await sheets.first().getAttribute('href')
  expect(href).toMatch(/^\.\.\/play\/\?game=[a-z0-9-]+&variant=character-sheet$/)
  expect(await page.locator('#tables-list a').count()).toBeGreaterThan(1)
})

test('the Generate nav link is on the homepage', async ({ page }) => {
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.header-nav a[href="generate/"]')).toHaveCount(1)
  await expect(page.locator('.feature-grid a[href="generate/"]')).toHaveCount(1)
})

// A long hex description once widened the canvas column: the info line is
// nowrap, and a grid column's minimum is its content's width, so hovering a
// Mongo or Endless Skies hex at a laptop width pushed the map off to the right.
test('hovering a hex with a long description does not move the map', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 })
  await page.goto(`${BASE}/play/?game=mongo`, { waitUntil: 'networkidle' })
  await page.waitForSelector('#board-svg .hex-cell')
  const measure = () => page.evaluate(() => ({
    svg: Math.round(document.querySelector('#board-svg svg').getBoundingClientRect().width),
    page: document.documentElement.scrollWidth,
  }))
  const before = await measure()
  const longest = await page.evaluate(() => {
    const info = document.getElementById('info-text')
    let best = 0
    for (const cell of document.querySelectorAll('#board-svg .hex-cell')) {
      cell.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      best = Math.max(best, info.textContent.length)
    }
    // Leave the longest showing.
    for (const cell of document.querySelectorAll('#board-svg .hex-cell')) {
      cell.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      if (info.textContent.length === best) break
    }
    return best
  })
  expect(longest).toBeGreaterThan(120)
  expect(await measure()).toEqual(before)
  expect(before.page).toBe(1024)
})

// The homepage's Open Source card is the Platform grid's last item and fills
// what the last row leaves: the rest of the row, or a row of its own when the
// row above is full. Checked with the real cards and with one to three taken
// away, at four, three and two columns.
test('the Open Source card fills the rest of the last row', async ({ page }) => {
  for (const width of [1340, 1100, 900]) {
    await page.setViewportSize({ width, height: 900 })
    for (const remove of [0, 1, 2, 3]) {
      await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
      const r = await page.evaluate((k) => {
        const grid = document.querySelector('.feature-grid')
        const cards = [...grid.querySelectorAll(':scope > .feature-card')]
        for (let i = 0; i < k; i++) cards.pop().remove()
        const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length
        const g = grid.getBoundingClientRect()
        const last = cards[cards.length - 1].getBoundingClientRect()
        const os = grid.querySelector('.source-callout').getBoundingClientRect()
        return { cols, left: cards.length % cols, sameRow: Math.abs(os.top - last.top) < 2,
          toEdge: Math.abs(os.right - g.right) < 2, fromLeft: Math.abs(os.left - g.left) < 2 }
      }, remove)
      expect(r.toEdge).toBe(true)
      if (r.left === 0) expect([r.sameRow, r.fromLeft]).toEqual([false, true])
      else expect(r.sameRow).toBe(true)
    }
  }
})
