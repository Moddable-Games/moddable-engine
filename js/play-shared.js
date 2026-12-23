export const BOARD_THEMES = {
  classic: { label: 'Classic', light: '#f0d9b5', dark: '#b58863', highlight: 'rgba(255,255,0,0.4)', lastMove: 'rgba(100,180,255,0.3)', dot: 'rgba(0,0,0,0.25)', ring: 'rgba(0,0,0,0.25)' , line: '#6b4e1a' },
  cosmic: { label: 'Cosmic Dark', light: '#2d3760', dark: '#141c37', highlight: 'rgba(111,181,255,0.35)', lastMove: 'rgba(111,181,255,0.2)', dot: 'rgba(255,255,255,0.25)', ring: 'rgba(255,255,255,0.3)' , line: 'rgba(168,212,255,0.6)' },
  wood: { label: 'Classic Wood', light: '#deb887', dark: '#8b5e3c', highlight: 'rgba(255,215,0,0.4)', lastMove: 'rgba(139,90,43,0.3)', dot: 'rgba(0,0,0,0.2)', ring: 'rgba(0,0,0,0.25)' , line: '#5c3a1e' },
  marble: { label: 'Marble', light: '#f2f0ec', dark: '#b8b5af', highlight: 'rgba(100,149,237,0.35)', lastMove: 'rgba(100,149,237,0.2)', dot: 'rgba(0,0,0,0.15)', ring: 'rgba(0,0,0,0.2)' , line: '#8a8680' },
  neon: { label: 'Neon', light: '#1a1a2e', dark: '#0f0f1a', highlight: 'rgba(0,255,136,0.3)', lastMove: 'rgba(0,200,255,0.25)', dot: 'rgba(0,255,136,0.4)', ring: 'rgba(255,0,128,0.5)' , line: 'rgba(0,255,136,0.65)' },
  minimal: { label: 'Minimal', light: '#fafafa', dark: '#e8e8e8', highlight: 'rgba(66,133,244,0.3)', lastMove: 'rgba(66,133,244,0.15)', dot: 'rgba(0,0,0,0.12)', ring: 'rgba(0,0,0,0.15)' , line: '#b0b0b0' },
  transparent: { label: 'Transparent', light: 'rgba(128,128,128,0.12)', dark: 'rgba(128,128,128,0.3)', highlight: 'rgba(111,181,255,0.35)', lastMove: 'rgba(111,181,255,0.2)', dot: 'rgba(128,128,128,0.4)', ring: 'rgba(128,128,128,0.45)' , line: 'rgba(128,128,128,0.6)' },
}


// A theme colours every board on a grid, not only the checkered ones
// (engine#210). A checkered board takes the two cell colours; a board of one
// colour (shogi, xiangqi, go) takes `light` and `dark` for its surfaces and
// `line` for its lines, star points and inscriptions. `classic` is each board's
// own look and changes nothing.
const LINE_OPS = new Set(['grid-lines', 'lines'])
// Surface colours a lined board draws its lines, points and lettering with.
// Left alone on a checkered board, whose `stroke` is the faint edge of a square.
const LINE_COLOURS = ['stroke', 'line', 'edge', 'outline', 'hoshi', 'star-point']

export function themeBoard(rendered, themeName) {
  const theme = BOARD_THEMES[themeName]
  if (!theme || themeName === 'classic') return rendered
  const ops = rendered.render?.ops || null
  const checkered = !ops || ops.some(op => op.op === 'cells' && op.pattern === 'checkered')
  const colors = { ...(rendered.surface?.colors || {}), 'cell-light': theme.light, 'cell-dark': theme.dark }
  if (!checkered) for (const key of LINE_COLOURS) if (key in colors) colors[key] = theme.line
  const out = { ...rendered, surface: { ...(rendered.surface || {}), colors } }
  if (!ops) return out
  // Cells of one colour laid edge to edge show hairline seams wherever the
  // page behind them differs from the board, which a dark theme makes plain;
  // one surface underneath closes them.
  const underlay = !checkered && ops.some(op => op.op === 'cells' && op.pattern === 'uniform')
    ? [{ op: 'rect', fill: theme.light, scope: 'board' }]
    : []
  out.render = {
    ...rendered.render,
    ops: [...underlay, ...ops].map(op => {
      if (op.op === 'cells' && op.pattern === 'checkered') return { ...op, light: theme.light, dark: theme.dark }
      if (op.op === 'cells' && op.pattern === 'uniform') return { ...op, fill: theme.light }
      if (LINE_OPS.has(op.op)) return { ...op, color: theme.line }
      if (op.op === 'markers') return { ...op, fill: theme.line }
      return op
    }),
  }
  return out
}

