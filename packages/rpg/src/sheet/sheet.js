import { elementToSvg } from '../../../render/index.js'
import { createRng } from '../../../core/index.js'
import { PAGE_W, PAGE_H, MARGIN, CONTENT_H, FONT, el, sheetTheme, sheetPalette } from './draw.js'
import { sheetSection } from './sections.js'
import { resolveValues, loadChargenTables, rollChargenTables, chargenTableOptions } from '../chargen.js'

// A character sheet as A4 pages. Each section of the chargen block is drawn
// by the section registered for its type; sections flow down the page and
// start a new one when the next would not fit.
//
// mode: 'blank'        empty fields
//       'seeded'       rolled: tables, dice and picks from the seed
//       'interactive'  what a player typed (userValues)

// Pages of drawn sections: [[{ elements, y, height }]]
export function buildSheetPages(chargen, { tables = {}, rng, mode = 'blank', userValues = null, rawData = null } = {}) {
  const theme = sheetTheme(chargen)
  const ctx = { theme, palette: sheetPalette(theme) }
  const pages = []
  let page = []
  let y = 0
  for (const section of chargen.sections || []) {
    if (section.condition && mode === 'seeded') continue
    const values = resolveValues(section, chargen, tables, rng, mode, userValues, rawData)
    const draw = sheetSection(section.type)
    if (!draw) continue
    const drawn = draw(section, values, 0, ctx)
    if (y + drawn.height > CONTENT_H && page.length > 0) {
      pages.push(page)
      page = []
      y = 0
    }
    page.push({ elements: drawn.elements, y, height: drawn.height })
    y += drawn.height + 2
  }
  if (page.length > 0) pages.push(page)
  return { pages, ctx }
}

function pageBorder({ theme, palette }) {
  const style = theme.borderStyle || 'simple'
  if (style === 'ornate') {
    return [el('rect', { x: 4, y: 4, width: PAGE_W - 8, height: PAGE_H - 8, fill: 'none', stroke: `${theme.accent || '#8d2e2e'}33`, 'stroke-width': 0.5, rx: 2 })]
  }
  if (style === 'sci-fi') {
    const accent = theme.accent || '#5dade2'
    return [
      el('rect', { x: 4, y: 4, width: PAGE_W - 8, height: PAGE_H - 8, fill: 'none', stroke: `${accent}44`, 'stroke-width': 0.4, rx: 1 }),
      el('line', { x1: 4, y1: 8, x2: PAGE_W - 4, y2: 8, stroke: `${accent}33`, 'stroke-width': 0.2 }),
      el('line', { x1: 4, y1: PAGE_H - 8, x2: PAGE_W - 4, y2: PAGE_H - 8, stroke: `${accent}33`, 'stroke-width': 0.2 }),
    ]
  }
  return [el('rect', { x: 6, y: 6, width: PAGE_W - 12, height: PAGE_H - 12, fill: 'none', stroke: palette.line, 'stroke-width': 0.3 })]
}

// One page as an element tree: background, border, sections, page number
export function sheetPageElements(page, pageNum, ctx) {
  return [
    el('rect', { width: PAGE_W, height: PAGE_H, fill: ctx.theme.background || '#faf6f0' }),
    ...pageBorder(ctx),
    ...page.map(section => ({ tag: 'g', attrs: { transform: `translate(${MARGIN}, ${MARGIN + section.y})` }, children: section.elements })),
    el('text', { x: PAGE_W - MARGIN, y: PAGE_H - 4, 'font-family': FONT, 'font-size': 2, fill: ctx.palette.muted, 'text-anchor': 'end' }, `Page ${pageNum}`),
  ]
}

export function sheetPageSvg(page, pageNum, ctx) {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAGE_W} ${PAGE_H}" width="${PAGE_W}mm" height="${PAGE_H}mm">`,
    ...sheetPageElements(page, pageNum, ctx).map(elementToSvg),
    '</svg>',
  ].join('\n')
}

// The sheet's pages as SVG documents
export function renderSheet(chargen, opts = {}) {
  const { pages, ctx } = buildSheetPages(chargen, opts)
  return pages.map((page, i) => sheetPageSvg(page, i + 1, ctx))
}

// A game's sheet from its manifest's chargen block: loads and rolls its
// tables when the sheet is rolled ('seeded'), then draws it. Tables are read
// through the rules data store for `rulesBase` and `fetcher`.
export async function characterSheet(gameKey, manifest, { mode = 'blank', seed = 42, userValues = null, rulesBase, fetcher } = {}) {
  const chargen = manifest?.chargen
  if (!chargen) return null
  const rng = createRng(seed)
  const loaded = mode === 'seeded' ? await loadChargenTables(gameKey, chargen.tables || {}, { manifest, rulesBase, fetcher }) : null
  const tables = loaded ? rollChargenTables(chargen.tables || {}, loaded, rng) : {}
  const rawData = loaded ? chargenTableOptions(chargen.tables || {}, loaded) : null
  return renderSheet(chargen, { tables, rng, mode, userValues, rawData })
}
