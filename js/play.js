import { renderFromEngine, attachPieceImages, fenToPosition } from '../packages/render/index.js'
import { getGameConfig, getAllGames, getRegisteredGames, HexSvg } from '../packages/hex-generators/index.js'
import { renderRpgProvider } from './rpg-provider.js'
import { renderChargenProvider } from './rpg-chargen.js'
import { loadRecolouredPieces, FEN4_OWNERS, RULES_BASE, RPG_TOOL_VARIANTS, loadGalleryIndex, getGalleryIndex } from './play-shared.js'
import { exportSvgFile, exportPngFile } from './svg-export.js'

let galleryIndex = null

async function renderFromResolved(resolved, container) {
  const topo = resolved.topology || {}
  if (topo.type === 'none' || !topo.type) {
    const meta = resolved.meta || {}
    container.innerHTML = `<div style="padding:20px;color:#aaa;text-align:center;font-family:system-ui"><p style="font-size:16px;margin-bottom:8px">${meta.label || 'Non-spatial game'}</p><p style="font-size:12px;color:#666">Category: ${meta.category || 'unknown'}</p></div>`
    return
  }
  const gallery = await loadGalleryIndex()
  const pieceResult = gallery ? attachPieceImages(resolved, gallery) : { images: {}, surfaceMap: {}, surface: null }
  let pieceImages = pieceResult.images || {}
  if (resolved._recolouredPieceImages) pieceImages = { ...pieceImages, ...resolved._recolouredPieceImages }
  const svg = renderFromEngine(resolved, {
    pieceImages,
    pieceSurfaceMap: pieceResult.surfaceMap || {},
    pieceSurface: pieceResult.surface || null,
  })
  if (!svg) { container.innerHTML = '<p style="color:#f44">Cannot determine board style</p>'; return }
  container.innerHTML = svg
  const render = resolved.render || {}
  return {
    position: {},
    pieceImages,
    rows: topo.rows,
    cols: topo.cols,
    parsedSetup: render._parsedSetup,
    boardData: resolved.content?.data,
    variant: resolved.content?.board,
    hexPosition: render._position,
    centreMarker: render.centreMarker || render._centreMarker,
    filledArms: render._filledArms || resolved.setup?.arms,
    layers: topo.layers || topo.boards ? {
      fens: Array.isArray(resolved.setup) ? resolved.setup : [],
      labels: topo.layer_labels || [],
    } : null,
  }
}
import { resolveVariantAsync } from '../packages/play/index.js'
import { loadBoardContent as loadContent } from './variant-frontmatter.js'

async function loadVariant({ familyPath, variantPath, basePath }) {
  const family = familyPath.split('/')[0]
  const slug = variantPath.match(/variants\/([^.]+)\.md$/)?.[1]
    || variantPath.match(/games\/([^/]+)\/standard\.md$/)?.[1]
    || 'standard'
  const resolved = await resolveVariantAsync(family, slug, basePath)
  if (!resolved) return { resolved: {}, errors: ['Failed to resolve variant'] }
  const contentBasePath = basePath + variantPath.replace(/\/[^/]+$/, '/')
  const final = await loadContent(resolved, contentBasePath)
  return { resolved: final, errors: [] }
}







// ─── APP STATE ──────────────────────────────────────────────────────────────

let state = readStateFromURL()

const boardDataCache = {}

function readStateFromURL() {
  const params = new URLSearchParams(window.location.search)
  return {
    game: params.get('game') || 'chess',
    variant: params.get('variant') || 'standard',
    handicap: parseInt(params.get('handicap')) || 0,
    seed: params.get('seed') || String(Math.floor(Math.random() * 9999999999)),
    // Unset means the generator's own first style, as embeds do.
    style: params.get('style') || '',
    players: parseInt(params.get('players')) || 0,
    size: parseInt(params.get('size')) || 0,
    layout: params.get('layout') || null,
  }
}

// A hex map game is drawn by a generator, not from a variant (engine#209).
// An RPG tool asked for by name is not, even where the RPG has a map too.
function isHexMap() {
  return Boolean(getGameConfig(state.game)) && !isRpgTool()
}

function isRpgTool() {
  return RPG_TOOL_VARIANTS.includes(state.variant)
}

const RPG_TOOL_TEXT = {
  'character-sheet': {
    label: 'Character generator',
    title: 'Character generator',
    lede: "Roll a character by the game's own procedure, or build one choice by choice, and export it.",
  },
  reference: {
    label: 'Reference and oracle tables',
    title: 'Reference and oracle tables',
    lede: "Search the game's reference and roll on its oracle and random tables.",
  },
}

// Show or hide a sidebar group. Groups start `hidden` in the markup.
function showGroup(id, on) {
  const el = document.getElementById(id)
  if (el) el.hidden = !on
}

function pushState() {
  const params = new URLSearchParams(isHexMap() ? { game: state.game } : { game: state.game, variant: state.variant })
  if (state.handicap) params.set('handicap', state.handicap)
  if (state.seed) params.set('seed', state.seed)
  if (state.style) params.set('style', state.style)
  if (state.players) params.set('players', state.players)
  if (state.size) params.set('size', state.size)
  if (state.layout) params.set('layout', state.layout)
  history.replaceState(null, '', '?' + params.toString())
}

let gamesIndex = {}
let manifestIndex = {}


async function init() {
  galleryIndex = await loadGalleryIndex()
  const manifest = await fetch(RULES_BASE + 'diagrams-manifest.json').then(r => r.json()).catch(e => { console.error('Manifest load failed:', e); return [] })
  const entries = Array.isArray(manifest) ? manifest : Object.entries(manifest).map(([k, v]) => ({ family: k.split('/')[0], variant: k.split('/')[1], ...v }))
  for (const entry of entries) {
    const family = entry.family
    const variant = entry.variant
    if (!family || !variant) continue
    if (!gamesIndex[family]) gamesIndex[family] = []
    gamesIndex[family].push(variant)
    manifestIndex[`${family}/${variant}`] = entry
  }
  if (isHexMap()) {
    populateHexGames()
    document.querySelector('.boards-hero .hero-title').textContent = 'Hex maps'
    document.querySelector('.boards-hero .hero-lede').textContent =
      'Generate a map for a hex map game. Choose the size, layout, players and tile style; a seed draws the same map again.'
  } else if (isRpgTool()) {
    // Only the RPGs, and only their tools: the board studio's list of every
    // family once sat here, and choosing chess drew a board nobody could play.
    for (const family of Object.keys(gamesIndex)) {
      gamesIndex[family] = gamesIndex[family].filter(v => RPG_TOOL_VARIANTS.includes(v))
      if (!gamesIndex[family].length) delete gamesIndex[family]
    }
    showRpgToolText()
    populateGames()
    populateVariants()
  } else {
    populateGames()
    populateVariants()
  }
  bindControls()
  render()
}

