import { resolveRulesPageBase } from './play-shared.js'
import { downloadText, downloadPng } from './download.js'
import { addFamilyOptions } from './gallery-filters.js'

const base = document.querySelector('meta[name="base-path"]')?.content || ''
const INDEX_PATH = `${base}/boards/board-index.json`

// The rules for these boards live in the other project, and where they can be
// read from depends on how this checkout is served. play-shared.js owns that
// question for every page on the engine.
let rulesPageBase = 'https://rules.moddable.games/'

const rulesLinkFor = (b) => (b.rulesUrl
  ? `<a href="${rulesPageBase}${b.rulesUrl}" class="board-card-link" title="Read the rules" target="_blank" rel="noopener">Rules</a>`
  : '')

// Only for boards the engine can actually start a game on. A diagram is not a
// game, and a Play link on one lands the reader somewhere that cannot play.
const playLinkFor = (b) => (b.playable
  ? `<a href="${base}/play/?family=${encodeURIComponent(b.family)}&variant=${encodeURIComponent(b.playAs || b.variant)}" class="board-card-link" title="Play this variant">Play</a>`
  : '')

let BOARDS = []
let state = { search: '', family: 'all', topology: 'all', size: '240' }

async function init() {
  const res = await fetch(INDEX_PATH)
  BOARDS = await res.json()
  rulesPageBase = await resolveRulesPageBase(BOARDS.map(b => b.rulesUrl))
  renderIntro()
  populateFilters()
  render()
  bindControls()
}

function renderIntro() {
  const families = [...new Set(BOARDS.map(b => b.family))]
  const topos = [...new Set(BOARDS.map(b => b.topology))]
  document.getElementById('gallery-intro').textContent =
    `${BOARDS.length} board diagrams across ${families.length} game families and ${topos.length} topology types. Browse, search, and download any board as SVG or PNG.`
}

function populateFilters() {
  addFamilyOptions(document.getElementById('family-filter'), BOARDS, family => family.replace(/-/g, ' '))
}

function getFiltered() {
  return BOARDS.filter(b => {
    if (state.family !== 'all' && b.family !== state.family) return false
    if (state.topology !== 'all' && b.topology !== state.topology) return false
    if (state.search) {
      const q = state.search.toLowerCase()
      const haystack = `${b.family} ${b.variant} ${b.familyTitle} ${b.variantTitle} ${b.topology}`.toLowerCase()
      if (!haystack.includes(q)) return false
    }
    return true
  })
}

function render() {
  const container = document.getElementById('gallery-container')
  const filtered = getFiltered()
  const stats = document.getElementById('gallery-stats')
  stats.textContent = `Showing ${filtered.length} of ${BOARDS.length} boards`

  if (filtered.length === 0) {
    container.innerHTML = '<div class="gallery-empty">No boards match your filters</div>'
    return
  }

  const size = state.size
  const isFull = size === 'full'
  const gridClass = isFull ? 'board-grid board-grid--full' : 'board-grid'
  const previewStyle = isFull ? '' : `max-width:${size}px`

  const cards = filtered.map(b => {
    const title = b.variantTitle || b.variant
    const family = b.familyTitle || b.family
    return `<div class="board-card" data-family="${b.family}" data-variant="${b.variant}">
      <div class="board-card-preview" style="${previewStyle}">
        <img src="${b.svg}" alt="${family} — ${title}" loading="lazy">
      </div>
      <div class="board-card-info">
        <span class="board-card-title">${title}</span>
        <span class="board-card-family">${family}</span>
        <span class="board-card-topo">${b.topology}</span>
      </div>
      <div class="board-card-actions">
        <button class="btn-icon" data-action="svg" title="Download SVG">SVG</button>
        <button class="btn-icon" data-action="png" title="Download PNG">PNG</button>
        ${rulesLinkFor(b)}${playLinkFor(b)}
      </div>
    </div>`
  })

  const gridStyle = isFull ? '' : `style="grid-template-columns:repeat(auto-fill, minmax(${parseInt(size) + 24}px, 1fr))"`
  container.innerHTML = `<div class="${gridClass}" ${gridStyle}>${cards.join('')}</div>`
}

function bindControls() {
  document.getElementById('search-input').addEventListener('input', e => {
    state.search = e.target.value
    render()
  })
  document.getElementById('family-filter').addEventListener('change', e => {
    state.family = e.target.value
    render()
  })
  document.getElementById('topology-filter').addEventListener('change', e => {
    state.topology = e.target.value
    render()
  })
  document.getElementById('size-select').addEventListener('change', e => {
    state.size = e.target.value
    render()
  })

  document.getElementById('gallery-container').addEventListener('click', e => {
    const btn = e.target.closest('[data-action]')
    if (!btn) return
    const card = btn.closest('.board-card')
    const family = card.dataset.family
    const variant = card.dataset.variant
    const board = BOARDS.find(b => b.family === family && b.variant === variant)
    if (!board) return

    if (btn.dataset.action === 'svg') downloadSvg(board)
    if (btn.dataset.action === 'png') downloadBoardPng(board)
  })
}

async function downloadSvg(board) {
  const res = await fetch(board.svg)
  const svg = await res.text()
  downloadText(svg, 'image/svg+xml', `${board.family}-${board.variant}.svg`)
}

async function downloadBoardPng(board) {
  const res = await fetch(board.svg)
  const svgText = await res.text()

  const parser = new DOMParser()
  const doc = parser.parseFromString(svgText, 'image/svg+xml')
  const svgEl = doc.documentElement
  const width = parseFloat(svgEl.getAttribute('width')) || 400
  const height = parseFloat(svgEl.getAttribute('height')) || 400
  return downloadPng({ svg: svgText, width, height }, `${board.family}-${board.variant}.png`)
}

document.addEventListener('DOMContentLoaded', init)