export const ANIM_THEME = {
  speeds: { instant: 0, fast: 120, normal: 220, slow: 400 },
  styles: ['slide', 'arc', 'bounce', 'warp'],
  defaultSpeed: 'normal',
  defaultStyle: 'slide',
  easing: { slide: 'cubic-out', arc: 'ease-in-out', bounce: 'bounce', warp: 'fade' },
}

const _pieceStyles = new Map([
  ['auto', { label: 'Auto', light: null, dark: null }],
  ['gold', { label: 'White & Gold', light: { fill: '#fff', stroke: '#000', detail: '#fff' }, dark: { fill: '#b58863', stroke: '#5c3a1e', detail: '#f5e6d0' } }],
  ['charcoal', { label: 'Cream & Charcoal', light: { fill: '#f5f0e8', stroke: '#333', detail: '#f5f0e8' }, dark: { fill: '#3a3a3a', stroke: '#1a1a1a', detail: '#ccc' } }],
  ['burgundy', { label: 'White & Burgundy', light: { fill: '#fff', stroke: '#000', detail: '#fff' }, dark: { fill: '#6b1a2a', stroke: '#3d0f18', detail: '#e8b4bf' } }],
  ['navy', { label: 'White & Navy', light: { fill: '#fff', stroke: '#000', detail: '#fff' }, dark: { fill: '#1a3a5c', stroke: '#0d1f33', detail: '#a8c4e0' } }],
])

export const PIECE_STYLES = Object.fromEntries(_pieceStyles)


const _captureBurstTheme = {
  particles: 8,
  duration: 400,
  radius: 3,
  spread: 0.6,
  colors: ['#ff6', '#f93'],
  easing: 'ease-out',
}

export const CAPTURE_BURST_THEME = _captureBurstTheme


// The two tools every RPG in the rules corpus publishes, by the variant name
// its links use: ?game={rpg}&variant=character-sheet (rpg-chargen) and
// &variant=reference (rpg-provider). No board game uses either name. A game
// key can be both an RPG and a hex map generator (mausritter), so one of these
// in the address is what says the RPG tool is wanted.
export const RPG_TOOL_VARIANTS = ['character-sheet', 'reference']

export const RULES_BASE = typeof location !== 'undefined' && location.hostname === 'engine.moddable.games'
  ? 'https://rules.moddable.games/'
  : '../../moddable-rules/'

// RULES_BASE names the moddable-rules repo root, because that is where its
// manifests sit. Its readable *pages* are somewhere else: built into `dist/` in
// a checkout, assembled into `_site/` for deploy, and at the site root once
// published. A checkout can be served from any of those roots, so probe for the
// one that answers instead of guessing - a wrong prefix 404s in silence.
const RULES_PAGE_CANDIDATES = [
  '../../moddable-rules/dist/',
  '../../moddable-rules/_site/',
  '../../moddable-rules/',
]

export async function resolveRulesPageBase(sampleUrls = []) {
  if (RULES_BASE.startsWith('http')) return RULES_BASE
  // Several samples, not one: a single entry naming a page that does not exist
  // would otherwise decide the base for every link, and pick wrong.
  const samples = sampleUrls.filter(Boolean).slice(0, 5)
  for (const candidate of RULES_PAGE_CANDIDATES) {
    for (const sample of samples) {
      try {
        if ((await fetch(candidate + sample, { method: 'HEAD' })).ok) return candidate
      } catch { /* try the next sample */ }
    }
  }
  // Nothing local answered - a checkout without the sibling repo beside it.
  // Send readers to the published site rather than to a link that cannot load.
  return 'https://rules.moddable.games/'
}

