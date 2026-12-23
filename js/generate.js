// The Generate page: every generator the engine has, and where each opens.
// Nothing here is a list of its own. The hex maps are the generator
// registry's (packages/hex-generators), each drawn small from a fixed seed;
// the RPG tools are the rules manifest's character-sheet and reference
// entries, and the printable sheets are the gallery scripts/snapshot-sheets.mjs
// draws into generate/sheets/. A generator registered or an RPG published shows
// up here with no change to this page. Each one opens where it always has, on the play page,
// so embeds and the rules site's links keep working.
import { getAllGames, HexSvg } from '../packages/hex-generators/index.js'
import { RULES_BASE, loadVariantManifest } from './play-shared.js'
import { downloadPng } from './download.js'

const PREVIEW_SEED = 'generate'

const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// A small drawing of a generator's map, in flat colour.
function preview(config) {
  const result = config.generate(config.defaultSize || 5, config.defaultPlayers || 2, PREVIEW_SEED, config.defaultLayout || null)
  const hexes = result.hexes || result
  const colors = config.getColors ? config.getColors('classic') : {}
  return HexSvg.toSVG(hexes, { orientation: config.orientation || 'pointy', colors, imageMode: 'none' })
}

function mapCard(key, config) {
  const card = document.createElement('a')
  card.className = 'generate-card'
  card.href = `../play/?game=${encodeURIComponent(key)}`
  card.innerHTML = `
    <div class="generate-preview"></div>
    <div class="generate-card-text">
      <h3 class="generate-card-title">${escapeHtml(config.label || key)}</h3>
      ${config.description ? `<p class="generate-card-desc">${escapeHtml(config.description)}</p>` : ''}
    </div>`
  const draw = () => { card.querySelector('.generate-preview').innerHTML = preview(config) }
  draw()
  // A generator whose tables are fetched draws blank until they arrive.
  if (config.load && !config.isLoaded()) config.load({ rulesBase: RULES_BASE }).then(draw, draw)
  return card
}

function renderMaps() {
  const games = getAllGames()
  const keys = Object.keys(games).sort((a, b) => (games[a].label || a).localeCompare(games[b].label || b))
  const grid = document.getElementById('maps-grid')
  for (const key of keys) grid.appendChild(mapCard(key, games[key]))
  document.getElementById('maps-lede').textContent =
    `${keys.length} map generators. Each opens on the play page with its size, layout, style and seed; the address carries every choice, so a link opens the same map.`
}

