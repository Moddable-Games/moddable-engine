// The Generate page: every generator the engine has, and where each opens.
// Nothing here is a list of its own. The hex maps are the generator
// registry's (packages/hex-generators), each drawn small from a fixed seed;
// the RPG tools are the rules manifest's character-sheet and reference
// entries. A generator registered or an RPG published shows up here with no
// change to this page. Each one opens where it always has, on the play page,
// so embeds and the rules site's links keep working.
import { getAllGames, HexSvg } from '../packages/hex-generators/index.js'
import { RULES_BASE, loadVariantManifest } from './play-shared.js'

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

function toolList(entries, variant, listId, ledeId, lede) {
  const list = document.getElementById(listId)
  const tools = entries
    .filter(e => e.variant === variant)
    .sort((a, b) => (a.familyTitle || a.family).localeCompare(b.familyTitle || b.family))
  list.innerHTML = tools.map(e =>
    `<a class="generate-tool" href="../play/?game=${encodeURIComponent(e.family)}&amp;variant=${variant}">${escapeHtml(e.familyTitle || e.family)}</a>`
  ).join('')
  document.getElementById(ledeId).textContent = tools.length ? lede(tools.length) : 'None published yet.'
}

async function renderRpgTools() {
  const manifest = await loadVariantManifest()
  toolList(manifest, 'character-sheet', 'characters-list', 'characters-lede',
    (n) => `${n} roleplaying games. Roll a character by the game's own procedure, or build one choice by choice.`)
  toolList(manifest, 'reference', 'tables-list', 'tables-lede',
    (n) => `${n} roleplaying games. Search each game's reference and roll on its oracle and random tables.`)
}

renderMaps()
renderRpgTools()