// The page's heading and the picker's labels name the RPG tool open.
function showRpgToolText() {
  const text = RPG_TOOL_TEXT[state.variant]
  document.querySelector('.boards-hero .hero-title').textContent = text.title
  document.querySelector('.boards-hero .hero-lede').textContent = text.lede
  const variantLabel = document.querySelector('#variant-group .control-label')
  if (variantLabel) variantLabel.firstChild.nodeValue = 'Tool '
  showGroup('coverage-info', false)
}

function populateGames() {
  const select = document.getElementById('game-select')
  select.innerHTML = ''
  const sorted = Object.keys(gamesIndex).sort()
  for (const id of sorted) {
    const opt = document.createElement('option')
    opt.value = id
    const entry = manifestIndex[`${id}/${gamesIndex[id][0]}`]
    opt.textContent = (isRpgTool() && entry && entry.familyTitle) || id.replace(/-/g, ' ')
    select.appendChild(opt)
  }
  if (isRpgTool()) {
    [...select.options].sort((a, b) => a.textContent.localeCompare(b.textContent)).forEach(o => select.appendChild(o))
  }
  select.value = state.game
}

// The hex map page offers the hex map games, by the names their generators
// give them; there is no variant to pick.
function populateHexGames() {
  const select = document.getElementById('game-select')
  const games = getAllGames()
  select.innerHTML = Object.keys(games)
    .sort((a, b) => (games[a].label || a).localeCompare(games[b].label || b))
    .map(key => `<option value="${key}">${games[key].label || key}</option>`)
    .join('')
  select.value = state.game
  showGroup('variant-group', false)
}

function populateVariants() {
  const select = document.getElementById('variant-select')
  select.innerHTML = ''
  const variants = gamesIndex[state.game]
  if (!variants) return
  for (const id of variants) {
    const opt = document.createElement('option')
    opt.value = id
    opt.textContent = (RPG_TOOL_TEXT[id] && RPG_TOOL_TEXT[id].label) || id.replace(/-/g, ' ')
    select.appendChild(opt)
  }
  select.value = state.variant
  updateCoverage()
}

function updateCoverage() {
  const variants = gamesIndex[state.game]
  if (!variants || isRpgTool()) return
  const el = document.getElementById('coverage-info')
  if (el) el.textContent = `${variants.length} variants`
}

function bindControls() {

  document.getElementById('game-select').addEventListener('change', e => {
    state.game = e.target.value
    if (isHexMap()) {
      // A new map: what suited the last game's generator may not suit this one.
      Object.assign(state, { size: 0, layout: null, players: 0, style: '' })
      pushState()
      render()
      return
    }
    const variants = gamesIndex[state.game]
    // Another RPG keeps the tool in use, where it has one.
    state.variant = variants && variants.includes(state.variant) ? state.variant : (variants ? variants[0] : '')
    populateVariants()
    pushState()
    render()
  })
  document.getElementById('variant-select').addEventListener('change', e => {
    state.variant = e.target.value
    if (isRpgTool()) showRpgToolText()
    pushState()
    render()
  })
  document.getElementById('handicap-select').addEventListener('change', e => {
    state.handicap = parseInt(e.target.value) || 0
    pushState()
    render()
  })
  document.getElementById('hex-style-select').addEventListener('change', e => {
    state.style = e.target.value
    pushState()
    render()
  })
  document.getElementById('hex-size-select').addEventListener('change', e => {
    state.size = parseInt(e.target.value) || 0
    state.players = 0
    pushState()
    render()
  })
  document.getElementById('hex-layout-select').addEventListener('change', e => {
    state.layout = e.target.value || null
    state.players = 0
    pushState()
    render()
  })
  document.getElementById('hex-players-select').addEventListener('change', e => {
    state.players = parseInt(e.target.value) || 0
    pushState()
    render()
  })
  let seedTimer = null
  document.getElementById('hex-seed-input').addEventListener('input', e => {
    clearTimeout(seedTimer)
    seedTimer = setTimeout(() => {
      state.seed = e.target.value || String(Math.floor(Math.random() * 9999999999))
      pushState()
      render()
    }, 300)
  })
  document.getElementById('hex-reseed-btn').addEventListener('click', () => {
    state.seed = String(Math.floor(Math.random() * 9999999999))
    document.getElementById('hex-seed-input').value = state.seed
    pushState()
    render()
  })
  window.addEventListener('resize', () => requestAnimationFrame(fitToView))

  document.getElementById('bar-svg-btn').addEventListener('click', exportSvg)
  document.getElementById('bar-png-btn').addEventListener('click', exportPng)
}

function exportSvg() {
  exportSvgFile(document.getElementById('board-svg').querySelector('svg'), `${state.game}-${state.variant}.svg`)
}

function exportPng() {
  exportPngFile(document.getElementById('board-svg').querySelector('svg'), `${state.game}-${state.variant}.png`)
}

function applyHandicapStones(fen, positions, rows, cols) {
  const board = Array.from({ length: rows }, () => Array(cols).fill(null))
  for (const pos of positions) {
    const [r, c] = pos.split(',').map(Number)
    if (r >= 0 && r < rows && c >= 0 && c < cols) board[r][c] = 'b'
  }
  const fenRows = []
  for (let r = 0; r < rows; r++) {
    let row = ''
    let empty = 0
    for (let c = 0; c < cols; c++) {
      if (board[r][c]) {
        if (empty > 0) { row += empty; empty = 0 }
        row += board[r][c]
      } else {
        empty++
      }
    }
    if (empty > 0) row += empty
    fenRows.push(row)
  }
  return fenRows.join('/')
}

