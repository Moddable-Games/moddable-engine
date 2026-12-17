import { loadRpgManifest } from './rpg-manifest-loader.js'
import { renderCard } from './rpg-card-renderer.js'
import { resolveLink, getField, loadCategoryData, searchEntities, getCategoryDataType, resolveDisplay, rollOracle } from '../packages/rpg/index.js'
import { createRng } from '../packages/core/index.js'
import { RULES_BASE } from './play-shared.js'

function deriveColors(hex) {
  return {
    accent: hex,
    bg: `${hex}1f`,
    border: `${hex}59`,
  }
}

const PAGE_SIZE = 50

const escapeHtml = (text) => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

let rpgState = {
  game: null,
  manifest: null,
  category: null,
  data: {},
  table: [],
  searchQuery: '',
  page: 1,
}

export async function renderRpgProvider(gameKey) {
  rpgState.game = gameKey
  rpgState.table = []
  rpgState.searchQuery = ''
  rpgState.category = null
  rpgState.data = {}
  rpgState.page = 1

  // The rules repo's root, relative to this page, so the tool works under any
  // server root, not only the one it was written on.
  const basePath = RULES_BASE

  const manifest = await loadRpgManifest(gameKey, basePath)
  if (!manifest) return
  rpgState.manifest = manifest

  const container = document.getElementById('board-svg')
  const empty = document.getElementById('board-empty')
  container.innerHTML = ''
  container.classList.add('active')
  empty.style.display = 'none'

  const wrapper = document.createElement('div')
  wrapper.className = 'rpg-provider'
  wrapper.innerHTML = `
    <div class="rpg-controls">
      <div class="rpg-categories"></div>
      <div class="rpg-search-row">
        <input type="text" class="rpg-search" placeholder="Search ${manifest.label}..." />
        <button class="rpg-roll" title="Roll on this category's tables" hidden>Roll</button>
        <button class="rpg-clear-table" title="Clear table">Clear</button>
      </div>
    </div>
    <div class="rpg-results"></div>
    <div class="rpg-table-label">Table</div>
    <div class="rpg-table"></div>
  `
  container.appendChild(wrapper)

  const catContainer = wrapper.querySelector('.rpg-categories')
  for (const cat of manifest.categories) {
    const color = deriveColors(cat.color || '#b48c50')
    const btn = document.createElement('button')
    btn.className = 'rpg-cat-btn'
    btn.textContent = cat.label
    btn.dataset.catId = cat.id
    btn.style.borderColor = color.border
    btn.style.setProperty('--cat-accent', color.accent)
    btn.addEventListener('click', () => selectCategory(cat.id))
    catContainer.appendChild(btn)
  }

  const searchInput = wrapper.querySelector('.rpg-search')
  searchInput.addEventListener('input', () => {
    rpgState.searchQuery = searchInput.value
    rpgState.page = 1
    renderResults()
  })

  wrapper.querySelector('.rpg-roll').addEventListener('click', rollCategory)

  wrapper.querySelector('.rpg-clear-table').addEventListener('click', () => {
    rpgState.table = []
    renderTable()
  })

  loadAllData(basePath)
}

async function loadAllData(basePath) {
  const manifest = rpgState.manifest
  rpgState.data = await loadCategoryData(manifest, { rulesBase: basePath.replace(/\/$/, '') })
  rpgState.category = manifest.categories[0].id
  document.querySelectorAll('.rpg-cat-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.catId === rpgState.category)
  })
  renderResults()
}

function selectCategory(catId) {
  rpgState.category = catId
  rpgState.page = 1
  document.querySelectorAll('.rpg-cat-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.catId === catId)
  })
  renderResults()
}

function currentCategory() {
  return rpgState.manifest.categories.find(c => c.id === rpgState.category)
}

function isRollable(cat) {
  const dataType = cat && getCategoryDataType(cat, rpgState.manifest)
  return dataType === 'oracle' || dataType === 'table'
}

// Roll once on each table in the open category, with each table's own dice
// (packages/rpg rollOracle), and lay the results on the table as cards. A
// category of several tables (a hexcrawl's hex type, landmark and detail) is
// rolled table by table: one roll across all of them would mix their rows.
function rollCategory() {
  const cat = currentCategory()
  if (!isRollable(cat)) return
  const rng = createRng(Math.floor(Math.random() * 2 ** 31))
  const tables = rpgState.data[cat.id] || []
  const rolled = []
  tables.forEach((table, i) => {
    const one = rollOracle({ [cat.id]: [table] }, cat.id, rng)
    if (!one || !String(one.result ?? '').trim()) return
    rolled.push({
      item: one,
      cat,
      rolled: { table: table.name || (tables.length > 1 ? `Table ${i + 1}` : cat.label), dice: table.roll || `d${(table.entries || []).length}` },
      id: Date.now() + Math.random(),
    })
  })
  rpgState.table.unshift(...rolled)
  rpgState.table.length = Math.min(rpgState.table.length, 20)
  renderTable()
}

