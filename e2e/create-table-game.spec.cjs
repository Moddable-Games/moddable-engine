const { test, expect } = require('@playwright/test')
const BASE = process.env.BASE_URL || 'http://localhost:80/MODDABLE/moddable-engine'

// engine#195. A card, tile or dice game loads on the create page as a table:
// no board editor, the opening deal as the preview, seat counts from the
// game's own deal, and "Try in Play" plays the draft at the card table.
test('a card game is edited as a table and played from the draft', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${BASE}/create/?family=standard-52&variant=hearts`, { waitUntil: 'networkidle' })
  await expect(page.locator('body')).toHaveClass(/create-table-mode/)
  await expect(page.locator('#topo-type')).toBeHidden()
  await expect(page.locator('#board-svg svg.table-preview')).toHaveCount(1)
  await expect(page.locator('#board-svg')).toContainText('Player4')

  // Hearts deals to three to six (its `deal`); a fifth seat joins the deal.
  const count = page.locator('#players-panel select').first()
  await expect(count.locator('option')).toHaveText(['3', '4', '5', '6'])
  await count.selectOption('5')
  await expect(page.locator('#board-svg')).toContainText('Player5')

  await page.locator('#try-play-btn').click()
  await page.waitForURL(/\/play\/\?.*draft=/)
  await page.waitForSelector('#game-play-root svg [data-card-id]', { timeout: 15000 })
  await expect(page.locator('#game-play-root svg')).toContainText('Player5')
  // The draft is the variant being played, and the list says so.
  const variantSelect = page.locator('#game-play-root select').nth(1)
  await expect(variantSelect.locator('option:checked')).toHaveText('Working board (unsaved)')
  expect(errors).toEqual([])
})

// The shape's controls edit the plugin block's own keys, and the export says
// what they show.
test('a card game\'s shape controls write its file', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${BASE}/create/?family=standard-52&variant=hearts`, { waitUntil: 'networkidle' })
  await expect(page.locator('#rules-heading')).toHaveText('Trick taking rules')
  const target = page.locator('#rules-panel .rule-row', { hasText: 'Game to' }).locator('input')
  await expect(target).toHaveValue('100')
  await target.fill('50')
  await target.dispatchEvent('change')
  // Held by the control, so not listed again under Other settings.
  const extras = await page.locator('#extras-panel textarea').evaluateAll(els => els.map(e => e.value))
  expect(extras.some(v => v.startsWith('game:'))).toBe(true)
  expect(extras.filter(v => v.startsWith('target:'))).toEqual([])

  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#export-yaml-btn').click()])
  const text = require('fs').readFileSync(await download.path(), 'utf8')
  expect(text).toMatch(/\n {6}target: 50\n/)
  expect(text).toMatch(/\n {6}game: trick-taking\n/)
  expect(errors).toEqual([])
})

// A new game from scratch: pick a family played at a table, then a shape. It
// starts from the settings of a game the family plays in that shape, and is
// the author's own: no title, page or published claim comes with it.
test('a new table game starts from a family and a shape', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${BASE}/create/`, { waitUntil: 'networkidle' })
  await expect(page.locator('body')).not.toHaveClass(/create-table-mode/)
  await expect(page.locator('#shape-select')).toBeHidden()

  await page.locator('#family-select').selectOption('standard-dice')
  await expect(page.locator('body')).toHaveClass(/create-table-mode/)
  await expect(page.locator('#board-svg svg.table-preview')).toHaveCount(1)
  await page.locator('#shape-select').selectOption('scorecard')
  await expect(page.locator('#create-status')).toContainText('New scorecard game')
  await expect(page.locator('#meta-title')).toHaveValue('Custom Variant')

  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#export-yaml-btn').click()])
  const text = require('fs').readFileSync(await download.path(), 'utf8')
  expect(text).toMatch(/\npublished: false\n/)
  expect(text).toMatch(/\n {6}game: scorecard\n/)
  expect(text).not.toMatch(/approximations:/)

  // Back to a board family: the board editor returns.
  await page.locator('#family-select').selectOption('chess')
  await expect(page.locator('body')).not.toHaveClass(/create-table-mode/)
  await expect(page.locator('#topo-type')).toBeVisible()
  expect(errors).toEqual([])
})