function parsePlayerCounts(str) {
  if (!str) return [2, 3, 4]
  const s = String(str).replace(/[–—]/g, '-')
  const range = s.match(/(\d+)\s*-\s*(\d+)/)
  if (range) {
    const min = parseInt(range[1]), max = parseInt(range[2])
    return Array.from({ length: max - min + 1 }, (_, i) => min + i)
  }
  const single = parseInt(s)
  if (!isNaN(single)) return [single]
  return [2, 3, 4]
}

function resetSidebarControls() {
  for (const id of ['handicap-group', 'hex-style-group', 'hex-size-group', 'hex-layout-group', 'hex-players-group', 'hex-seed-group', 'chargen-group']) {
    showGroup(id, false)
  }
}

const PLAYABLE_GAMES = new Set(['chess', 'go', 'draughts', 'xiangqi', 'shogi'])
const FAMILY_PLAY_GAMES = new Set(['go', 'draughts', 'xiangqi', 'shogi'])

function updatePlayButton() {
  const group = document.getElementById('play-interactive-group')
  const btn = document.getElementById('play-interactive-btn')
  if (!group || !btn) return
  if (PLAYABLE_GAMES.has(state.game)) {
    group.hidden = false
    if (FAMILY_PLAY_GAMES.has(state.game)) {
      const params = new URLSearchParams({ family: state.game, variant: state.variant })
      btn.href = '?' + params.toString()
    } else {
      const params = new URLSearchParams({ mode: 'play', game: state.game, variant: state.variant })
      btn.href = '?' + params.toString()
    }
  } else {
    group.hidden = true
  }
}

// The rules entry for a hex map game, whose family may be named differently
// from its generator (talisman-worlds draws with `talisman`).
function hexMapEntry() {
  return Object.values(manifestIndex).find(e => e.generator === state.game) || { generator: state.game, reason: 'hex-generator' }
}

async function render() {
  if (isHexMap()) {
    resetSidebarControls()
    updatePlayButton()
    renderHexGenerator(hexMapEntry())
    updateRulesLink()
    return
  }
  if (!state.game || !state.variant) return
  resetSidebarControls()
  updatePlayButton()

  const entry = manifestIndex[`${state.game}/${state.variant}`]

  if (entry && entry.reason === 'component-game') {
    renderComponentGameFromFrontmatter(entry)
    updateRulesLink()
    return
  }

  if (entry && entry.reason === 'hex-generator') {
    renderHexGenerator(entry)
    updateRulesLink()
    return
  }

  if (entry && entry.reason === 'rpg-provider') {
    await renderRpgProvider(state.game)
    updateRulesLink()
    return
  }

  if (entry && entry.reason === 'rpg-chargen') {
    await renderChargenProvider(state.game)
    updateRulesLink()
    return
  }

  if (entry && entry.handicaps) {
    const hGroup = document.getElementById('handicap-group')
    const hSelect = document.getElementById('handicap-select')
    hGroup.hidden = false
    const range = entry.handicaps.range || []
    hSelect.innerHTML = '<option value="0">None</option>' + range.map(n => `<option value="${n}"${n === state.handicap ? ' selected' : ''}>${n} stones</option>`).join('')
  }

  const basePath = RULES_BASE + 'games/'
  const familyPath = state.game + '/content/rulebook.md'
  const variantPath = state.game + '/content/variants/' + state.variant + '.md'

  try {
    const { resolved, errors } = await loadVariant({ familyPath, variantPath, basePath })
    if (errors && errors.length > 0) {
      showSvg('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="80"><text x="200" y="40" text-anchor="middle" font-size="12" fill="#f44">' + errors.join('; ') + '</text></svg>')
      return
    }

    if (state.handicap > 0 && entry && entry.handicaps) {
      const positions = entry.handicaps.positions || []
      const stones = positions.slice(0, state.handicap)
      const rows = resolved.topology?.rows || 19
      const cols = resolved.topology?.cols || 19
      resolved.setup = applyHandicapStones(resolved.setup || '', stones, rows, cols)
    }

    const target = document.getElementById('board-svg')
    if (resolved.players && resolved.players.length > 2 && resolved.pieces?.set) {
      const coloured = await loadRecolouredPieces(resolved.pieces.set, galleryIndex)
      if (coloured) resolved._recolouredPieceImages = coloured
    }
    const opts = await renderFromResolved(resolved, target)
    target.classList.add('active')
    document.getElementById('board-empty').style.display = 'none'
    if (opts) {
      if (opts.layers && opts.layers.fens) {
        opts.layerPositions = opts.layers.fens.map(fen =>
          fenToPosition(fen, opts.rows || 8, opts.cols || 8)
        )
      }
      bindBoardHover(opts)
    }
    const topo = resolved.topology || {}
    const rend = resolved.render || {}
    showInfo({
      boardStyle: rend.cellColor || topo.type,
      rows: topo.rows, cols: topo.cols, rings: topo.radius,
      pieceSet: resolved.pieces?.set,
      setup: resolved.setup,
      variantDesc: resolved.meta?.label,
    })
    requestAnimationFrame(fitToView)
    updateRulesLink()
  } catch (e) {
    showSvg('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="80"><text x="200" y="40" text-anchor="middle" font-size="12" fill="#f44">' + e.message + '</text></svg>')
  }
}

/**
 * Clamp a requested tile style to one the generator actually offers.
 *
 * The style survives a game switch, arrives as a URL parameter and arrives by
 * postMessage, so it routinely names a style the current generator has never
 * heard of. getImages() falls back to its first folder in that case, which
 * renders the wrong artwork under the right label rather than failing.
 */
function resolveHexStyle(gameConfig, requested) {
  const styles = gameConfig.styles || []
  if (!styles.length) return 'classic'
  return styles.includes(requested) ? requested : styles[0]
}

/**
 * Resolve tile artwork for a hex map.
 *
 * Generators expose art two ways: getImages(style) returns a terrain-type map,
 * and some generators instead assign hex.imagePath during generate(). Nothing
 * called getImages, so terrain-mapped styles (nukes, talisman, colony) rendered
 * as flat colour whatever style was asked for.
 *
 * Classic is the flat-colour style and must suppress both sources, including
 * for generators such as twilight that assign imagePath unconditionally and so
 * could never be shown flat.
 */