function getVisibleResults(limit) {
  const query = rpgState.searchQuery.trim()
  return searchEntities(rpgState.manifest, rpgState.data, {
    query,
    category: query ? null : rpgState.category,
    page: 1,
    pageSize: limit,
  })
}

function renderResults() {
  const container = document.querySelector('.rpg-results')
  if (!container) return
  const rollButton = document.querySelector('.rpg-roll')
  if (rollButton) rollButton.hidden = rpgState.searchQuery.trim() !== '' || !isRollable(currentCategory())

  const manifest = rpgState.manifest
  const pageEnd = rpgState.page * PAGE_SIZE
  const { results: visible, total: totalCount } = getVisibleResults(pageEnd)

  container.innerHTML = ''
  if (visible.length === 0) {
    container.innerHTML = '<div class="rpg-no-results">No results</div>'
    return
  }

  for (const { item, category: cat } of visible) {
    const color = deriveColors(cat.color || '#888')
    const dataType = getCategoryDataType(cat, manifest)
    const row = document.createElement('div')
    row.className = 'rpg-result-row'
    row.style.borderLeft = `3px solid ${color.accent}`

    if (dataType === 'oracle' || dataType === 'table') {
      const range = item.min === item.max ? `${item.min}` : `${item.min}-${item.max}`
      const displayText = resolveDisplay(item, cat.displayField || 'result')
      row.innerHTML = `<span class="rpg-result-range">${range}</span><span class="rpg-result-name">${displayText}</span><span class="rpg-result-cat" style="color:${color.accent}">${cat.label}</span>`
    } else {
      const displayText = resolveDisplay(item, cat.displayField || 'name') || item.index || ''
      const tag = cat.tag ? getField(item, cat.tag.field) : null
      const tagHtml = tag != null ? `<span class="rpg-result-tag" style="background:${color.bg};color:${color.accent}">${cat.tag.prefix || ''}${tag}</span>` : ''
      row.innerHTML = `<span class="rpg-result-name">${displayText}</span>${tagHtml}<span class="rpg-result-cat" style="color:${color.accent}">${cat.label}</span>`
    }

    row.addEventListener('click', () => addToTable(item, cat))
    container.appendChild(row)
  }

  if (pageEnd < totalCount) {
    const remaining = totalCount - pageEnd
    const more = document.createElement('button')
    more.className = 'rpg-show-more'
    more.textContent = `Show more (${remaining} remaining)`
    more.addEventListener('click', () => {
      rpgState.page++
      renderResults()
    })
    container.appendChild(more)
  }
}

function addToTable(item, cat) {
  rpgState.table.unshift({ item, cat, id: Date.now() + Math.random() })
  if (rpgState.table.length > 20) rpgState.table.pop()
  renderTable()
}

function renderTable() {
  const container = document.querySelector('.rpg-table')
  if (!container) return

  const manifest = rpgState.manifest
  container.innerHTML = ''

  if (rpgState.table.length === 0) {
    container.innerHTML = '<div class="rpg-table-empty">Click items above to add cards to the table</div>'
    return
  }

  for (const entry of rpgState.table) {
    const color = deriveColors(entry.cat.color || '#b48c50')
    const card = document.createElement('div')
    card.className = 'rpg-card'
    card.style.borderColor = color.border
    card.style.background = color.bg

    const dataType = getCategoryDataType(entry.cat, manifest)
    const isOracle = dataType === 'oracle' || dataType === 'table'
    const cardItem = isOracle
      ? { ...entry.item, range: entry.item.min === entry.item.max ? `${entry.item.min}` : `${entry.item.min}-${entry.item.max}` }
      : entry.item

    const link = resolveLink(cardItem, entry.cat, manifest, RULES_BASE)
    const linkHtml = link ? `<a class="rpg-card-link" href="${link}" target="_blank" rel="noopener">${entry.cat.label} ↗</a>` : ''
    if (entry.rolled) {
      const meta = `<div class="rpg-card-meta">${escapeHtml(entry.rolled.table)} · ${escapeHtml(entry.rolled.dice)}: ${escapeHtml(entry.item.roll)}</div>`
      card.innerHTML = `${meta}<div class="rpg-card-title">${escapeHtml(entry.item.result)}</div>`
    } else {
      card.innerHTML = renderCard(cardItem, entry.cat, manifest) + linkHtml
    }

    const removeBtn = document.createElement('button')
    removeBtn.className = 'rpg-card-remove'
    removeBtn.textContent = '×'
    removeBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      rpgState.table = rpgState.table.filter(t => t.id !== entry.id)
      renderTable()
    })
    card.appendChild(removeBtn)
    container.appendChild(card)
  }
}
