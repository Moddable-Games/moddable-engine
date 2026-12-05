const { test, expect } = require('@playwright/test')
const BASE = process.env.BASE_URL || 'http://localhost:80/MODDABLE/moddable-engine'

// engine#186: the 1906 rules on the play page. The deal is bought from, the
// turn passes to the other seat for an auction, and play reaches the throw.
test('The Landlord\'s Game 1906: buy from the deal, then throw', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(`${BASE}/play/?family=landlords-game&variant=1906-commercial`, { waitUntil: 'networkidle' })
  const doneBuying = page.getByRole('button', { name: 'Done buying', exact: true })
  await expect(doneBuying).toBeVisible({ timeout: 15000 })
  await expect(page.locator('#game-play-root')).toContainText('$600')
  await doneBuying.click()
  // The other seat buys its cards, and whoever threw highest starts.
  const throwButton = page.getByRole('button', { name: 'Throw', exact: true })
  await expect(throwButton.or(page.getByRole('button', { name: 'No bid', exact: true }))).toBeVisible({ timeout: 20000 })
  await expect(page.locator('#game-play-root')).toContainText('wages 0/5')
  expect(errors).toEqual([])
})

for (const variant of ['monarch-of-the-world', 'single-tax']) {
  test(`The Landlord's Game ${variant} loads and plays`, async ({ page }) => {
    const errors = []
    page.on('pageerror', e => errors.push(String(e)))
    await page.goto(`${BASE}/play/?family=landlords-game&variant=${variant}`, { waitUntil: 'networkidle' })
    await expect(page.locator('#game-play-root')).toContainText('wages 0/5', { timeout: 15000 })
    expect(errors).toEqual([])
  })
}