function hexImageOpts(gameConfig, hexes, style) {
  if (style === 'classic') return { images: null, imageMode: 'none' }
  const images = gameConfig.getImages ? gameConfig.getImages(style) : null
  const hasPerHex = hexes.some(h => h.imagePath)
  if (!images && !hasPerHex) return { images: null, imageMode: 'none' }
  return { images, imageMode: 'link' }
}

// A generator whose tables come from elsewhere (the Mausritter hexcrawl reads
// them from the rules) draws its blank map first, loads, and draws again;
// after a failed load it draws once more to say so, and does not retry. The
// rules are the ones this page reads everywhere else: the published site in
// production, the checkout beside the engine off it.
const hexLoadsPending = new WeakSet()
function whenHexDataLoaded(gameConfig, redraw) {
  if (!gameConfig.load || gameConfig.isLoaded() || (gameConfig.loadError && gameConfig.loadError())) return
  if (hexLoadsPending.has(gameConfig)) return
  hexLoadsPending.add(gameConfig)
  const done = () => { hexLoadsPending.delete(gameConfig); redraw() }
  gameConfig.load({ rulesBase: RULES_BASE }).then(done, done)
}

function renderHexGenerator(entry) {
  const gameKey = entry.generator || entry.family
  const gameConfig = getGameConfig(gameKey)
  if (!gameConfig) {
    showSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="80"><text x="200" y="40" text-anchor="middle" font-size="12" fill="#f44">Unknown hex generator: ${gameKey}</text></svg>`)
    return
  }
  whenHexDataLoaded(gameConfig, () => renderHexGenerator(entry))

  const sizes = gameConfig.sizes || []
  const size = sizes.some(s => s.value === state.size) ? state.size : (entry.generatorSize || gameConfig.defaultSize || 5)
  const layouts = gameConfig.layouts || []
  const layout = layouts.some(l => l.value === state.layout) ? state.layout : (gameConfig.defaultLayout || null)
  const manifestCounts = parsePlayerCounts(entry.players)
  const defaultPlayers = gameConfig.defaultPlayers || (manifestCounts.length ? manifestCounts[0] : 2)
  const players = state.players || defaultPlayers
  const seed = state.seed
  // Fourth argument is the layout, not an RNG; generators seed themselves.
  const result = gameConfig.generate(size, players, seed, layout)
  const hexes = result.hexes || result
  const annotations = result.annotations || null
  const style = resolveHexStyle(gameConfig, state.style)

  const colors = gameConfig.getColors ? gameConfig.getColors(style) : {}
  const { images, imageMode } = hexImageOpts(gameConfig, hexes, style)

  const svgOpts = {
    size: 30,
    orientation: gameConfig.orientation || 'pointy',
    bgColor: '#1a1a2e',
    colors,
    images,
    imageMode,
  }

  const svg = annotations
    ? HexSvg.toAnnotatedSVG(hexes, annotations, svgOpts)
    : HexSvg.toSVG(hexes, svgOpts)

  showSvg(svg)
  bindHexHover(gameConfig)
  showInfo({ hexGame: gameKey, hexCount: hexes.length, seed, players, attribution: gameConfig.attribution })
  requestAnimationFrame(fitToView)

  const playerSelect = document.getElementById('hex-players-select')
  const playerGroup = document.getElementById('hex-players-group')
  // A generator that declares no players (defaultPlayers: 0, no counts) has
  // no players to choose.
  const pCounts = gameConfig.playerCounts
    ? gameConfig.playerCounts(size, layout)
    : gameConfig.defaultPlayers === 0 ? [] : parsePlayerCounts(entry.players)
  if (pCounts && pCounts.length > 1) {
    playerSelect.innerHTML = pCounts.map(n => `<option value="${n}"${n === players ? ' selected' : ''}>${n} players</option>`).join('')
    playerGroup.hidden = false
  } else {
    playerGroup.hidden = true
  }
  populateOptionSelect('hex-size', sizes, size)
  populateOptionSelect('hex-layout', layouts, layout)
  populateStyleSelect(gameConfig, style)
  showGroup('hex-seed-group', true)
  document.getElementById('hex-seed-input').value = seed
}

// A generator's own list of choices (`sizes`, `layouts`), shown only when
// there is more than one to choose between.
function populateOptionSelect(prefix, options, current) {
  const select = document.getElementById(`${prefix}-select`)
  select.innerHTML = options
    .map(o => `<option value="${o.value}"${o.value === current ? ' selected' : ''}>${o.label}</option>`)
    .join('')
  showGroup(`${prefix}-group`, options.length > 1)
}

function populateStyleSelect(gameConfig, current) {
  const group = document.getElementById('hex-style-group')
  const select = document.getElementById('hex-style-select')
  const styles = gameConfig.styles
  if (!styles || !styles.length) {
    group.hidden = true
    return
  }
  // Driven by the generator rather than fixed markup, which offered every game
  // the same three styles and left 'realistic' unreachable.
  const labels = { classic: 'Classic (flat colour)', artistic: 'Artistic', kenney: 'Kenney', realistic: 'Realistic' }
  select.innerHTML = styles
    .map(st => `<option value="${st}"${st === current ? ' selected' : ''}>${labels[st] || st}</option>`)
    .join('')
  group.hidden = false
}

async function renderComponentGameFromFrontmatter(entry) {
  const basePath = RULES_BASE + 'games/'
  const familyPath = state.game + '/content/rulebook.md'
  const variantPath = state.game + '/content/games/' + state.variant + '/standard.md'

  showGroup('hex-seed-group', true)

  try {
    const { resolved, errors } = await loadVariant({ familyPath, variantPath, basePath })
    if (errors && errors.length > 0) {
      showSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="80"><text x="200" y="40" text-anchor="middle" font-size="12" fill="#f44">${errors.join('; ')}</text></svg>`)
      return
    }

    resolved.setup = { seed: state.seed || 42 }

    const target = document.getElementById('board-svg')
    await renderFromResolved(resolved, target)
    target.classList.add('active')
    document.getElementById('board-empty').style.display = 'none'
    bindDeckHover()
    const deal = resolved.deal || {}
    showInfo({
      deckType: resolved.components?.deck?.type || entry.deckType,
      gameKey: state.variant,
      seed: state.seed,
      players: deal.defaultPlayers || 4,
      cardsPerHand: deal.perPlayer === 'all' ? '(all)' : (deal.perPlayer || 0),
      community: deal.community || 0,
      drawPile: '',
      label: entry.variantTitle,
    })
    requestAnimationFrame(fitToView)
  } catch (e) {
    showSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="100"><rect width="600" height="100" fill="#1a1a2e" rx="8"/><text x="300" y="35" text-anchor="middle" font-size="13" fill="#f44" font-family="system-ui">New pipeline failed: ${e.message}</text><text x="300" y="60" text-anchor="middle" font-size="11" fill="#888" font-family="system-ui">${state.game}/${state.variant}</text></svg>`)
    console.error('tableau pipeline error:', e)
  }
}

function updateRulesLink() {
  const link = document.getElementById('rules-link-btn')
  if (!link) return
  const entry = isHexMap() ? hexMapEntry() : manifestIndex[`${state.game}/${state.variant}`]
  if (entry && entry.rulesUrl) {
    link.href = 'https://rules.moddable.games/' + entry.rulesUrl
    link.style.display = ''
  } else if (isHexMap()) {
    // Twilight and Colony have no rulebook of ours to link to.
    link.style.display = 'none'
  } else {
    link.href = `https://rules.moddable.games/${state.game}/variants/${state.variant}/`
    link.style.display = ''
  }
}

