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

// The RPG tools ran on the board studio's app, whose picker listed every family
// in the rules: choosing chess there drew a board nobody could play. And with
// `mausritter` registered as a hex map, its character sheet links opened the
// hexcrawl instead.
test('an RPG tool offers only RPGs, and mausritter opens its character sheet', async ({ page }) => {
  await page.goto(`${BASE}/play/?game=mausritter&variant=character-sheet`, { waitUntil: 'networkidle' })
  await expect(page.locator('#chargen-group')).toBeVisible()
  await expect(page.locator('#board-svg .hex-cell')).toHaveCount(0)
  const games = await page.locator('#game-select option').evaluateAll(os => os.map(o => o.value))
  expect(games).toContain('mausritter')
  expect(games).not.toContain('chess')
  const tools = await page.locator('#variant-select option').evaluateAll(os => os.map(o => o.value))
  expect(tools.sort()).toEqual(['character-sheet', 'reference'])
  await expect(page.locator('.header-nav .nav-link--active')).toHaveText('Generate')
})

test('the reference tool rolls each table in a category on its own dice', async ({ page }) => {
  await page.goto(`${BASE}/play/?game=mausritter&variant=reference`, { waitUntil: 'networkidle' })
  await page.locator('.rpg-cat-btn', { hasText: 'Hexcrawl Tables' }).click()
  await page.locator('.rpg-roll').click()
  const metas = await page.locator('.rpg-card .rpg-card-meta').allInnerTexts()
  expect(metas.length).toBeGreaterThan(3)
  expect(metas[0]).toMatch(/· d\d+\S*: \d+$/)
  expect(new Set(metas.map(m => m.split(' · ')[0])).size).toBe(metas.length)
  await page.locator('.rpg-cat-btn', { hasText: 'Backgrounds' }).click()
  await expect(page.locator('.rpg-roll')).toBeHidden()
})

test('picking a game on the Generate page shows its tool live beside the list', async ({ page }) => {
  await page.goto(`${BASE}/generate/`, { waitUntil: 'networkidle' })
  await page.locator('#tables-list a', { hasText: 'Ironsworn' }).click()
  const frame = page.locator('#tables-demo iframe')
  await expect(frame).toHaveAttribute('src', /game=ironsworn&variant=reference&embed=1$/)
  await expect(page.locator('#tables-demo .generate-demo-open')).toHaveAttribute('href', '../play/?game=ironsworn&variant=reference')
  await frame.scrollIntoViewIfNeeded()
  await expect(page.frameLocator('#tables-demo iframe').locator('.rpg-roll')).toBeVisible()
  await expect(page.frameLocator('#tables-demo iframe').locator('#game-select')).toBeHidden()
  await expect(page.locator('#characters-demo iframe')).toHaveAttribute('src', /variant=character-sheet&embed=1&mode=random$/)
})

// engine#253. The character sheet's rolls and the Create sidebar run on
// packages/rpg in the browser. A rolled Basic Fantasy sheet names its class
// (the inline class list once rolled to an empty field), and a Starforged
// name, one row of a named oracle table, fills its field from the sidebar.
test('a rolled character sheet fills its fields, and Create rolls a name', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${BASE}/play/?game=basic-fantasy&variant=character-sheet`, { waitUntil: 'networkidle' })
  await page.locator('.chargen-btn[data-mode="seeded"]').click()
  await expect(page.locator('#board-svg svg text').filter({ hasText: /^(Cleric|Fighter|Magic-User|Thief)$/ })).toHaveCount(1)
  await page.locator('.chargen-btn[data-mode="create"]').click()
  await expect(page.locator('select[data-field="class"] option')).toHaveCount(5)

  await page.goto(`${BASE}/play/?game=starforged&variant=character-sheet`, { waitUntil: 'networkidle' })
  await page.locator('.chargen-btn[data-mode="create"]').click()
  const name = page.locator('input[data-field="name"]')
  await name.locator('xpath=following-sibling::button[contains(@class,"chargen-roll")]').click()
  await expect(name).not.toHaveValue('')
  expect(errors).toEqual([])
})

// engine#254. The printable sheets are the gallery generate/sheets/ holds:
// a card per game with its blank page drawn, and each page saves as SVG and
// as PNG. The play page saves the sheet on show the same two ways.
test('the sheet gallery draws every game and saves sheets as SVG and PNG', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${BASE}/generate/`, { waitUntil: 'networkidle' })
  const index = await page.evaluate(() => fetch('sheets/index.json').then(r => r.json()))
  const cards = page.locator('#sheets-grid .generate-card')
  await expect(cards).toHaveCount(index.sheets.length)
  // Previews load lazily, so each is decoded here rather than waited on.
  const drawn = await page.locator('#sheets-grid .sheet-preview img').evaluateAll(imgs => Promise.all(imgs.map(i => {
    const probe = new Image()
    probe.src = i.src
    return probe.decode().then(() => probe.naturalWidth > 0, () => false)
  })))
  expect(drawn.filter(Boolean)).toHaveLength(index.sheets.length)

  const first = cards.first()
  const svgDownload = page.waitForEvent('download')
  await first.locator('a.sheet-download').first().click()
  expect((await svgDownload).suggestedFilename()).toBe(index.sheets[0].blank[0])
  const pngDownload = page.waitForEvent('download')
  await first.locator('button.sheet-download').first().click()
  expect((await pngDownload).suggestedFilename()).toBe(index.sheets[0].blank[0].replace(/\.svg$/, '.png'))

  await page.goto(`${BASE}/play/?game=mausritter&variant=character-sheet`, { waitUntil: 'networkidle' })
  const sheetSvg = page.waitForEvent('download')
  await page.locator('.chargen-save-svg').click()
  const saved = await sheetSvg
  expect(saved.suggestedFilename()).toMatch(/^mausritter-character(-p1)?\.svg$/)
  const sheetPng = page.waitForEvent('download')
  await page.locator('.chargen-save-png').click()
  expect((await sheetPng).suggestedFilename()).toMatch(/^mausritter-character(-p1)?\.png$/)
  expect(errors).toEqual([])
})
