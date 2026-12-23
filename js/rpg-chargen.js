import { createRng } from '../packages/core/index.js'
import { rollDiceExpression } from '../packages/component-dice/index.js'
import { escapeXml as esc } from '../packages/render/index.js'
import { loadChargenTables, rollChargenTables, chargenTableOptions, rerollTableValue, characterSheet } from '../packages/rpg/index.js'
import { loadRpgManifest } from './rpg-manifest-loader.js'

import { RULES_BASE } from './play-shared.js'
import { downloadText, downloadPng } from './download.js'

// Table loading, rolls, stat formulas and section values live in packages/rpg
// (chargen.js, sheet/); this file runs the page's sidebar around the sheet.
function loadTables(gameKey, tables) {
  return loadChargenTables(gameKey, tables || {}, { rulesBase: RULES_BASE.replace(/\/$/, '') })
}

// ─── PUBLIC API ────────────────────────────────────────────────────────────
// The sheet itself is drawn in packages/rpg (sheet/): sections from the
// section registry, serialised by the render package.
export async function renderCharacterSheet(gameKey, { mode = 'blank', seed = 42, userValues = null } = {}) {
  const manifest = await loadRpgManifest(gameKey, RULES_BASE)
  if (!manifest || !manifest.chargen) return null
  return characterSheet(gameKey, manifest.chargen, { mode, seed, userValues, rulesBase: RULES_BASE.replace(/\/$/, '') })
}

// ─── PLAY PAGE INTEGRATION ─────────────────────────────────────────────────
let chargenState = { game: null, mode: 'blank', seed: 42, page: 0, pages: [] }