function bindDeckHover() {
  const infoText = document.getElementById('info-text')
  const svgContainer = document.getElementById('board-svg')
  infoText.textContent = 'Hover over a card or zone'

  svgContainer.addEventListener('mouseover', e => {
    const card = e.target.closest('[data-card]')
    const zone = e.target.closest('[data-zone]')
    if (card && zone) {
      infoText.textContent = `${card.dataset.card} · ${zone.dataset.zone}`
    } else if (card) {
      infoText.textContent = card.dataset.card
    } else if (zone) {
      infoText.textContent = zone.dataset.zone
    }
  })

  svgContainer.addEventListener('mouseleave', () => {
    infoText.textContent = 'Hover over a card or zone'
  })
}

function showSvg(svg) {
  const container = document.getElementById('board-svg')
  const empty = document.getElementById('board-empty')
  container.innerHTML = svg
  container.classList.add('active')
  empty.style.display = 'none'
}

function bindBoardHover(config) {
  const infoText = document.getElementById('info-text')
  const svgContainer = document.getElementById('board-svg')
  infoText.textContent = 'Hover over a cell'

  const position = config.position || config.hexPosition || {}
  const parsedSetup = config.parsedSetup || null
  const PIECE_NAMES = {
    K: 'King', Q: 'Queen', R: 'Rook', B: 'Bishop', N: 'Knight', P: 'Pawn',
    k: 'King', q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight', p: 'Pawn',
    A: 'Archbishop', a: 'Archbishop', C: 'Chancellor', c: 'Chancellor',
    D: 'Dabbaba', d: 'Dabbaba', E: 'Elephant', e: 'Elephant',
    F: 'Ferz', f: 'Ferz', G: 'Gold', g: 'Gold',
    H: 'Horse', h: 'Horse', I: 'Immobiliser', i: 'Immobiliser',
    J: 'Giraffe', j: 'Giraffe', L: 'Lance', l: 'Lance',
    M: 'Amazon', m: 'Amazon', O: 'Ogre', o: 'Ogre',
    S: 'Silver', s: 'Silver', T: 'Tower', t: 'Tower',
    U: 'Unicorn', u: 'Unicorn', V: 'Eagle', v: 'Eagle',
    W: 'War Machine', w: 'War Machine', Y: 'Wyvern', y: 'Wyvern',
    Z: 'Zebra', z: 'Zebra',
    man: 'Man', king: 'King', stone: 'Stone', piece: 'Disc',
  }

  const pieceNameOverrides = config.pieceNames || {}
  const centreMarker = config.centreMarker || null
  const nodeNames = config.nodeNames || null

  const layerLabels = config.layers && config.layers.labels || null

  svgContainer.addEventListener('mouseover', e => {
    const cell = e.target.closest('.board-cell')
    if (!cell) return
    const sq = cell.dataset.sq
    const type = cell.dataset.type || ''
    const layerGroup = cell.closest('[data-layer]')
    const layer = layerGroup ? layerGroup.dataset.layer : cell.dataset.layer
    let text = sq
    if (layer !== undefined && layerLabels) {
      text += ` · ${layerLabels[parseInt(layer)]}`
    }
    const overlayInfo = config._overlaySquares?.[sq]
    if (centreMarker && sq === '0,0') text += ' [Throne]'
    else if (overlayInfo) text += ` [${overlayInfo}]`
    else if (type && type !== 'floor' && !(nodeNames && nodeNames[sq])) text += ` [${type}]`
    if (nodeNames && nodeNames[sq]) text += ` — ${nodeNames[sq]}`
    const layerPositions = config.layerPositions || null
    const piece = (layer !== undefined && layerPositions) ? layerPositions[parseInt(layer)]?.[sq] : position[sq]
    if (piece) {
      const p = typeof piece === 'object' ? piece : { type: String(piece) }
      const fen4Prefix = p.type.length === 2 && FEN4_OWNERS[p.type[0]]
      const name = pieceNameOverrides[p.type] || pieceNameOverrides[p.type.toUpperCase()] || (fen4Prefix ? PIECE_NAMES[p.type[1]] : PIECE_NAMES[p.type]) || p.type
      if (p.color) {
        text += ` — ${p.color} ${name}`
      } else if (fen4Prefix) {
        const ownerName = FEN4_OWNERS[p.type[0]]
        text += ` — ${ownerName.charAt(0).toUpperCase() + ownerName.slice(1)} ${name}`
      } else if (p.type !== p.type.toLowerCase()) {
        const upperOwner = state.game === 'xiangqi' ? 'Red' : 'White'
        text += ` — ${upperOwner} ${name}`
      } else if (p.type !== p.type.toUpperCase()) {
        const lowerOwner = state.game === 'xiangqi' ? 'Black' : 'Black'
        text += ` — ${lowerOwner} ${name}`
      } else {
        text += ` — ${name}`
      }
    }
    if (sq.startsWith('h') && type.startsWith('arm-')) {
      const arm = cell.dataset.arm || type.slice(4)
      const armNames = { N: 'North', NE: 'North-East', SE: 'South-East', S: 'South', SW: 'South-West', NW: 'North-West' }
      const armOrder = ['N', 'NE', 'SE', 'S', 'SW', 'NW']
      const armPlayerColors = ['Red', 'Blue', 'Green', 'Black', 'Purple', 'Brown']
      text = `${sq} — ${armNames[arm] || arm} arm`
      const filledArms = config.filledArms || []
      if (filledArms.includes(arm)) {
        const playerIdx = armOrder.indexOf(arm)
        text += ` — ${armPlayerColors[playerIdx]} player`
      }
    } else if (sq.startsWith('h') && type === 'centre') {
      text = `${sq} — centre (empty)`
    }
    if (parsedSetup && sq.startsWith('pit-')) {
      const idx = parseInt(sq.slice(4), 10)
      const count = parsedSetup.pits ? (parsedSetup.pits[idx] || 0) : 0
      text = `Pit ${idx + 1} — ${count} seed${count !== 1 ? 's' : ''}`
    } else if (parsedSetup && sq.startsWith('store-')) {
      const idx = parseInt(sq.slice(6), 10)
      const count = parsedSetup.stores ? (parsedSetup.stores[idx] || 0) : 0
      text = `Store ${idx + 1} — ${count} seed${count !== 1 ? 's' : ''}`
    } else if (parsedSetup && sq.startsWith('point-')) {
      const idx = parseInt(sq.slice(6), 10) - 1
      const dark = parsedSetup.dark ? (parsedSetup.dark[idx] || 0) : 0
      const light = parsedSetup.light ? (parsedSetup.light[idx] || 0) : 0
      text = `Point ${idx + 1}`
      if (dark > 0) text += ` — ${dark} dark`
      if (light > 0) text += ` — ${light} light`
      if (!dark && !light) text += ' — empty'
    } else if (sq.startsWith('pos-') && config.boardData) {
      const posStr = sq.slice(4)
      const suffix = posStr.match(/[ab]$/)
      const posNum = parseInt(posStr, 10)
      const variant = config.variant || '1904-patent'
      const board = config.boardData.boards[variant]
      if (board) {
        const space = board.spaces.find(s => s.pos === posNum)
        if (space && suffix && suffix[0] === 'b' && space.split) {
          const sp = space.split
          text = `#${space.pos}b ${sp.name} [${sp.type}]`
          if (sp.tax) text += ` — Tax $${sp.tax}`
          if (sp.rent) text += ` — Rent $${sp.rent}`
          if (sp.price) text += ` — Price $${sp.price}`
          if (sp.notes) text += ` — ${sp.notes}`
        } else if (space) {
          const id = suffix ? `${space.pos}${suffix[0]}` : `${space.pos}`
          text = `#${id} ${space.name} [${space.type}]`
          if (space.rent) text += ` — Rent $${space.rent}`
          if (space.price) text += ` — Price $${space.price}`
          if (space.tax) text += ` — Tax $${space.tax}`
          if (space.fare) text += ` — Fare $${space.fare}`
          if (space.fee) text += ` — Fee $${space.fee}`
          if (space.receive) text += ` — Receive $${space.receive}`
          if (space.notes) text += ` — ${space.notes}`
        }
      }
    } else if (sq.startsWith('inner-') && config.boardData) {
      const idx = parseInt(sq.slice(6), 10) - 1
      const variant = config.variant || '1904-patent'
      const board = config.boardData.boards[variant]
      if (board && board.naturalOpportunities && board.naturalOpportunities[idx]) {
        const no = board.naturalOpportunities[idx]
        text = `${no.name} — Wages $${no.wages}, Rent $${no.rent}, Re-entry: ${no.reentryName} (#${no.reentry})`
      } else if (board && board.innerSpaces && board.innerSpaces[idx]) {
        const is = board.innerSpaces[idx]
        text = `Inner: ${is.name} [${is.type}]`
        if (is.fare) text += ` — Fare $${is.fare}`
        if (is.notes) text += ` — ${is.notes}`
      }
    }
    if (text.length > 90) text = text.slice(0, 87) + '...'
    infoText.textContent = text
  })

  svgContainer.addEventListener('mouseleave', () => {
    infoText.textContent = 'Hover over a cell'
  })
}