// One RPG tool's section: the games as pills on one side, and on the other the
// chosen game's tool, embedded and live, with a link to its full page. The
// pills are links to that full page too, so a new tab opens it directly.
function toolSection(entries, variant, id, lede) {
  const list = document.getElementById(`${id}-list`)
  const demo = document.getElementById(`${id}-demo`)
  const tools = entries
    .filter(e => e.variant === variant)
    .sort((a, b) => (a.familyTitle || a.family).localeCompare(b.familyTitle || b.family))
  document.getElementById(`${id}-lede`).textContent = tools.length ? lede(tools.length) : 'None published yet.'
  if (!tools.length) return

  const fullUrl = (e) => `../play/?game=${encodeURIComponent(e.family)}&variant=${variant}`
  list.innerHTML = tools.map(e =>
    `<a class="generate-tool" href="${fullUrl(e)}" data-family="${escapeHtml(e.family)}">${escapeHtml(e.familyTitle || e.family)}</a>`
  ).join('')
  demo.innerHTML = `
    <div class="generate-demo-bar">
      <span class="generate-demo-title"></span>
      <a class="generate-demo-open" href="#">Open full page</a>
    </div>
    <iframe class="generate-demo-frame" loading="lazy"></iframe>`

  const show = (entry) => {
    list.querySelectorAll('.generate-tool').forEach(a => a.setAttribute('aria-current', String(a.dataset.family === entry.family)))
    demo.querySelector('.generate-demo-title').textContent = entry.familyTitle || entry.family
    demo.querySelector('.generate-demo-open').href = fullUrl(entry)
    const frame = demo.querySelector('.generate-demo-frame')
    frame.title = `${entry.familyTitle || entry.family}: ${variant === 'reference' ? 'reference and oracle tables' : 'character generator'}`
    // A character generator shows a rolled character, not a blank sheet.
    frame.src = `${fullUrl(entry)}&embed=1${variant === 'character-sheet' ? '&mode=random' : ''}`
  }
  list.addEventListener('click', (event) => {
    const pill = event.target.closest('.generate-tool')
    // Modified clicks open the full page, as a link does.
    if (!pill || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    show(tools.find(e => e.family === pill.dataset.family))
  })
  show(tools[0])
}

async function renderRpgTools() {
  const manifest = await loadVariantManifest()
  toolSection(manifest, 'character-sheet', 'characters',
    (n) => `${n} roleplaying games. Roll a character by the game's own procedure, or build one choice by choice. Pick a game to try it here; the full page adds room to work and export.`)
  toolSection(manifest, 'reference', 'tables',
    (n) => `${n} roleplaying games. Search each game's reference and roll on its oracle and random tables. Pick a game to try it here.`)
}

// A4 at 150 dpi, for a sheet saved as PNG
const SHEET_PNG = { width: 1240, height: 1754, scale: 1 }

// One kind of sheet (blank or rolled) as a row of downloads, a pair per page.
function sheetDownloads(label, files) {
  const many = files.length > 1
  const links = files.map((file, i) => {
    const page = many ? ` p${i + 1}` : ''
    return `<a class="sheet-download" href="sheets/${escapeHtml(file)}" download>SVG${page}</a>` +
      `<button type="button" class="sheet-download" data-png="${escapeHtml(file)}">PNG${page}</button>`
  }).join('')
  return `<div class="sheet-download-row"><span class="sheet-download-label">${label}</span><span class="sheet-download-links">${links}</span></div>`
}

function sheetCard(entry) {
  const card = document.createElement('article')
  card.className = 'generate-card'
  const open = `../play/?game=${encodeURIComponent(entry.game)}&variant=character-sheet`
  const pages = entry.blank.length
  card.innerHTML = `
    <a class="generate-preview sheet-preview" href="${open}">
      <img src="sheets/${escapeHtml(entry.blank[0])}" alt="${escapeHtml(entry.title)} blank character sheet" loading="lazy">
    </a>
    <div class="generate-card-text">
      <h3 class="generate-card-title"><a class="sheet-title-link" href="${open}">${escapeHtml(entry.title)}</a></h3>
      <p class="generate-card-desc">${escapeHtml(entry.sheet)} · ${pages} page${pages === 1 ? '' : 's'}</p>
      <div class="sheet-downloads">
        ${sheetDownloads('Blank', entry.blank)}
        ${sheetDownloads('Rolled', entry.rolled)}
      </div>
    </div>`
  return card
}

async function renderSheets() {
  const lede = document.getElementById('sheets-lede')
  const grid = document.getElementById('sheets-grid')
  let index
  try {
    const resp = await fetch('sheets/index.json')
    index = await resp.json()
  } catch {
    lede.textContent = 'The sheet gallery could not be loaded.'
    return
  }
  for (const entry of index.sheets) grid.appendChild(sheetCard(entry))
  lede.textContent = `${index.sheets.length} roleplaying games. Each sheet blank for printing, and rolled once by the game's own procedure as an example. Open one to roll your own.`
  grid.addEventListener('click', (event) => {
    const button = event.target.closest('[data-png]')
    if (!button) return
    const file = button.dataset.png
    downloadPng({ src: `sheets/${file}`, ...SHEET_PNG }, file.replace(/\.svg$/, '.png'))
  })
}

renderMaps()
renderRpgTools()
renderSheets()
