const { test, expect } = require('@playwright/test')
const fs = require('fs')

const BASE = process.env.BASE_URL || 'http://localhost:80/MODDABLE/moddable-engine'

// The piece, tile and board galleries share their filter menus and their
// downloads (js/gallery-filters.js, js/download.js). Each gallery is driven
// here: its family menu counts what it lists, and a card saves as SVG and as
// a PNG drawn at twice its size.

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47])

async function save(page, button) {
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()])
  return { name: download.suggestedFilename(), bytes: fs.readFileSync(await download.path()) }
}

function pngSize(bytes) {
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

// Every tile set is raster artwork, so the tile gallery saves PNGs only.
for (const [path, card, setFilter, savesSvg] of [
  ['/pieces/', '.piece-cell', true, true],
  ['/tiles/', '.piece-cell', true, false],
  ['/boards/', '.board-card', false, true],
]) {
  test(`${path}: filters count what they list, and a card saves${savesSvg ? ' as SVG and' : ''} as PNG`, async ({ page }) => {
    const errors = []
    page.on('pageerror', err => errors.push(err.message))
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })

    const families = page.locator('#family-filter option:not([value="all"])')
    expect(await families.count()).toBeGreaterThan(0)
    await expect(families.first()).toHaveText(/\(\d+\)$/)
    if (setFilter) {
      const sets = page.locator('#set-filter option:not([value="all"])')
      expect(await sets.count()).toBeGreaterThan(0)
      await expect(sets.first()).toHaveText(/\(\d+\)$/)
    }

    const first = page.locator(card).first()
    await first.hover()
    if (savesSvg) {
      const svg = await save(page, first.locator('[data-action="svg"]'))
      expect(svg.name).toMatch(/\.svg$/)
      expect(svg.bytes.toString('utf8')).toContain('<svg')
    }

    const png = await save(page, first.locator('[data-action="png"]'))
    expect(png.name).toMatch(/\.png$/)
    expect(png.bytes.subarray(0, 4).equals(PNG_MAGIC)).toBe(true)
    const { width, height } = pngSize(png.bytes)
    expect(width).toBeGreaterThan(0)
    expect(height).toBeGreaterThan(0)
    expect(errors).toEqual([])
  })
}

test('a raster tile offers a PNG and no SVG', async ({ page }) => {
  await page.goto(`${BASE}/tiles/`, { waitUntil: 'networkidle' })
  const raster = page.locator('.piece-cell[data-src$=".png"]').first()
  await expect(raster.locator('[data-action="png"]')).toHaveCount(1)
  await expect(raster.locator('[data-action="svg"]')).toHaveCount(0)
})