function bindHexHover(gameConfig) {
  const infoText = document.getElementById('info-text')
  const svgContainer = document.getElementById('board-svg')
  infoText.textContent = 'Hover over a hex'

  const descs = gameConfig.getDescriptions ? gameConfig.getDescriptions() : null

  svgContainer.addEventListener('mouseover', e => {
    const poly = e.target.closest('.hex-cell')
    if (!poly) return
    const id = poly.dataset.id || ''
    const type = poly.dataset.type || ''
    const name = poly.dataset.name || ''
    const q = poly.dataset.q
    const r = poly.dataset.r

    let text = id ? `${id} (${q},${r})` : `(${q},${r})`
    if (name) {
      text += ` — ${name}`
    } else if (descs && descs[type]) {
      text += ` — ${descs[type].name}`
      if (descs[type].desc) text += `: ${descs[type].desc}`
    } else if (type) {
      text += ` — ${type}`
    }
    infoText.textContent = text
    // The line truncates to keep the map in place; the whole text is its tooltip.
    infoText.title = text
  })

  svgContainer.addEventListener('mouseleave', () => {
    infoText.textContent = 'Hover over a hex'
    infoText.title = ''
  })
}

function showInfo(cfg) {
  const info = document.getElementById('derived-info')
  const variants = gamesIndex[state.game]
  const rows = []
  const mode = cfg.static ? 'static' : 'dynamic'
  rows.push(`<div class="info-row"><span class="info-label">Render</span><span class="info-value info-badge info-badge--${mode}">${mode}</span></div>`)
  if (cfg.hexGame) {
    rows.push(`<div class="info-row"><span class="info-label">Generator</span><span class="info-value">${cfg.hexGame}</span></div>`)
    rows.push(`<div class="info-row"><span class="info-label">Hexes</span><span class="info-value">${cfg.hexCount}</span></div>`)
    if (cfg.attribution) rows.push(`<div class="info-row info-row--block"><span class="info-label">Source</span><span class="info-value">${cfg.attribution}</span></div>`)
  } else {
    if (cfg.boardStyle) rows.push(`<div class="info-row"><span class="info-label">Board</span><span class="info-value">${cfg.boardStyle}</span></div>`)
    if (cfg.rows) rows.push(`<div class="info-row"><span class="info-label">Size</span><span class="info-value">${cfg.rows}×${cfg.cols}</span></div>`)
    if (cfg.rings) rows.push(`<div class="info-row"><span class="info-label">Rings</span><span class="info-value">${cfg.rings}</span></div>`)
    const displayPieceSet = cfg.pieceSetOverride || cfg.pieceSet4 || (cfg.pieceSet)
    if (displayPieceSet) rows.push(`<div class="info-row"><span class="info-label">Pieces</span><span class="info-value">${displayPieceSet}</span></div>`)
    if (cfg.fen) rows.push(`<div class="info-row info-row--block"><span class="info-label">Setup</span><span class="info-value info-value--fen">${cfg.fen}</span></div>`)
    else if (cfg.setup) rows.push(`<div class="info-row info-row--block"><span class="info-label">Setup</span><span class="info-value info-value--fen">${cfg.setup}</span></div>`)
    else if (cfg.draughtsSetup) rows.push(`<div class="info-row"><span class="info-label">Setup</span><span class="info-value">${cfg.draughtsSetup.rows} rows each side</span></div>`)
    else if (cfg.fanoronaSetup) rows.push(`<div class="info-row"><span class="info-label">Setup</span><span class="info-value">Standard (22 each)</span></div>`)
    else if (cfg.goHandicap) rows.push(`<div class="info-row"><span class="info-label">Setup</span><span class="info-value">${cfg.goHandicap} handicap stones</span></div>`)
    else if (cfg.asaltoNotation) rows.push(`<div class="info-row info-row--block"><span class="info-label">Setup</span><span class="info-value info-value--fen">${cfg.asaltoNotation}</span></div>`)
    else if (cfg.svgPath) rows.push(`<div class="info-row info-row--block"><span class="info-label">Source</span><span class="info-value info-value--fen">${cfg.svgPath}</span></div>`)
    else if (!cfg.position && !cfg.static) rows.push(`<div class="info-row"><span class="info-label">Setup</span><span class="info-value">Empty board</span></div>`)
    if (cfg.fen || cfg.setup) rows.push(`<div class="info-row"><span class="info-label">Notation</span><span class="info-value">FEN</span></div>`)
    else if (cfg.asaltoNotation) rows.push(`<div class="info-row"><span class="info-label">Notation</span><span class="info-value">Node map</span></div>`)
  }
  if (cfg.deckType) {
    rows.push(`<div class="info-row"><span class="info-label">Deck</span><span class="info-value">${cfg.deckType}</span></div>`)
    rows.push(`<div class="info-row"><span class="info-label">Players</span><span class="info-value">${cfg.players}</span></div>`)
    rows.push(`<div class="info-row"><span class="info-label">Per hand</span><span class="info-value">${cfg.cardsPerHand}</span></div>`)
    if (cfg.community) rows.push(`<div class="info-row"><span class="info-label">Community</span><span class="info-value">${cfg.community}</span></div>`)
    if (cfg.drawPile) rows.push(`<div class="info-row"><span class="info-label">Draw pile</span><span class="info-value">${cfg.drawPile}</span></div>`)
    rows.push(`<div class="info-row"><span class="info-label">Seed</span><span class="info-value">${cfg.seed}</span></div>`)
    if (cfg.deckNotation) rows.push(`<div class="info-row info-row--block"><span class="info-label">State</span><span class="info-value info-value--fen">${cfg.deckNotation}</span></div>`)
  }
  if (cfg.setupDesc) rows.push(`<div class="info-row info-row--block"><span class="info-label">Position</span><span class="info-value">${cfg.setupDesc}</span></div>`)
  if (cfg.variantDesc) rows.push(`<div class="info-row info-row--block"><span class="info-label">Variant</span><span class="info-value">${cfg.variantDesc}</span></div>`)
  info.innerHTML = rows.join('')
}