let _galleryIndex = null
export async function loadGalleryIndex() {
  if (_galleryIndex) return _galleryIndex
  try {
    const resp = await fetch('../pieces/gallery-index.json?v=1.0.63')
    if (!resp.ok) throw new Error(`gallery-index.json: ${resp.status}`)
    _galleryIndex = await resp.json()
  } catch (e) {
    console.warn('[play-shared] Gallery index load failed:', e.message)
    _galleryIndex = []
  }
  return _galleryIndex
}

export function getGalleryIndex() { return _galleryIndex }

let _variantManifest = null
export async function loadVariantManifest() {
  if (_variantManifest) return _variantManifest
  // Same reason as the rules markdown in js/variant-frontmatter.js: this comes
  // from moddable-rules and carries no version string of its own.
  try { _variantManifest = await fetch(RULES_BASE + 'diagrams-manifest.json', { cache: 'no-cache' }).then(r => r.json()) }
  catch { _variantManifest = [] }
  return _variantManifest
}

// Variants verified to need no behaviour beyond standard chess rules.
// Each differs from standard only in starting position and/or castling/en-passant flags.
const VERIFIED_DATA_ONLY = new Set([
  'endgame-chess', 'pawns-only', 'peasants-revolt',
  'chigorin',
])

export function getManifestVariants(family, registeredKeys) {
  if (!_variantManifest) return []
  const registered = registeredKeys || new Set()
  return _variantManifest
    .filter(e => e.family === family)
    .filter(e => registered.has(e.variant) || VERIFIED_DATA_ONLY.has(e.variant))
    .map(e => ({ key: e.variant, label: e.variantTitle || e.variant }))
}

let _playabilityManifest = null
export async function loadPlayabilityManifest() {
  if (_playabilityManifest) return _playabilityManifest
  try {
    const resp = await fetch('../play/playability-manifest.json?v=1.0.63')
    if (!resp.ok) throw new Error(resp.status)
    _playabilityManifest = await resp.json()
  } catch {
    _playabilityManifest = []
  }
  return _playabilityManifest
}

export function getPlayabilityManifest() { return _playabilityManifest || [] }

export function getPlayableVariants(family) {
  return getPlayabilityManifest().filter(e => e.family === family && e.playable)
}

// What the create page can offer as a starting point: a playable variant it
// can load, export and play again as the same game. The manifest measures it
// and says why of the rest (`createGap`).
export function getCreatableVariants(family) {
  return getPlayabilityManifest().filter(e => e.family === family && e.creatable)
}

export function getCreatableFamilies() {
  return [...new Set(getPlayabilityManifest().filter(e => e.creatable).map(e => e.family))]
}

export function getAllManifestVariants(family) {
  return getPlayabilityManifest().filter(e => e.family === family)
}

// Both of these used to be literals: six family names and six labels, written
// out here. The manifest generator was fixed to derive its family list from
// the registered plugins after mancala's six variants shipped invisible, but
// the page that renders the picker still read the literal, so hex, mancala,
// morris and landlords-game were playable and absent from the dropdown. A
// default that a new game cannot reach is the same trap as a hardcoded piece
// map or player-name table.
//
// The manifest is now the single source: it carries the family display name
// alongside each variant. Call `loadPlayabilityManifest()` before either of
// these; both return empty until it resolves, the same contract the variant
// helpers above already have.
export function getPlayableFamilies() {
  const seen = []
  for (const entry of getPlayabilityManifest()) {
    if (!entry.playable) continue
    if (!seen.includes(entry.family)) seen.push(entry.family)
  }
  return seen
}

export function getFamilyLabel(family) {
  const entry = getPlayabilityManifest().find(e => e.family === family && e.familyLabel)
  return entry ? entry.familyLabel : family
}

export { recolourPieceSet as loadRecolouredPieces, FEN4_OWNERS } from '../packages/render/index.js'