export async function renderChargenProvider(gameKey) {
  chargenState.game = gameKey
  chargenState.mode = 'blank'
  chargenState.seed = 42
  chargenState.page = 0
  chargenState.pages = []

  const container = document.getElementById('board-svg')
  const empty = document.getElementById('board-empty')
  const sidebar = document.getElementById('chargen-group')
  container.innerHTML = ''
  container.classList.add('active')
  if (empty) empty.style.display = 'none'

  // Sidebar controls
  sidebar.hidden = false
  sidebar.innerHTML = `
    <div class="control-group">
      <label class="control-label">Mode</label>
      <div class="chargen-mode">
        <button class="chargen-btn chargen-btn--active" data-mode="blank">Blank</button>
        <button class="chargen-btn" data-mode="create">Create</button>
        <button class="chargen-btn" data-mode="seeded">Random</button>
      </div>
    </div>
    <div class="control-group chargen-seed-group" style="display:none">
      <label class="control-label">Seed</label>
      <div class="control-row">
        <input type="text" class="chargen-seed-input" value="42">
        <button class="btn btn-outline chargen-reseed" title="New seed">&#x21bb;</button>
      </div>
    </div>
    <div class="control-group chargen-save">
      <label class="control-label">Sheet</label>
      <div class="control-row">
        <button class="btn btn-outline chargen-save-svg">Download SVG</button>
        <button class="btn btn-outline chargen-save-png">Download PNG</button>
      </div>
    </div>
    <div class="chargen-fields" style="display:none"></div>
    <div class="control-group chargen-io" style="display:none">
      <label class="control-label">Character Data</label>
      <div class="control-row">
        <button class="btn btn-outline chargen-export">Export JSON</button>
        <button class="btn btn-outline chargen-import">Import JSON</button>
      </div>
    </div>
  `

  // Canvas area with page nav
  const sheetWrapper = document.createElement('div')
  sheetWrapper.className = 'chargen-sheet-wrapper'
  sheetWrapper.innerHTML = `
    <div class="chargen-sheet"></div>
    <div class="chargen-nav" style="display:none">
      <button class="chargen-prev" disabled>&larr; Prev</button>
      <span class="chargen-page-info">Page 1 of 1</span>
      <button class="chargen-next" disabled>Next &rarr;</button>
    </div>
  `
  container.appendChild(sheetWrapper)
  const sheetEl = sheetWrapper.querySelector('.chargen-sheet')
  const navEl = sheetWrapper.querySelector('.chargen-nav')
  const prevBtn = sheetWrapper.querySelector('.chargen-prev')
  const nextBtn = sheetWrapper.querySelector('.chargen-next')
  const pageInfo = sheetWrapper.querySelector('.chargen-page-info')

  prevBtn.addEventListener('click', () => {
    if (chargenState.page > 0) { chargenState.page--; showPage() }
  })
  nextBtn.addEventListener('click', () => {
    if (chargenState.page < chargenState.pages.length - 1) { chargenState.page++; showPage() }
  })

  const modeButtons = sidebar.querySelectorAll('.chargen-btn')
  const seedGroup = sidebar.querySelector('.chargen-seed-group')
  const seedInput = sidebar.querySelector('.chargen-seed-input')
  const reseedBtn = sidebar.querySelector('.chargen-reseed')
  const fieldsEl = sidebar.querySelector('.chargen-fields')
  const ioGroup = sidebar.querySelector('.chargen-io')
  const exportBtn = sidebar.querySelector('.chargen-export')
  const importBtn = sidebar.querySelector('.chargen-import')
  const saveSvgBtn = sidebar.querySelector('.chargen-save-svg')
  const savePngBtn = sidebar.querySelector('.chargen-save-png')

  let userValues = null
  let resolvedTables = null
  let rawTableData = null
  let chargenDef = null

  async function generate() {
    sheetEl.innerHTML = '<div class="chargen-loading">Generating...</div>'
    const pages = await renderCharacterSheet(gameKey, {
      mode: chargenState.mode === 'create' ? 'interactive' : chargenState.mode,
      seed: chargenState.seed,
      userValues: chargenState.mode === 'create' ? userValues : null,
    })
    if (!pages || pages.length === 0) {
      sheetEl.innerHTML = '<div class="chargen-error">No chargen block found in manifest for this game.</div>'
      return
    }
    chargenState.pages = pages
    if (chargenState.page >= pages.length) chargenState.page = pages.length - 1
    showPage()
  }

  function showPage() {
    const svg = chargenState.pages[chargenState.page]
    sheetEl.innerHTML = svg || ''
    const svgEl = sheetEl.querySelector('svg')
    if (svgEl) {
      svgEl.style.width = '100%'
      svgEl.style.height = 'auto'
      svgEl.style.maxHeight = 'calc(100vh - 200px)'
      svgEl.style.display = 'block'
      svgEl.style.margin = '0 auto'
    }
    navEl.style.display = chargenState.pages.length > 1 ? '' : 'none'
    pageInfo.textContent = `Page ${chargenState.page + 1} of ${chargenState.pages.length}`
    prevBtn.disabled = chargenState.page === 0
    nextBtn.disabled = chargenState.page >= chargenState.pages.length - 1
  }

  async function initCreateMode() {
    fieldsEl.style.display = ''
    fieldsEl.innerHTML = '<div class="chargen-loading">Loading...</div>'

    try {
      const manifest = await loadRpgManifest(gameKey, RULES_BASE)
      if (!manifest || !manifest.chargen) {
        fieldsEl.innerHTML = '<div class="chargen-error">No chargen data.</div>'
        return
      }

      chargenDef = manifest.chargen
      const rng = createRng(Date.now() >>> 0)
      const loaded = await loadTables(gameKey, chargenDef.tables)
      resolvedTables = rollChargenTables(chargenDef.tables, loaded, rng)
      rawTableData = chargenTableOptions(chargenDef.tables, loaded)
      userValues = {}

      fieldsEl.innerHTML = ''
      const sections = chargenDef.sections || []

      for (const section of sections) {
        buildSidebarSection(section, chargenDef, rng)
      }

      generate()
    } catch (e) {
      fieldsEl.innerHTML = `<div class="chargen-error">${e.message}</div>`
    }
  }

  function buildSidebarSection(section, chargen, rng) {
    switch (section.type) {
      case 'header': {
        for (const field of (section.fields || [])) {
          const group = document.createElement('div')
          group.className = 'control-group'

          const tableData = resolvedTables[field.gen]
          const rawData = rawTableData?.[field.gen]
          const isDice = field.gen && field.gen.match(/^\d+d\d/)

          const isFreetextWithRoll = field.id.includes('name') || field.id === 'epithet' || field.id === 'callsign'

          if (isFreetextWithRoll && (rawData || tableData)) {
            // Freeform text + random roll button
            group.innerHTML = `<label class="control-label">${esc(field.label)}</label>
              <div class="control-row">
                <input type="text" data-field="${field.id}" placeholder="${esc(field.label)}">
                <button class="btn btn-outline chargen-roll" data-gen="${field.gen}" title="Roll">&#x21bb;</button>
              </div>`
          } else if (rawData && Array.isArray(rawData)) {
            // Full array available — dropdown (class, race, profession, etc.)
            let opts = `<option value="">-- ${esc(field.label)} --</option>`
            for (const item of rawData) {
              const val = typeof item === 'object' ? (item.name || item.result || '') : item
              opts += `<option value="${esc(val)}">${esc(val)}</option>`
            }
            group.innerHTML = `<label class="control-label">${esc(field.label)}</label><select data-field="${field.id}">${opts}</select>`
          } else if (tableData && typeof tableData === 'object' && !Array.isArray(tableData)) {
            // rollPerTable result — text + reroll
            group.innerHTML = `<label class="control-label">${esc(field.label)}</label>
              <div class="control-row">
                <input type="text" data-field="${field.id}" placeholder="${esc(field.label)}">
                <button class="btn btn-outline chargen-roll" data-gen="${field.gen}" title="Roll">&#x21bb;</button>
              </div>`
          } else if (isDice) {
            group.innerHTML = `<label class="control-label">${esc(field.label)}</label>
              <div class="control-row">
                <input type="text" data-field="${field.id}" placeholder="${field.gen}">
                <button class="btn btn-outline chargen-roll" data-dice="${field.gen}" title="Roll">&#x21bb;</button>
              </div>`
          } else if (field.inputType === 'number') {
            group.innerHTML = `<label class="control-label">${esc(field.label)}</label>
              <div class="control-row">
                <button class="chargen-stat-minus" data-field="${field.id}">-</button>
                <input type="text" inputmode="numeric" data-field="${field.id}" value="${field.default || ''}" data-min="${field.min || 1}" data-max="${field.max || 99}">
                <button class="chargen-stat-plus" data-field="${field.id}">+</button>
              </div>`
          } else {
            group.innerHTML = `<label class="control-label">${esc(field.label)}</label>
              <input type="text" data-field="${field.id}" placeholder="${esc(field.label)}">`
          }
          fieldsEl.appendChild(group)
        }
        break
      }
      case 'stats': {
        const stats = section.stats || []
        const group = document.createElement('div')
        group.className = 'control-group'
        let html = `<label class="control-label">Abilities</label><div class="chargen-stats-grid">`
        for (let i = 0; i < stats.length; i++) {
          const stat = stats[i]
          html += `<div class="chargen-stat">
            <span class="chargen-stat-label">${esc(stat.label)}</span>
            <button class="chargen-stat-minus" data-stat="${i}">-</button>
            <input type="text" inputmode="numeric" data-stat="${i}" value="" placeholder="${stat.range || '?'}">
            <button class="chargen-stat-plus" data-stat="${i}">+</button>
          </div>`
        }
        html += '</div>'
        if (stats.some(s => s.gen) || section.gen === 'assign') {
          html += `<button class="btn btn-outline chargen-roll-all" style="margin-top:6px;width:100%">Roll All</button>`
        }
        group.innerHTML = html
        fieldsEl.appendChild(group)
        break
      }
      case 'track': {
        const max = typeof section.max === 'number' ? section.max : 10
        const group = document.createElement('div')
        group.className = 'control-group'
        let html = `<label class="control-label">${esc(section.label)} <span style="opacity:0.5">/ ${max}</span></label>
          <div class="control-row">
            <button class="chargen-stat-minus" data-track="${section.label}">-</button>
            <input type="text" inputmode="numeric" data-track="${section.label}" value="${section.startValue || ''}" data-min="${section.min || 0}" data-max="${max}">
            <button class="chargen-stat-plus" data-track="${section.label}">+</button>`
        if (section.gen) {
          html += `<button class="btn btn-outline chargen-roll" data-dice="${section.gen}" data-target="track:${section.label}" title="Roll">&#x21bb;</button>`
        }
        html += '</div>'
        group.innerHTML = html
        fieldsEl.appendChild(group)
        break
      }
      case 'choices': {
        const options = section.options || []
        const group = document.createElement('div')
        group.className = 'control-group'
        let opts = `<option value="">-- Choose --</option>`
        for (const opt of options) {
          const label = opt.label || opt
          opts += `<option value="${esc(label)}">${esc(label)}</option>`
        }
        group.innerHTML = `<label class="control-label">${esc(section.label)}</label><select data-choice="${section.label}">${opts}</select>`
        fieldsEl.appendChild(group)
        break
      }
      case 'progress': {
        const tracks = section.tracks || 1
        const boxes = section.boxes || 10
        const ticks = section.ticks || 4
        const maxTicks = boxes * ticks
        const group = document.createElement('div')
        group.className = 'control-group'
        let html = `<label class="control-label">${esc(section.label)}</label>`
        for (let t = 0; t < tracks; t++) {
          html += '<div class="chargen-progress-track">'
          if (section.fields?.includes('title')) {
            html += `<input type="text" data-progress="${section.label}" data-track="${t}" data-prop="title" placeholder="Title ${t + 1}" style="margin-bottom:2px">`
          }
          if (section.ranks) {
            let rankOpts = '<option value="">-- Rank --</option>'
            for (const rank of section.ranks) {
              rankOpts += `<option value="${esc(rank)}">${esc(rank)}</option>`
            }
            html += `<select data-progress="${section.label}" data-track="${t}" data-prop="rank" style="margin-bottom:2px">${rankOpts}</select>`
          }
          html += `<div class="control-row" style="margin-bottom:4px">
            <span style="font-size:10px;color:#888">Ticks:</span>
            <button class="chargen-stat-minus" data-progress="${section.label}" data-track="${t}" data-prop="ticks">-</button>
            <input type="text" inputmode="numeric" data-progress="${section.label}" data-track="${t}" data-prop="ticks" value="0" data-min="0" data-max="${maxTicks}" style="width:36px;text-align:center">
            <button class="chargen-stat-plus" data-progress="${section.label}" data-track="${t}" data-prop="ticks">+</button>
            <span style="font-size:10px;color:#666">/ ${maxTicks}</span>
          </div>`
          html += '</div>'
        }
        group.innerHTML = html
        fieldsEl.appendChild(group)
        break
      }
      case 'assets': {
        const group = document.createElement('div')
        group.className = 'control-group'
        const assetCount = section.count || 3
        let html = `<label class="control-label">${esc(section.label)}</label>`

        // Get all available assets from rawTableData
        const assetRaw = section.gen ? rawTableData?.[section.gen] : null
        let allAssets = []
        if (assetRaw && Array.isArray(assetRaw)) {
          for (const item of assetRaw) {
            if (item.name) allAssets.push(item.name)
            else if (typeof item === 'string') allAssets.push(item)
          }
        }

        for (let i = 0; i < assetCount; i++) {
          const catLabel = section.categories?.[i] || `Asset ${i + 1}`
          html += `<div class="chargen-sub-label">${esc(catLabel)}</div>`
          if (allAssets.length) {
            let opts = `<option value="">-- Choose --</option>`
            for (const name of allAssets) {
              opts += `<option value="${esc(name)}">${esc(name)}</option>`
            }
            html += `<select data-asset="${section.label}" data-idx="${i}" style="margin-bottom:2px">${opts}</select>`
          } else {
            html += `<input type="text" data-asset="${section.label}" data-idx="${i}" placeholder="${esc(catLabel)}" style="margin-bottom:2px">`
          }
        }
        group.innerHTML = html
        fieldsEl.appendChild(group)
        break
      }
      case 'list': {
        if (section.items) {
          // Fixed checkbox lists — render as toggleable checkboxes
          const group = document.createElement('div')
          group.className = 'control-group'
          let html = `<label class="control-label">${esc(section.label)}</label><div class="chargen-checks">`
          for (let i = 0; i < section.items.length; i++) {
            html += `<label class="chargen-check"><input type="checkbox" data-check="${section.label}" data-idx="${i}"> ${esc(section.items[i])}</label>`
          }
          html += '</div>'
          group.innerHTML = html
          fieldsEl.appendChild(group)
          break
        }
        const group = document.createElement('div')
        group.className = 'control-group'
        let html = `<label class="control-label">${esc(section.label)}</label>`

        // Column-style with table gen — each column gets a dropdown
        if (section.columns && section.gen && resolvedTables[section.gen]) {
          const tableData = resolvedTables[section.gen]
          const tableRef = chargenDef.tables?.[section.gen]
          for (const col of section.columns) {
            const fullEntries = rawTableData?.[section.gen]?.[col]
            if (fullEntries && Array.isArray(fullEntries)) {
              let opts = `<option value="">-- ${esc(col)} --</option>`
              for (const entry of fullEntries) {
                const val = typeof entry === 'object' ? (entry.result || entry.name || '') : entry
                opts += `<option value="${esc(val)}">${esc(val)}</option>`
              }
              html += `<select data-list="${section.label}" data-col="${col}" style="margin-bottom:3px">${opts}</select>`
            } else {
              html += `<input type="text" data-list="${section.label}" data-col="${col}" placeholder="${esc(col)}" style="margin-bottom:3px">`
            }
          }
        } else if (section.gen && rawTableData?.[section.gen]) {
          // Non-column list with table backing — dropdowns per slot
          const count = Math.min(section.count || 4, 6)
          const entries = Array.isArray(rawTableData[section.gen]) ? rawTableData[section.gen] : []
          if (entries.length) {
            for (let i = 0; i < count; i++) {
              let opts = `<option value="">-- ${esc(section.label)} ${i + 1} --</option>`
              for (const entry of entries) {
                const val = typeof entry === 'object' ? (entry.name || entry.result || '') : entry
                opts += `<option value="${esc(val)}">${esc(val)}</option>`
              }
              html += `<select data-list="${section.label}" data-idx="${i}" style="margin-bottom:3px">${opts}</select>`
            }
          }
        } else {
          const count = Math.min(section.count || 4, 6)
          for (let i = 0; i < count; i++) {
            html += `<input type="text" data-list="${section.label}" data-idx="${i}" placeholder="${esc(section.label)} ${i + 1}" style="margin-bottom:3px">`
          }
        }
        group.innerHTML = html
        fieldsEl.appendChild(group)
        break
      }
      case 'inventory': {
        const group = document.createElement('div')
        group.className = 'control-group'
        const slots = typeof section.slots === 'number' ? section.slots : (section.lines || 8)
        const count = Math.min(slots, 10)
        let html = `<label class="control-label">${esc(section.label)}</label>`

        // Build item options from gen data if available
        const invRaw = section.gen ? rawTableData?.[section.gen] : null
        let itemOptions = null
        if (invRaw && Array.isArray(invRaw)) {
          const allItems = []
          for (const entry of invRaw) {
            if (entry.entries) {
              for (const item of entry.entries) {
                const val = typeof item === 'object' ? (item.result || item.name || '') : item
                if (val) allItems.push(val)
              }
            } else if (typeof entry === 'object') {
              const val = entry.name || entry.result || ''
              if (val) allItems.push(val)
            } else if (typeof entry === 'string') {
              allItems.push(entry)
            }
          }
          if (allItems.length) itemOptions = [...new Set(allItems)].sort()
        }

        function makeItemInput(dataAttrs, placeholder) {
          if (itemOptions) {
            let opts = `<option value="">-- ${esc(placeholder)} --</option>`
            for (const item of itemOptions) {
              opts += `<option value="${esc(item)}">${esc(item)}</option>`
            }
            return `<select ${dataAttrs} style="margin-bottom:2px">${opts}</select>`
          }
          return `<input type="text" ${dataAttrs} placeholder="${esc(placeholder)}" style="margin-bottom:2px">`
        }

        if (section.model === 'location' && section.sections) {
          for (const sub of section.sections) {
            html += `<div class="chargen-sub-label">${esc(sub.label)}</div>`
            for (let i = 0; i < (sub.slots || 2); i++) {
              html += makeItemInput(`data-inv="${section.label}" data-sub="${sub.label}" data-idx="${i}"`, `${sub.label} ${i + 1}`)
            }
          }
        } else {
          for (let i = 0; i < count; i++) {
            html += makeItemInput(`data-inv="${section.label}" data-idx="${i}"`, `Item ${i + 1}`)
          }
        }
        group.innerHTML = html
        fieldsEl.appendChild(group)
        break
      }
      case 'aspects':
      case 'consequences': {
        const group = document.createElement('div')
        group.className = 'control-group'
        const rows = section.type === 'aspects'
          ? (section.fields || []).map(f => [f.id, f.label])
          : [...(section.slots || []), ...(section.bonusSlots || [])].map(s => [`consequence-${s.severity}`, `${s.severity} (${s.shift})`])
        let html = `<label class="control-label">${esc(section.label || '')}</label>`
        for (const [id, label] of rows) {
          html += `<input type="text" data-field="${esc(id)}" placeholder="${esc(label)}" style="margin-bottom:3px">`
        }
        group.innerHTML = html
        fieldsEl.appendChild(group)
        break
      }
      case 'pyramid': {
        const group = document.createElement('div')
        group.className = 'control-group'
        const names = (rawTableData?.[section.gen] || []).map(e => (typeof e === 'object' ? e.name : e)).filter(Boolean)
        let html = `<label class="control-label">${esc(section.label || 'Skills')}</label>`
        for (const rung of (section.ladder || [])) {
          html += `<div class="chargen-sub-label">${esc(rung.adjective)} (+${rung.rating})</div>`
          for (let i = 0; i < (rung.slots || 1); i++) {
            const id = `skill-${rung.rating}-${i}`
            if (names.length) {
              html += `<select data-field="${id}" style="margin-bottom:2px"><option value="">-- ${esc(rung.adjective)} --</option>${names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select>`
            } else {
              html += `<input type="text" data-field="${id}" placeholder="${esc(rung.adjective)} skill" style="margin-bottom:2px">`
            }
          }
        }
        group.innerHTML = html
        fieldsEl.appendChild(group)
        break
      }
      case 'ratings': {
        const group = document.createElement('div')
        group.className = 'control-group'
        let html = `<label class="control-label">${esc(section.label || 'Ratings')}</label>`
        for (const g of (section.groups || [{ items: section.items || [] }])) {
          if (g.label && section.style !== 'box') html += `<div class="chargen-sub-label">${esc(g.label)}</div>`
          for (const item of g.items) {
            html += `<div class="control-row" style="margin-bottom:2px"><span style="flex:1">${esc(item)}</span>
              <input type="text" inputmode="numeric" data-field="rating-${esc(item)}" placeholder="${section.style === 'box' ? '+0' : '0'}" style="width:44px;text-align:center"></div>`
          }
        }
        group.innerHTML = html
        fieldsEl.appendChild(group)
        break
      }
      case 'notes': {
        const group = document.createElement('div')
        group.className = 'control-group'
        const lines = Math.min(section.lines || 4, 6)
        let html = `<label class="control-label">${esc(section.label)}</label>`
        html += `<textarea data-notes="${section.label}" rows="${lines}" placeholder="${esc(section.label)}" style="width:100%;resize:vertical"></textarea>`
        group.innerHTML = html
        fieldsEl.appendChild(group)
        break
      }
      case 'skills': {
        const group = document.createElement('div')
        group.className = 'control-group'
        const skills = section.skills || []
        let html = `<label class="control-label">${esc(section.label)} (${skills.length})</label>`
        if (skills.length > 0) {
          html += '<div class="chargen-skills-list">'
          for (let i = 0; i < skills.length; i++) {
            const skill = skills[i]
            html += `<div class="chargen-skill-row">
              <span class="chargen-skill-name">${esc(skill.name)}</span>
              <input type="text" inputmode="numeric" data-skill="${i}" placeholder="${skill.base || '0'}" style="width:36px;text-align:center">
            </div>`
          }
          html += '</div>'
        }
        group.innerHTML = html
        fieldsEl.appendChild(group)
        break
      }
    }
  }

  function syncFieldsToValues() {
    userValues = {}
    fieldsEl.querySelectorAll('input[data-field], select[data-field]').forEach(el => {
      if (el.value) userValues[el.dataset.field] = el.value
    })
    const statInputs = fieldsEl.querySelectorAll('input[data-stat]')
    if (statInputs.length) {
      userValues._stats = []
      statInputs.forEach(inp => userValues._stats.push(inp.value ? parseInt(inp.value) : ''))
    }
    fieldsEl.querySelectorAll('input[data-track]').forEach(inp => {
      if (inp.value) userValues['_track_' + inp.dataset.track] = parseInt(inp.value)
    })
    fieldsEl.querySelectorAll('select[data-choice]').forEach(sel => {
      if (sel.value) userValues['_choice_' + sel.dataset.choice] = sel.value
    })
    const lists = {}
    fieldsEl.querySelectorAll('input[data-list], select[data-list]').forEach(el => {
      const key = el.dataset.list
      if (!el.value) return
      if (el.dataset.col) {
        if (!lists[key]) lists[key] = {}
        lists[key][el.dataset.col] = el.value
      } else if (el.dataset.idx !== undefined) {
        if (!lists[key]) lists[key] = []
        lists[key][parseInt(el.dataset.idx)] = el.value
      }
    })
    for (const [k, v] of Object.entries(lists)) {
      if (Array.isArray(v)) {
        if (v.some(Boolean)) userValues['_list_' + k] = v
      } else {
        userValues['_list_' + k] = v
      }
    }

    // Inventory
    const invs = {}
    fieldsEl.querySelectorAll('input[data-inv], select[data-inv]').forEach(el => {
      const key = el.dataset.inv
      if (!el.value) return
      if (el.dataset.sub) {
        if (!invs[key]) invs[key] = {}
        if (!invs[key][el.dataset.sub]) invs[key][el.dataset.sub] = []
        invs[key][el.dataset.sub][parseInt(el.dataset.idx)] = el.value
      } else {
        if (!invs[key]) invs[key] = { items: [] }
        invs[key].items[parseInt(el.dataset.idx)] = el.value
      }
    })
    for (const [k, v] of Object.entries(invs)) {
      userValues['_inv_' + k] = v
    }

    // Notes
    fieldsEl.querySelectorAll('textarea[data-notes]').forEach(el => {
      if (el.value) userValues['_notes_' + el.dataset.notes] = el.value
    })

    // Skills
    const skillInputs = fieldsEl.querySelectorAll('input[data-skill]')
    if (skillInputs.length) {
      userValues._skills = []
      skillInputs.forEach(inp => userValues._skills.push(inp.value || ''))
    }

    // Checkboxes (saving throws, debilities, impacts)
    const checks = {}
    fieldsEl.querySelectorAll('input[data-check]').forEach(inp => {
      const key = inp.dataset.check
      if (!checks[key]) checks[key] = []
      if (inp.checked) checks[key].push(parseInt(inp.dataset.idx))
    })
    for (const [k, v] of Object.entries(checks)) {
      if (v.length) userValues['_checks_' + k] = v
    }

    // Assets
    const assets = {}
    fieldsEl.querySelectorAll('select[data-asset], input[data-asset]').forEach(el => {
      const key = el.dataset.asset
      if (!el.value) return
      if (!assets[key]) assets[key] = []
      assets[key][parseInt(el.dataset.idx)] = el.value
    })
    for (const [k, v] of Object.entries(assets)) {
      if (v.some(Boolean)) userValues['_assets_' + k] = v
    }

    // Progress tracks (vows, bonds)
    const progress = {}
    fieldsEl.querySelectorAll('[data-progress]').forEach(el => {
      const key = el.dataset.progress
      const track = parseInt(el.dataset.track)
      const prop = el.dataset.prop
      if (!el.value) return
      if (!progress[key]) progress[key] = {}
      if (!progress[key][track]) progress[key][track] = {}
      progress[key][track][prop] = el.value
    })
    for (const [k, v] of Object.entries(progress)) {
      userValues['_progress_' + k] = v
    }
  }

  // Event delegation on fields panel
  fieldsEl.addEventListener('input', () => { syncFieldsToValues(); generate() })
  fieldsEl.addEventListener('change', () => { syncFieldsToValues(); generate() })

  fieldsEl.addEventListener('click', e => {
    const rollBtn = e.target.closest('.chargen-roll')
    if (rollBtn) {
      const dice = rollBtn.dataset.dice
      const gen = rollBtn.dataset.gen
      const target = rollBtn.dataset.target
      const rng = createRng(Date.now() >>> 0)

      if (target && target.startsWith('track:')) {
        const trackName = target.slice(6)
        const input = fieldsEl.querySelector(`input[data-track="${trackName}"]`)
        if (input && dice) input.value = rollDiceExpression(dice, rng)
      } else if (dice) {
        const input = rollBtn.closest('.control-row')?.querySelector('input')
        if (input) input.value = rollDiceExpression(dice, rng)
      } else if (gen) {
        const input = rollBtn.closest('.control-row')?.querySelector('input')
        const value = input ? rerollTableValue(gen, rawTableData, resolvedTables, rng) : null
        if (value != null) input.value = value
      }
      syncFieldsToValues()
      generate()
    }

    const rollAll = e.target.closest('.chargen-roll-all')
    if (rollAll) {
      const rng = createRng(Date.now() >>> 0)
      const statInputs = fieldsEl.querySelectorAll('input[data-stat]')
      const section = chargenDef?.sections?.find(s => s.type === 'stats')
      if (section) {
        if (section.gen === 'assign' && section.genValues) {
          const shuffled = rng.shuffle([...section.genValues])
          statInputs.forEach((inp, i) => { inp.value = shuffled[i] || '' })
        } else {
          const stats = section.stats || []
          statInputs.forEach((inp, i) => {
            const gen = stats[i]?.gen
            inp.value = gen ? rollDiceExpression(gen, rng) : ''
          })
        }
      }
      syncFieldsToValues()
      generate()
    }

    const minus = e.target.closest('.chargen-stat-minus')
    if (minus) {
      const stat = minus.dataset.stat
      const track = minus.dataset.track
      const field = minus.dataset.field
      const input = stat !== undefined
        ? fieldsEl.querySelector(`input[data-stat="${stat}"]`)
        : track ? fieldsEl.querySelector(`input[data-track="${track}"]`)
        : field ? minus.parentElement.querySelector(`input[data-field="${field}"]`)
        : null
      if (input) {
        const val = parseInt(input.value) || 0
        const min = parseInt(input.dataset.min) || 0
        if (val > min) input.value = val - 1
      }
      syncFieldsToValues()
      generate()
    }

    const plus = e.target.closest('.chargen-stat-plus')
    if (plus) {
      const stat = plus.dataset.stat
      const track = plus.dataset.track
      const field = plus.dataset.field
      const input = stat !== undefined
        ? fieldsEl.querySelector(`input[data-stat="${stat}"]`)
        : track ? fieldsEl.querySelector(`input[data-track="${track}"]`)
        : field ? plus.parentElement.querySelector(`input[data-field="${field}"]`)
        : null
      if (input) {
        const val = parseInt(input.value) || 0
        const max = parseInt(input.dataset.max) || 30
        if (val < max) input.value = val + 1
      }
      syncFieldsToValues()
      generate()
    }
  })

  // Mode switching
  modeButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      modeButtons.forEach(b => b.classList.remove('chargen-btn--active'))
      btn.classList.add('chargen-btn--active')
      chargenState.mode = btn.dataset.mode
      seedGroup.style.display = chargenState.mode === 'seeded' ? '' : 'none'
      fieldsEl.style.display = chargenState.mode === 'create' ? '' : 'none'
      ioGroup.style.display = chargenState.mode === 'create' ? '' : 'none'
      if (chargenState.mode === 'create') {
        initCreateMode()
      } else {
        generate()
      }
    })
  })

  seedInput.addEventListener('change', () => {
    chargenState.seed = parseInt(seedInput.value) || 42
    if (chargenState.mode === 'seeded') generate()
  })

  reseedBtn.addEventListener('click', () => {
    chargenState.seed = Math.floor(Math.random() * 999999999)
    seedInput.value = chargenState.seed
    if (chargenState.mode === 'seeded') generate()
  })

  // The page on show, as SVG or as a PNG at A4 150 dpi
  const sheetFileName = (ext) => {
    const page = chargenState.pages.length > 1 ? `-p${chargenState.page + 1}` : ''
    return `${gameKey}-character${page}.${ext}`
  }
  saveSvgBtn.addEventListener('click', () => {
    const svg = chargenState.pages[chargenState.page]
    if (svg) downloadText(svg, 'image/svg+xml', sheetFileName('svg'))
  })
  savePngBtn.addEventListener('click', () => {
    const svg = chargenState.pages[chargenState.page]
    if (svg) downloadPng({ svg, width: 1240, height: 1754, scale: 1 }, sheetFileName('png'))
  })

  exportBtn.addEventListener('click', () => {
    if (!userValues || !Object.keys(userValues).length) return
    const data = { game: gameKey, version: 1, values: userValues }
    const json = JSON.stringify(data, null, 2)
    downloadText(json, 'application/json', `${gameKey}-character.json`)
  })

  importBtn.addEventListener('click', () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json'
    input.addEventListener('change', async () => {
      const file = input.files[0]
      if (!file) return
      try {
        const text = await file.text()
        const data = JSON.parse(text)
        if (data.values && typeof data.values === 'object') {
          userValues = data.values
          // Populate sidebar fields from imported values
          fieldsEl.querySelectorAll('input[data-field], select[data-field]').forEach(el => {
            if (userValues[el.dataset.field]) el.value = userValues[el.dataset.field]
          })
          fieldsEl.querySelectorAll('input[data-stat]').forEach((inp, i) => {
            if (userValues._stats?.[i]) inp.value = userValues._stats[i]
          })
          fieldsEl.querySelectorAll('input[data-track]').forEach(inp => {
            const val = userValues['_track_' + inp.dataset.track]
            if (val !== undefined) inp.value = val
          })
          fieldsEl.querySelectorAll('select[data-choice]').forEach(sel => {
            const val = userValues['_choice_' + sel.dataset.choice]
            if (val) sel.value = val
          })
          fieldsEl.querySelectorAll('textarea[data-notes]').forEach(el => {
            const val = userValues['_notes_' + el.dataset.notes]
            if (val) el.value = val
          })
          generate()
        }
      } catch (e) {
        console.error('Import failed:', e)
      }
    })
    input.click()
  })

  await generate()

  // The address may name the mode to open in (?mode=random or create), so a
  // link, or the Generate page's live example, shows a rolled character.
  const asked = new URLSearchParams(location.search).get('mode')
  const askedMode = asked === 'random' ? 'seeded' : asked
  const askedButton = [...modeButtons].find(btn => btn.dataset.mode === askedMode)
  if (askedButton && askedMode !== 'blank') askedButton.click()
}