function fitToView() {
  const svg = document.querySelector('#board-svg svg')
  if (!svg) return
  svg.style.transform = ''
  svg.style.width = '100%'
  svg.style.height = 'auto'
  svg.style.maxHeight = 'calc(100vh - 200px)'
  svg.style.objectFit = 'contain'
  svg.style.display = 'block'
  svg.style.margin = '0 auto'
}

// --- Hex Embed Mode ---
const _embedParams = new URLSearchParams(location.search)
const _hexEmbed = _embedParams.has('embed') && getRegisteredGames().includes(_embedParams.get('game')) &&
  !RPG_TOOL_VARIANTS.includes(_embedParams.get('variant'))

if (_hexEmbed) {
  (async () => {
    document.querySelectorAll('.boards-hero, .site-header, .site-footer, footer, .boards-sidebar, .sidebar, .hex-info-bar, .canvas-empty, #board-empty').forEach(el => el.style.display = 'none')
    const app = document.querySelector('.boards-app')
    if (app) { app.style.padding = '0'; app.style.gap = '0'; app.style.gridTemplateColumns = '1fr' }
    document.body.style.margin = '0'
    document.body.style.padding = '0'
    document.body.style.overflow = 'hidden'
    document.body.style.background = _embedParams.get('bg') ? '#' + _embedParams.get('bg') : 'transparent'
    document.documentElement.style.background = document.body.style.background

    const boardEl = document.getElementById('board-svg')
    if (boardEl) {
      boardEl.style.width = '100%'
      boardEl.style.height = '100vh'
      boardEl.style.display = 'flex'
      boardEl.style.alignItems = 'center'
      boardEl.style.justifyContent = 'center'
      boardEl.style.padding = '0'
      boardEl.style.background = 'transparent'
      boardEl.classList.add('active')
    }

    let hexGame = _embedParams.get('game')
    let hexStyle = _embedParams.get('style') || 'artistic'
    let hexSize = parseInt(_embedParams.get('size')) || 0
    let hexPlayers = parseInt(_embedParams.get('players')) || 0
    let hexSeed = _embedParams.get('seed') || String(Math.floor(Math.random() * 9999999999))
    let hexLayout = _embedParams.get('layout') || null
    let lastHexes = null

    function renderHexEmbed() {
      const gameConfig = getGameConfig(hexGame)
      if (!gameConfig) return
      whenHexDataLoaded(gameConfig, renderHexEmbed)
      const size = hexSize || gameConfig.defaultSize || 5
      const players = hexPlayers || gameConfig.defaultPlayers || 2
      // Fourth argument is the layout, not an RNG; generators seed themselves.
      const result = gameConfig.generate(size, players, hexSeed, hexLayout)
      const hexes = result.hexes || result
      lastHexes = hexes
      const annotations = result.annotations || null
      const style = resolveHexStyle(gameConfig, hexStyle)
      const colors = gameConfig.getColors ? gameConfig.getColors(style) : {}
      const rawBg = _embedParams.get('bg')
      const bg = rawBg ? (rawBg.startsWith('#') ? rawBg : '#' + rawBg) : null

      const { images, imageMode } = hexImageOpts(gameConfig, hexes, style)
      const svgOpts = {
        size: 40,
        orientation: gameConfig.orientation || 'pointy',
        bgColor: bg,
        colors,
        images,
        imageMode,
        fitToViewport: true,
      }

      const svg = annotations
        ? HexSvg.toAnnotatedSVG(hexes, annotations, svgOpts)
        : HexSvg.toSVG(hexes, svgOpts)

      if (boardEl) {
        boardEl.innerHTML = svg
        const svgEl = boardEl.querySelector('svg')
        if (svgEl) {
          svgEl.removeAttribute('width')
          svgEl.removeAttribute('height')
          svgEl.style.width = '100%'
          svgEl.style.height = '100vh'
          svgEl.style.display = 'block'
          svgEl.style.background = rawBg ? '#' + rawBg : 'transparent'

          const gameConfig = getGameConfig(hexGame)
          if (gameConfig && gameConfig.onHexClick) {
            svgEl.style.cursor = 'pointer'
            svgEl.addEventListener('click', (evt) => {
              const target = evt.target.closest('[data-q][data-r]')
              if (!target) return
              const q = parseInt(target.getAttribute('data-q'))
              const r = parseInt(target.getAttribute('data-r'))
              const hex = lastHexes.find(h => h.q === q && h.r === r)
              if (hex) {
                gameConfig.onHexClick(hex)
                renderHexEmbed()
              }
            })
          }
        }
      }

      if (window.parent !== window) {
        window.parent.postMessage({ type: 'hexmap:ready', game: hexGame, seed: hexSeed, size, players }, '*')
      }
    }

    window.addEventListener('message', (e) => {
      if (!e.data || typeof e.data.type !== 'string') return
      switch (e.data.type) {
        case 'hexmap:setGame':
          if (e.data.game) { hexGame = e.data.game; if (e.data.style) hexStyle = e.data.style }
          hexSeed = String(Math.floor(Math.random() * 9999999999))
          renderHexEmbed()
          break
        case 'hexmap:setStyle':
          if (e.data.style) { hexStyle = e.data.style; renderHexEmbed() }
          break
        case 'hexmap:regenerate':
          if (e.data.size) hexSize = e.data.size
          if (e.data.layout) hexLayout = e.data.layout
          if (e.data.players) hexPlayers = e.data.players
          hexSeed = e.data.seed || (e.data.random ? String(Math.floor(Math.random() * 9999999999)) : hexSeed)
          renderHexEmbed()
          break
        case 'hexmap:getMap':
          if (e.source) {
            const gameConfig = getGameConfig(hexGame)
            let structured = null
            if (gameConfig && gameConfig.exportForParent && lastHexes) {
              structured = gameConfig.exportForParent(lastHexes, { seed: hexSeed, size: hexSize, players: hexPlayers })
            }
            e.source.postMessage({ type: 'hexmap:mapData', hexes: lastHexes, seed: hexSeed, game: hexGame, structured }, e.origin !== 'null' ? e.origin : '*')
          }
          break
        case 'hexmap:exportSvg':
          if (e.source && boardEl) {
            const svgStr = boardEl.innerHTML
            e.source.postMessage({ type: 'hexmap:svgData', svg: svgStr }, e.origin !== 'null' ? e.origin : '*')
          }
          break
        case 'hexmap:exportPng':
          if (e.source && boardEl) {
            const svgEl = boardEl.querySelector('svg')
            if (svgEl) {
              const scale = e.data.scale || 2
              const svgData = new XMLSerializer().serializeToString(svgEl)
              const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' })
              const url = URL.createObjectURL(svgBlob)
              const img = new Image()
              img.onload = () => {
                const canvas = document.createElement('canvas')
                canvas.width = img.naturalWidth * scale
                canvas.height = img.naturalHeight * scale
                const ctx = canvas.getContext('2d')
                ctx.scale(scale, scale)
                ctx.drawImage(img, 0, 0)
                URL.revokeObjectURL(url)
                const pngDataUrl = canvas.toDataURL('image/png')
                e.source.postMessage({ type: 'hexmap:pngData', png: pngDataUrl, width: canvas.width, height: canvas.height }, e.origin !== 'null' ? e.origin : '*')
              }
              img.src = url
            }
          }
          break
        case 'hexmap:editHex':
          if (e.data.q !== undefined && e.data.r !== undefined && lastHexes) {
            const gameConfig = getGameConfig(hexGame)
            if (gameConfig && gameConfig.onHexClick) {
              const hex = lastHexes.find(h => h.q === e.data.q && h.r === e.data.r)
              if (hex) {
                gameConfig.onHexClick(hex)
                renderHexEmbed()
                if (e.source) {
                  e.source.postMessage({ type: 'hexmap:hexEdited', q: hex.q, r: hex.r, type: hex.type }, e.origin !== 'null' ? e.origin : '*')
                }
              }
            }
          }
          break
        case 'hexmap:setBg':
          if (e.data.bg) {
            const bg = e.data.bg.startsWith('#') ? e.data.bg : '#' + e.data.bg
            document.body.style.background = bg
            document.documentElement.style.background = bg
            renderHexEmbed()
          }
          break
      }
    })

    renderHexEmbed()
  })()
} else if (document.getElementById('game-select')) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }
}

