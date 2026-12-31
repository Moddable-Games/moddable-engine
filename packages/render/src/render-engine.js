import { triangularCells } from '../../topologies/hex/index.js'
import { fileLabel } from '../../core/index.js'
// Browser consumers: js/game-play.js, js/play.js, js/boards.js, scripts/export-boards.mjs
/**
 * renderFromEngine — renders SVG directly from a resolved cascade object.
 *
 * This is the single entry point for frontmatter → SVG. No adapter, no flat opts,
 * no translation layers. Takes the resolved cascade (topology + surface + render + setup)
 * and produces an SVG string.
 */

import { produceLayout, buildCrossMap, zoneCellMap, pieceImageKey, pieceImageKeys, symbolToPiece, drawsAsStandIn } from '../../schema/index.js'
import { parseRankRuns, readPosition, readTokenPositions, isTokenPositions, readTrackHoldings } from '../../core/index.js'
import { renderGridLayout, renderAnnularLayout } from '../../topologies/grid/index.js'
import { renderGraphLayout } from '../../topologies/graph/index.js'
import { renderPitLayout } from '../../topologies/pit/index.js'
import { renderTrackLayout } from '../../topologies/track/index.js'
import { renderHexLayout } from '../../topologies/hex/index.js'
import { renderTableauLayout } from './render-tableau.js'
import { createTrisectionTopology, trisectionSize, renderTrisectionLayout } from '../../topologies/trisection/index.js'
import { createTriangularTopology, renderTriangularLayout } from '../../topologies/triangular/index.js'
import { elementsToFragment, elementToSvg, withHighlights } from './serialize-layout.js'
import { turnLayout } from './turn-layout.js'
import { renderSurfaceSVG } from './piece-surface.js'
import { OWNER_PREFIXES, getOwnerFromPrefix } from './recolour.js'

// Boards whose renderer places the pieces itself, from a position it reads in
// its own terms. Parsing their setup as a FEN here finds nothing, correctly.
const DRAWS_OWN_PIECES = new Set(['hex', 'pit', 'track', 'hexagonal-trisection', 'triangular'])

const RENDER_FN = { grid: renderGridLayout, graph: renderGraphLayout, pit: renderPitLayout, track: renderTrackLayout, hex: renderHexLayout, tableau: renderTableauLayout, 'hexagonal-trisection': renderTrisectionLayout, triangular: renderTriangularLayout, annular: renderAnnularLayout }

// --- Piece image resolution ---

const FEN_TO_PIECE_ID = {
  K: 'wK', Q: 'wQ', R: 'wR', B: 'wB', N: 'wN', P: 'wP',
  k: 'bK', q: 'bQ', r: 'bR', b: 'bB', n: 'bN', p: 'bP',
  A: 'wA', a: 'bA', C: 'wC', c: 'bC', D: 'wD', d: 'bD',
  E: 'wE', e: 'bE', F: 'wF', f: 'bF', G: 'wG', g: 'bG',
  H: 'wH', h: 'bH', I: 'wI', i: 'bI', J: 'wJ', j: 'bJ',
  L: 'wL', l: 'bL', M: 'wM', m: 'bM', O: 'wO', o: 'bO',
  S: 'wS', s: 'bS', T: 'wT', t: 'bT', U: 'wU', u: 'bU',
  V: 'wV', v: 'bV', W: 'wW', w: 'bW', Y: 'wY', y: 'bY',
  Z: 'wZ', z: 'bZ',
}

function resolvePieceEntry(pieceId, entry, setId, baseSetId) {
  if (typeof entry === 'string') {
    const dir = baseSetId || setId
    return baseSetId ? `../pieces/sets/${dir}/${entry}#${pieceId}` : `../pieces/sets/${dir}/${entry}`
  }
  if (entry && entry.source && entry.file) return `../pieces/sets/${entry.source}/${entry.file}`
  return null
}

// Inverse of FEN_TO_PIECE_ID: a piece id such as wK or bQ back to the single
// FEN character that represents it. The create page needs this because a piece
// gallery is keyed by piece id while a setup string is keyed by FEN character.
export function pieceIdToFenChar(pieceId) {
  for (const [fenChar, id] of Object.entries(FEN_TO_PIECE_ID)) {
    if (id === pieceId) return fenChar
  }
  return null
}

export function buildPieceImages(pieceSetId, gallery, fenOverrides, skipFenMap) {
  if (!pieceSetId || !gallery) return { images: {}, surfaceMap: {}, surface: null }
  const setDef = gallery.find(s => s.id === pieceSetId)
  if (!setDef) return { images: {}, surfaceMap: {}, surface: null }
  const images = {}
  const surfaceMap = {}
  const surface = setDef.surface || null

  if (setDef.extends) {
    const baseDef = gallery.find(s => s.id === setDef.extends)
    if (baseDef) {
      for (const [pieceId, entry] of Object.entries(baseDef.pieces || {})) {
        const path = resolvePieceEntry(pieceId, entry, baseDef.id)
        if (path) images[pieceId] = path
        if (typeof entry === 'object' && entry.surface) surfaceMap[pieceId] = entry.surface
      }
    }
  }

  for (const [pieceId, entry] of Object.entries(setDef.pieces || {})) {
    const path = resolvePieceEntry(pieceId, entry, pieceSetId, setDef.baseSet || null)
    if (path) images[pieceId] = path
    if (typeof entry === 'object' && entry.surface) surfaceMap[pieceId] = entry.surface
  }

  if (!skipFenMap) {
    const fenMap = fenOverrides
      ? { ...FEN_TO_PIECE_ID, ...fenOverrides }
      : FEN_TO_PIECE_ID
    for (const [fenChar, pieceId] of Object.entries(fenMap)) {
      if (images[pieceId]) images[fenChar] = images[pieceId]
      if (surfaceMap[pieceId]) surfaceMap[fenChar] = surfaceMap[pieceId]
    }
  }

  return { images, surfaceMap, surface }
}

function buildFenMapFromVocabulary(vocabulary, setId, gallery, { depictedOnly = false } = {}) {
  if (!vocabulary) return null
  const depicts = setId && gallery ? setDepicts(setId, gallery) : null
  const set = depicts ? gallery.find(s => s.id === setId) : null
  const map = {}
  for (const [type, def] of Object.entries(vocabulary)) {
    for (const [owner, symbol] of Object.entries(def.symbols || {})) {
      if (!symbol || symbol.length === 0) continue
      const ownerIdx = typeof owner === 'number' ? owner : parseInt(owner, 10)
      const prefix = ownerIdx === 0 ? 'w' : 'b'
      const depicted = depictedKey(type, prefix, symbol, depicts, set, gallery)
      if (depicted || !depictedOnly) map[symbol] = depicted || `${prefix}${symbol.toUpperCase()}`
    }
  }
  return Object.keys(map).length > 0 ? map : null
}

// The letter-to-image map a board draws with. A variant's own `fenMap` wins,
// letter by letter; a letter it leaves out still goes where the set's
// `depicts` sends it. Metamachy maps its Eagle and Camel and says nothing of
// its Cannon, `C`, which is the chess set's Chancellor: without the set's
// word the Cannon was drawn as a Chancellor again (engine#259).
function fenMapFor(resolved, vocabulary, setId, gallery) {
  const own = resolved.pieces?.fenMap
  if (!own) return buildFenMapFromVocabulary(vocabulary, setId, gallery)
  return { ...(buildFenMapFromVocabulary(vocabulary, setId, gallery, { depictedOnly: true }) || {}), ...own }
}

// A letter means different pieces in different games. In a chess set `C` is
// Capablanca's Chancellor, rook and knight; Grand Chess writes its Cardinal,
// bishop and knight, as `C` too, and drew it as a Chancellor (engine#257).
// Where the set says what its images show, a piece is drawn with the image of
// itself: the letter's own image if that shows this piece or the set says
// nothing about it, otherwise the image the set names for it.
function depictedKey(type, prefix, symbol, depicts, set, gallery) {
  if (!depicts) return null
  const own = depicts[symbol.toUpperCase()]
  if (!own || depictedNames(own).includes(type)) return null
  for (const [letter, shows] of Object.entries(depicts)) {
    if (!depictedNames(shows).includes(type)) continue
    const key = `${prefix}${letter}`
    if (setHasPiece(set, key, gallery)) return key
  }
  return null
}

function setHasPiece(set, key, gallery, seen = new Set()) {
  if (!set || seen.has(set.id)) return false
  seen.add(set.id)
  if (set.pieces && set.pieces[key]) return true
  return set.extends ? setHasPiece(gallery.find(s => s.id === set.extends), key, gallery, seen) : false
}

// What an image shows: one name, or every name the piece goes by. The
// bishop-knight compound is an Archbishop to Capablanca and a Cardinal to
// Grand Chess, and one image draws both.
function depictedNames(shows) {
  return Array.isArray(shows) ? shows : [shows]
}

export function attachPieceImages(resolved, gallery) {
  const art = resolved.pieces?.art
  if ((!resolved.pieces?.set && !art) || !gallery) return {}
  const topo = resolved.topology || {}
  const skipFenMap = topo.type === 'pit'
  const vocabulary = resolved.pieces?.vocabulary || resolved.vocabulary || resolved.plugins?.[Object.keys(resolved.plugins || {})[0]]?.vocabulary
  const fenOverrides = fenMapFor(resolved, vocabulary, resolved.pieces.set, gallery)
  const built = resolved.pieces.set
    ? buildPieceImages(resolved.pieces.set, gallery, fenOverrides, skipFenMap)
    : { images: {}, surfaceMap: {}, surface: null }
  if (art) Object.assign(built.images, pieceArt(art, gallery))
  validatePieceVocabulary(resolved, gallery, built.images)
  return built
}

// `pieces.art` draws a board symbol with any image in the gallery, named
// `set/piece`: a dragon from an emoji set standing on a chessboard. A variant's
// set supplies its artwork by the set's own keys, and a set keyed by what its
// images show - `dragon`, `castle` - has no key a board symbol could reach.
export function pieceArt(art, gallery) {
  const images = {}
  for (const [symbol, ref] of Object.entries(art || {})) {
    const at = String(ref).indexOf('/')
    if (at < 0) continue
    const setId = String(ref).slice(0, at)
    const pieceId = String(ref).slice(at + 1)
    const setDef = gallery.find(s => s.id === setId)
    if (!setDef) continue
    const own = setDef.pieces?.[pieceId]
    const base = !own && setDef.extends ? gallery.find(s => s.id === setDef.extends) : null
    const path = own
      ? resolvePieceEntry(pieceId, own, setDef.id, setDef.baseSet || null)
      : base?.pieces?.[pieceId] ? resolvePieceEntry(pieceId, base.pieces[pieceId], base.id) : null
    if (path) images[symbol] = path
  }
  return images
}

/**
 * Warn about pieces the board will not draw.
 *
 * This asked its own question and got its own answer. It looked only at
 * `setDef.pieces`, so every set that inherits reported its whole base set as
 * missing - `mce-fairy-complete extends mce-chess`, and Capablanca's Archbishop
 * warns here while rendering perfectly - and it rebuilt the key as
 * `w`/`b` + uppercase, so a four-player set keyed `rK` was reported as `bRK`.
 * Forty of the corpus's warnings were wrong, which is how the eight real ones
 * went unread (engine#168).
 *
 * It now asks the renderer's own resolver, against the images actually built,
 * so a warning here means exactly what a reader will see: nothing on that
 * square.
 */
export function validatePieceVocabulary(resolved, gallery, images) {
  if (!resolved.pieces?.set || !gallery) return
  const setDef = gallery.find(s => s.id === resolved.pieces.set)
  if (!setDef) {
    console.warn(`[render] Piece set '${resolved.pieces.set}' not found in gallery. Board will render without pieces.`)
    return
  }
  if (!images) return
  const missing = undrawableSymbols(resolved, images)
  if (missing.length) {
    console.warn(`[render] Piece set '${resolved.pieces.set}' cannot draw ${missing.length} symbol(s): ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '...' : ''}`)
  }
}

/**
 * What a piece set would get wrong on this variant's board: symbols it has no
 * image for (or only a stand-in), and images that show a different piece.
 * Empty means the set draws the variant.
 *
 * The Pieces menu and a `pieces=` URL ask this rather than guessing the keys a
 * variant needs from its setup letters, which let every chess, xiangqi or shogi
 * set through for Congo, Jieqi, Chu and Wa (engine#212). It builds the images
 * the board itself would build, so it cannot disagree with what is drawn.
 */
export function pieceSetGaps(resolved, setId, gallery, opts = {}) {
  if (!setId || !gallery) return []
  if (!gallery.some(s => s.id === setId)) return [`set '${setId}' is not in the gallery`]
  const trial = { ...resolved, pieces: { ...(resolved.pieces || {}), set: setId } }
  const topo = trial.topology || {}
  const pluginVocabulary = trial.pieces.vocabulary || trial.vocabulary || trial.plugins?.[Object.keys(trial.plugins || {})[0]]?.vocabulary
  const fenOverrides = fenMapFor(trial, pluginVocabulary, setId, gallery)
  const { images, surface, surfaceMap } = buildPieceImages(setId, gallery, fenOverrides, topo.type === 'pit')
  if (trial.pieces.art) Object.assign(images, pieceArt(trial.pieces.art, gallery))

  // The symbols on the board, read the way the board reads them, plus any the
  // players place during the opening (Sittuyin starts with pawns only).
  const symbols = new Set()
  for (const raw of Object.values(parsePosition(trial, topo) || {})) {
    if (typeof raw === 'string' || typeof raw === 'number') symbols.add(String(raw))
  }
  for (const block of Object.values(trial.plugins || {})) {
    for (const side of block?.placementPieces || []) {
      for (const type of side) {
        for (const symbol of Object.values(pluginVocabulary?.[type]?.symbols || {})) symbols.add(String(symbol))
      }
    }
  }

  // A board that starts empty (Go, Hex) is drawn with what its vocabulary
  // says will be played: the frontmatter's, or the plugin's (`opts.vocabulary`)
  // where the frontmatter leaves it to the plugin.
  if (!symbols.size) {
    const declared = [trial.vocabulary, pluginVocabulary, opts.vocabulary].find(v => v && Object.keys(v).length) || {}
    for (const [name, def] of Object.entries(declared)) {
      // Either a type with its symbols per seat, or `pieces.vocabulary`'s
      // plainer form, symbol to image key (`b: bS`).
      if (typeof def === 'string') symbols.add(name)
      for (const symbol of Object.values(def?.symbols || {})) symbols.add(String(symbol))
    }
  }

  // Each symbol through the draw path's own steps: symbol to piece, piece to
  // key, key to image. A symbol with no image is a blank square; two pieces
  // with one image are a board nobody can read (Chu shogi drawn from a stone
  // set, or a chess set's King standing in for Congo's Lion). A set that puts
  // its images on coloured discs shares them between the sides on purpose, so
  // there the question is asked per side.
  const vocabulary = trial.vocabulary || {}
  const gaps = []
  const drawnAs = new Map()
  const boardVocabulary = trial.vocabulary || trial.plugins?.[Object.keys(trial.plugins || {})[0]]?.vocabulary
  const shown = new Set()
  const shownAs = depictionCheck(trial, setId, gallery, images, fenOverrides, [boardVocabulary, pluginVocabulary, opts.vocabulary])
  for (const symbol of [...symbols].sort()) {
    const piece = symbolToPiece(symbol, vocabulary)
    const key = pieceImageKey(piece, images)
    const image = images[key] || images[piece.type]
    if (!image) { gaps.push(`'${symbol}' has no image`); continue }
    if (drawsAsStandIn(piece, images)) { gaps.push(`'${symbol}' drawn with a stand-in (${key})`); continue }
    const onDisc = surface || surfaceMap?.[key]
    const slot = onDisc ? `${piece.owner ?? fallbackOwner(symbol)}|${image}` : image
    const other = drawnAs.get(slot)
    if (other !== undefined && other !== piece.type) gaps.push(`'${symbol}' drawn with the image of '${other}'`)
    else drawnAs.set(slot, piece.type)
    const mismatch = shownAs && shownAs(symbol, key)
    if (mismatch) { gaps.push(mismatch); shown.add(symbol) }
  }
  // The vocabulary's other pieces (promotions not on the board yet), once each.
  const rest = depictionMismatches(trial, gallery, images).filter(m => !shown.has(m.slice(0, m.indexOf(' as '))))
  return [...gaps, ...rest]
}

// What each image shows, asked of the image the board actually draws. A
// symbol goes to its image the way the renderer sends it: `pieces.vocabulary`
// first (draughts' `b: bM`), else a board letter's gallery image. The piece it
// stands for is named by the first vocabulary that names pieces, the plugin's
// included: xiangqi keeps advisor, elephant and cannon there, so a chess set's
// archbishop, chancellor and elephant passed for them (engine#264), and a
// chess set's amazon (`M`) passed for a draughts man. Returns a function giving
// the mismatch for a symbol, or null when the set says nothing to check.
function depictionCheck(trial, setId, gallery, images, fenOverrides, vocabularies) {
  const depicts = setDepicts(setId, gallery)
  if (!depicts) return null
  const namesPieces = v => v && Object.values(v).some(def => def?.symbols)
  const named = vocabularies.find(namesPieces)
  if (!named) return null
  const direct = trial.pieces?.vocabulary || {}
  const fenMap = { ...FEN_TO_PIECE_ID, ...(fenOverrides || {}) }
  return (symbol, key) => {
    const type = namedType(symbol, named, direct)
    if (!type) return null
    const from = typeof direct[symbol] === 'string' ? direct[symbol]
      : fenMap[key] && images[fenMap[key]] === images[key] ? fenMap[key] : key
    const shows = depicts[depictedLetter(from)]
    if (!shows) return null
    const names = depictedNames(shows)
    const intended = trial.pieces?.drawnAs && trial.pieces.drawnAs[type]
    return names.includes(type) || names.includes(intended) ? null : `${symbol} as ${from} (${names[0]})`
  }
}

// The piece a board symbol stands for, by a vocabulary of named types. A
// board may hold the image key rather than the letter: draughts reads `b` as
// `bM` through `pieces.vocabulary`, and xiangqi writes `wA`, `bA`. Then the
// letter is the one mapped there, or the letter after the colour.
function namedType(symbol, vocabulary, direct = {}) {
  const find = text => {
    for (const [type, def] of Object.entries(vocabulary)) {
      if (Object.values(def?.symbols || {}).some(s => String(s) === text)) return type
    }
    return null
  }
  const text = String(symbol)
  const own = find(text)
  if (own) return own
  const mappedFrom = Object.keys(direct).find(letter => direct[letter] === text)
  if (mappedFrom) return find(mappedFrom)
  const keyed = /^[a-z]([A-Z])$/.exec(text)
  return keyed ? find(keyed[1]) || find(keyed[1].toLowerCase()) : null
}

function undrawableSymbols(resolved, images) {
  const vocabulary = resolved.vocabulary || resolved.plugins?.[Object.keys(resolved.plugins || {})[0]]?.vocabulary || {}
  // A variant's vocabulary is merged over its family's, so it carries every type
  // the family knows and not only the ones this board uses. Xiang Fu declares a
  // Knight and inherits a Horse it never places, and warning about the Horse is
  // warning about a piece no reader will ever look for. Where there is a setup,
  // it says which symbols are actually on the board.
  const setup = typeof resolved.setup === 'string' ? resolved.setup
    : (typeof resolved.setup?.position === 'string' ? resolved.setup.position : null)
  const inPlay = setup ? new Set(setup.split(' ')[0].replace(/[^A-Za-z]/g, '').split('')) : null
  // Pieces the players place during the opening are on the board as surely as
  // the ones it starts with: Sittuyin starts with pawns only.
  if (inPlay) {
    for (const block of Object.values(resolved.plugins || {})) {
      for (const side of block?.placementPieces || []) {
        for (const type of side) {
          for (const symbol of Object.values(vocabulary[type]?.symbols || {})) {
            for (const ch of String(symbol)) inPlay.add(ch)
          }
        }
      }
    }
  }
  const missing = []
  for (const [type, def] of Object.entries(vocabulary)) {
    for (const [owner, symbol] of Object.entries(def.symbols || {})) {
      if (inPlay && !symbol.split('').some(ch => inPlay.has(ch))) continue
      const ownerIdx = /^\d+$/.test(owner) ? parseInt(owner, 10) : owner
      // Resolved through `symbolToPiece` first, exactly as the draw path does,
      // so the validator and the renderer agree on what a symbol is before they
      // are asked whether it can be drawn.
      const piece = symbolToPiece(String(symbol), vocabulary) || { type, owner: ownerIdx, symbol }
      const candidates = pieceImageKeys(piece)
      if (!candidates.some(key => images[key]) || drawsAsStandIn(piece, images)) {
        missing.push(`${type}(${owner}) '${symbol}'`)
      }
    }
  }
  return missing
}

// Pieces drawn with artwork that shows a different piece.
//
// `drawsAsStandIn` catches a piece that falls back to a set's default key. It
// cannot catch a piece whose own letter resolves to a real image of something
// else: Gygax Chess's Dragon is `R`, and in a chess set `R` is a Rook. The
// board looked complete, every check passed, and all fifteen of its pieces
// were drawn as other pieces (engine#180).
//
// A set says what each of its images shows with `depicts`, a map from the
// letter to the piece type. Only a set that says so can be checked, so the
// question is asked of the set, never guessed from the artwork's file name.
export function depictionMismatches(resolved, gallery, images) {
  if (!resolved.pieces?.set || !gallery || !images) return []
  const depicts = setDepicts(resolved.pieces.set, gallery)
  if (!depicts) return []
  const vocabulary = resolved.vocabulary || resolved.plugins?.[Object.keys(resolved.plugins || {})[0]]?.vocabulary || {}
  const fenMap = fenMapFor(resolved, vocabulary, resolved.pieces.set, gallery)
  const out = []
  for (const [type, def] of Object.entries(vocabulary)) {
    for (const [owner, symbol] of Object.entries(def.symbols || {})) {
      const piece = symbolToPiece(String(symbol), vocabulary) || { type, owner: Number(owner), symbol }
      const key = pieceImageKey(piece, images)
      if (!key || !images[key]) continue
      // A `fenMap` points the letter at another image: what it shows is what
      // that image shows. Chak's Q is the Quetzal, drawn from `wQuetzal`.
      // Without one, the letter is pointed where the set's own `depicts` says.
      const mapped = fenMap && fenMap[key]
      const shows = depicts[depictedLetter(mapped || key)]
      if (!shows) continue
      const names = depictedNames(shows)
      // `drawnAs` says a type is drawn as another piece on purpose: Byzantine
      // Chess's pawn_down is a Pawn heading the other way round the ring.
      const intended = resolved.pieces.drawnAs && resolved.pieces.drawnAs[piece.type]
      if (!names.includes(piece.type) && !names.includes(intended)) out.push(`${symbol} as ${mapped || key} (${names[0]})`)
    }
  }
  return out
}

// A set that extends another inherits what the other's images show.
function setDepicts(id, gallery, seen = new Set()) {
  const set = gallery.find(s => s.id === id)
  if (!set || seen.has(id)) return null
  seen.add(id)
  const base = set.extends ? setDepicts(set.extends, gallery, seen) : null
  return set.depicts || base ? { ...(base || {}), ...(set.depicts || {}) } : null
}

// `wR`, `bR` and a four-seat `gR` all show the piece `R`.
function depictedLetter(key) {
  return /^[a-z][A-Z]/.test(key) ? key.slice(1) : key
}

// --- Main render function ---

export function renderFromEngine(resolved, opts = {}) {
  const topo = resolved.topology || {}
  if (!topo.type) return null

  // Clone render to prevent mutation leaking across calls (shared family references)
  const render = { ...(resolved.render || {}) }
  resolved = { ...resolved, render }
  const surface = resolved.surface || {}

  // Multi-board: composite multiple boards
  let layers = render.layers || null
  if (!layers && (topo.layers || topo.boards) && Array.isArray(resolved.setup)) {
    const count = topo.layers || topo.boards
    layers = {
      count,
      layout: count <= 2 ? 'horizontal' : 'vertical',
      labels: topo.layer_labels || [],
      fens: resolved.setup,
      ...(render.layerColors && { colors: render.layerColors }),
    }
  }
  if (layers) {
    return renderMultiBoards(resolved, layers, opts)
  }


  // Build cellMap from zones if needed (non-ops grid path)
  if (topo.type === 'grid' && !render.cellMap && render.zones) {
    render.cellMap = buildCellMap(render.zones, topo.rows || 8, topo.cols || 8)
  } else if (topo.type === 'grid' && !render.cellMap && topo.layout === 'cross') {
    render.cellMap = buildCrossMap(topo.rows || 19, topo.cols || 19, render.castles || [], render.armHalf)
  }

  // Hex: derive grid from topology params for terrain games
  if (topo.type === 'hex' && render.cellColor === 'terrain' && resolved.setup && typeof resolved.setup === 'string') {
    const hexPosition = parseHexPositionString(resolved.setup)
    render._hexes = Object.entries(hexPosition).map(([key, val]) => {
      const [q, r] = key.split(',').map(Number)
      const type = typeof val === 'string' ? val : val?.type || null
      return { q, r, type }
    })
    render._hexTypes = true
    render._position = hexPosition
  }

  // Hex: derive grid/params from topology
  if (topo.type === 'hex' && !render._hexes) {
    if (topo.grid) render._hexes = topo.grid.map(c => Array.isArray(c) ? { q: c[0], r: c[1] } : c)
    else if (topo.shape === 'triangular' && topo.sideLength) render._hexes = triangularCells(topo.sideLength)
    else if ((topo.shape === 'hexagonal' || !topo.shape) && topo.radius) render._hexRadius = topo.radius
    else if (topo.shape === 'rhombus' && topo.size) {
      const hexes = []
      for (let q = 0; q < topo.size; q++) {
        for (let r = 0; r < topo.size; r++) hexes.push({ q, r })
      }
      render._hexes = hexes
    }
    else if (topo.rows && topo.cols) { render._hexRows = topo.rows; render._hexCols = topo.cols }
  }

  // Hex: frame/flat/marker apply regardless of how _hexes was derived
  if (topo.type === 'hex') {
    if (topo.orientation === 'flat') render._flat = true
    if (render.frame || topo.shape) render._frame = render.frame || topo.shape
    if (render.centreMarker) render._centreMarker = render.centreMarker
  }

  // Hex position from setup
  if (topo.type === 'hex' && !render._position && resolved.setup) {
    if (typeof resolved.setup === 'object' && !Array.isArray(resolved.setup)) {
      render._position = resolved.setup
    } else if (typeof resolved.setup === 'string' && resolved.setup.includes(',') && resolved.setup.includes(':')) {
      render._position = parseHexPositionString(resolved.setup, resolved.vocabulary || {})
    }
  }

  // Pieces that point at their owner (shogi's) are seen from the other side
  // of the table on a flipped board, so each points the other way. A set
  // that draws each side its own way is drawn with the other side's artwork
  // for the same piece: the set decides how its writing sits for each side
  // (turned with the piece, or upright on both), and a half turn would stand
  // upright writing on its head. Pieces with no direction only move.
  const directional = !!resolved.pieces?.directional
  // The seat's view: `turn` is a fraction of a full turn, clockwise on the
  // page; `flipped` is the half turn of a two-seat board.
  const turn = boardTurn(opts)
  // The other side's artwork is what the seat opposite sees; a seat at the
  // side sees the pieces turned a quarter, so they are turned instead.
  const otherSide = turn === 0.5 && directional && !resolved.pieceRotations ? otherSidesArt(opts.pieceImages) : null

  // Inject piece images for topologies that render pieces internally
  const pieceImages = otherSide || opts.pieceImages || {}
  if (Object.keys(pieceImages).length > 0) render._pieceImages = pieceImages

  // Parse setup for topologies that render it internally
  if (topo.type === 'pit' && resolved.setup && typeof resolved.setup === 'string') {
    render._parsedSetup = parsePitSetup(resolved.setup)
    render._seedsPerPit = render._parsedSetup.pits[0] || 4
  }
  if (topo.type === 'track' && resolved.setup && typeof resolved.setup === 'string') {
    // Two different things arrive here. Backgammon writes counts of checkers
    // per point; a track game with one token per player writes `pos-22:p0`.
    if (isTokenPositions(resolved.setup)) {
      render._tokens = readTokenPositions(resolved.setup).map(({ square, seat }) => ({ square, seat }))
      render._holdings = readTrackHoldings(resolved.setup).map(({ square, seat, count }) => ({ square, seat, count }))
    } else {
      render._parsedSetup = parseTrackSetup(resolved.setup)
    }
  }
  if (topo.type === 'graph' && resolved.setup) {
    if (typeof resolved.setup === 'string' && resolved.setup.includes(':')) {
      render._position = parseGraphSetup(resolved.setup, resolved.vocabulary || {})
    } else if (resolved.setup?.arms) {
      render._filledArms = resolved.setup.arms
    }
  }

  // A trisected board draws its own pieces, from its own cell names, so the
  // position is read by the topology that defines those names. The symbol is
  // kept on each piece because a many-seat set is keyed by it: `gK` is the
  // green King.
  if (topo.type === 'hexagonal-trisection' && resolved.setup && typeof resolved.setup === 'string' && trisectionSize(topo)) {
    const vocabulary = ownVocabulary(resolved)
    const position = createTrisectionTopology(topo).parsePosition(resolved.setup, vocabulary)
    for (const piece of Object.values(position)) piece.symbol = vocabulary[piece.type]?.symbols?.[piece.owner]
    render._position = position
  }
  if (topo.type === 'triangular' && Array.isArray(topo.shape) && resolved.setup && typeof resolved.setup === 'string') {
    const vocabulary = ownVocabulary(resolved)
    try {
      const position = createTriangularTopology(topo).parsePosition(resolved.setup, vocabulary)
      for (const piece of Object.values(position)) piece.symbol = vocabulary[piece.type]?.symbols?.[piece.owner]
      render._position = position
    } catch { /* a shape the topology refuses renders as nothing, below */ }
  }

  if (topo.type === 'track' && resolved.content?.data) {
    render._boardData = resolved.content.data
    if (resolved.content.board) render._board = resolved.content.board
  }

  // Produce layout
  let result = produceLayout(resolved)
  if (!result) return null
  // A board drawn as rings is flipped by turning it round, which the ring
  // layout does itself so its labels and pieces stay upright. Mirroring its
  // ids, as a flat grid's are, would put the outer ring inside.
  const annular = result.type === 'annular'
  if (annular && turn) {
    render.rotation = (render.rotation || 0) + turn * 360
    result = produceLayout(resolved)
  }
  const turning = turn && !annular ? turn : 0

  const renderFn = RENDER_FN[result.type]
  if (!renderFn) return null

  // A layered board draws one grid per layer side by side. Only the topology
  // declaration knows how many, and without it the second board is simply
  // absent - which is what left Alice Chess playing a game half of which could
  // not be seen.
  const drawn = result.type === 'grid'
    ? renderFn(topo.rows || 8, topo.cols || 8,
        topo.layers > 1 ? { ...result.config, layers: topo.layers } : result.config)
    : renderFn(result.config)
  if (!drawn) return null
  // A flipped board is turned round whole, squares and ids and labels together
  // (engine#228). A grid turns about its squares and its pieces are then put
  // on them; any other board draws its own pieces and turns about the middle
  // of its drawing, as the rotation that used to do this did. Either way a
  // piece and any writing stay the right way up: a rotation of the whole
  // drawing stood every chess piece on a hex board on its head.
  //
  // Pieces that point at their owner and have no artwork for the other side
  // (one drawing per piece, turned for each seat) turn half round instead.
  const turnPieces = directional && !otherSide
  const turned = !turning ? null
    : result.type === 'grid' ? turnLayout(drawn, { turn: turning })
      : turnLayout(drawn, { turn: turning, centre: { x: drawn.width / 2, y: drawn.height / 2 }, turnPieces })
  const layout = turned ? turned.layout : drawn

  // Parse setup → position (grid/graph only; hex/pit/track handle internally)
  const position = parsePosition(resolved, topo)
  if (!DRAWS_OWN_PIECES.has(topo.type) && typeof resolved.setup === 'string' && resolved.setup.includes('/') && resolved.setup.replace(/[\d/]/g, '').length > 0 && Object.keys(position).length === 0) {
    console.warn('[render-engine] Non-empty setup produced empty position — possible fenMap or vocabulary mismatch', { setup: resolved.setup.slice(0, 40) })
  }

  let getOwner = opts.getOwner || null
  if (!getOwner && typeof resolved.setup === 'string' && resolved.setup.includes(',') && resolved.setup.match(/[yrgb][A-Z]/)) {
    getOwner = getOwnerFromPrefix
  }

  // Piece images (for grid piece rendering in SVG assembly)
  const pieceSurfaceMap = opts.pieceSurfaceMap || {}
  const pieceSurface = opts.pieceSurface || null
  const pieceBorders = resolved.pieces?.borders || null

  // SVG assembly
  const W = layout.width
  const H = layout.height
  const parts = []
  const overflow = render.overflow === 'visible' ? ' style="overflow:visible"' : ''
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"${overflow}>`)

  if (position && Object.keys(position).length > 0) {
    parts.push(collectDefs(position, opts.pieceDefs))
  }

  parts.push(elementsToFragment(withHighlights(layout.elements, opts.highlights)))

  if (render.overlays && render.overlays.length > 0) {
    const tileSize = render.cellSize || 40
    const ctx = { rows: topo.rows || 8, tileSize, ox: 0, oy: 0 }
    // Lines along the squares, turned about the same centre as the squares.
    const centre = turned?.centre
    if (centre) parts.push(`<g transform="rotate(${turned.angle} ${centre.x} ${centre.y})">`)
    parts.push(renderOverlays(render.overlays, ctx))
    if (centre) parts.push('</g>')
  }

  if (topo.type === 'grid' && position && Object.keys(position).length > 0 && layout.cells) {
    const tileSize = render.cellSize || 40
    const colors = surface.colors || {}
    // On a flipped board the squares themselves were turned, so every piece
    // stands on its own square either way.
    // Seat rotations turn with the board. Pieces that point at their owner,
    // with no seat rotations and no other side's artwork, all turn half
    // round whoever owns them: keyed by the seats' names, the turn was missed
    // whenever a piece's owner was read as white or black.
    const angle = turned ? turned.angle : 0
    const effectiveRotations = angle ? turnRotations(resolved.pieceRotations, angle) : resolved.pieceRotations
    const turnAll = angle && !effectiveRotations && turnPieces ? angle : 0
    parts.push(`<g pointer-events="none">${renderPiecesFromCells(position, layout.cells, tileSize, { pieceImages, pieceSurfaceMap, pieceSurface, pieceBorders, pieceRotations: effectiveRotations, turnAll, getOwner, pieceDefs: opts.pieceDefs, colors, vocabulary: resolved.vocabulary || {}, pieceScale: render.pieceScale, columnDepths: render._columnDepths, onStandIn: opts.onStandIn })}</g>`)
  } else if (position && Object.keys(position).length > 0) {
    parts.push(`<g pointer-events="none"></g>`)
  }

  if (layout.labels && layout.labels.length > 0) {
    parts.push(layout.labels.map(lbl => elementToSvg(lbl)).join(''))
  }

  parts.push('</svg>')
  return parts.join('\n')
}

// The vocabulary a board that draws its own pieces was written in. A
// variant's own block wins over the family's, which is where a board with
// more seats than the family, or pieces the family does not have, declares
// its symbols.
function ownVocabulary(resolved) {
  const family = resolved.plugins ? Object.values(resolved.plugins)[0] : null
  return { ...(resolved.vocabulary || {}), ...(family?.vocabulary || {}) }
}

// --- Flip support ---

// The artwork map with each side's pieces drawn by the other side's artwork
// for the same piece. The pairs are read off the renderer's own keys for the
// first and second seat (`wP` and `bP`), and every key drawing either image
// is swapped: a board also reaches the same images by its notation letters
// (`P`, `p`), and swapping only the seat keys left those unchanged. Null
// when the set has no pair, so a set drawn once and turned per seat is
// turned instead.
function otherSidesArt(images) {
  if (!images) return null
  const other = new Map()
  for (const [key, image] of Object.entries(images)) {
    if (key[0] !== 'w') continue
    const pair = images['b' + key.slice(1)]
    if (!pair || pair === image) continue
    other.set(image, pair)
    other.set(pair, image)
  }
  if (!other.size) return null
  return Object.fromEntries(Object.entries(images).map(([key, image]) => [key, other.get(image) ?? image]))
}

// Seat rotations turned with the board.
function turnRotations(rotations, angle) {
  if (!rotations) return null
  const turned = {}
  for (const [owner, deg] of Object.entries(rotations)) {
    turned[owner] = ((deg || 0) + angle) % 360
  }
  return turned
}

// The turn a drawing is made with: `turn` when given, else a half turn when
// `flipped`. Always a fraction in [0, 1).
function boardTurn(opts) {
  const turn = opts.turn !== undefined && opts.turn !== null ? Number(opts.turn) : opts.flipped ? 0.5 : 0
  if (!Number.isFinite(turn)) throw new Error(`renderFromEngine: turn must be a fraction of a turn, not ${opts.turn}`)
  return ((turn % 1) + 1) % 1
}

function fallbackOwner(type) {
  if (/^[wb]\+?[A-Z]/.test(type)) return type[0] === 'w' ? 'white' : 'black'
  const head = type.replace(/^\+/, '')[0] || type[0]
  return head === head.toUpperCase() && head !== head.toLowerCase() ? 'white' : 'black'
}

// --- Position parsing ---

function parsePosition(resolved, topo) {
  const setup = resolved.setup
  if (!setup) return {}
  if (DRAWS_OWN_PIECES.has(topo.type)) return {}

  if (typeof setup === 'object' && !Array.isArray(setup)) {
    return setup
  }

  const rows = topo.rows || 8
  const cols = topo.cols || 8
  const vocabulary = resolved.pieces?.vocabulary
  const render = resolved.render || {}
  const posAlpha = render.positionAlphabet || null

  const parseFen = (fen) => {
    if (vocabulary) return parseVocabularyFen(fen, rows, cols, vocabulary, posAlpha)
    return fenToPosition(fen, rows, cols, posAlpha)
  }

  if (Array.isArray(setup)) {
    const first = setup[0]
    if (first && typeof first === 'string' && first.includes('/')) {
      return parseFen(first)
    }
    return {}
  }

  if (typeof setup === 'string' && setup.includes('/')) {
    if (setup.includes(',') && setup.match(/[yrgb][A-Z]/)) return parseFen4(setup, rows, cols, posAlpha)
    if (setup.includes('[')) return parseSfenToPosition(setup, rows, cols, resolved.pieces?.fenMap, posAlpha)
    return parseFen(setup)
  }

  if (topo.type === 'graph' && typeof setup === 'string' && setup.includes(':')) {
    return parseGraphSetup(setup, resolved.vocabulary || {})
  }

  return {}
}

// --- Piece rendering ---

function renderPiecesFromCells(position, cells, tileSize, opts) {
  const pieceImages = opts.pieceImages || {}
  const cellMap = new Map(cells.map(c => [c.id, c]))
  const parts = []
  // An image piece is drawn one cell wide, which is right on a board of tiles
  // and wrong on a board of points: a go stone fills its whole viewBox, so at
  // full spacing the stones meet edge to edge and hide the lines they are
  // standing on. On Alquerque the lines ARE the rules, so a board that covers
  // them is not a board anyone can read (engine#161).
  //
  // Opt-in per board, so the 331 that look right keep looking exactly the same.
  const scale = opts.pieceScale || 1
  const drawSize = tileSize * scale

  // A column of buried pieces reads as one piece unless it says how deep it is.
  // Bashni takes nothing off the board, so a square can hold seven and the
  // player has to be able to see it.
  // Keyed by the same square id the position is keyed by, so there is no second
  // convention to keep in step with the first.
  const depths = opts.columnDepths || null
  for (const [alg, raw] of Object.entries(position)) {
    const cell = cellMap.get(alg)
    if (!cell) continue
    const pos = { x: cell.x, y: cell.y }
    // A grid position holds raw board symbols. Passing one straight through as
    // a piece type meant `w` and `b` both fell to the same fallback key, so
    // every white stone on a Go or Hex board drew as a black one. Resolving
    // the symbol against the vocabulary first recovers the type, the seat and
    // the colour letter.
    const piece = typeof raw === 'object' ? raw : symbolToPiece(String(raw), opts.vocabulary || {})
    const imageKey = pieceImageKey(piece, pieceImages)
    // Drawn all the same, so a board is never missing a piece, but said out
    // loud: a piece wearing another piece's artwork looks like a correct board.
    if (opts.onStandIn && drawsAsStandIn(piece, pieceImages)) opts.onStandIn(alg, raw, imageKey)

    if (pieceImages[imageKey]) {
      const x = pos.x - drawSize / 2, y = pos.y - drawSize / 2
      const surfaceMap = opts.pieceSurfaceMap || {}
      const hasSurface = opts.pieceBorders || surfaceMap[imageKey]
      const rotations = opts.pieceRotations
      // The seat is read off the board symbol, not the piece type: a
      // four-player set writes `yL` and the `y` is the seat. Resolving the
      // symbol to a type first left this with `lance`, no seat, and every
      // rotation on the board was lost.
      const rotSource = piece.symbol ?? piece.type
      const ownerForRot = opts.getOwner ? opts.getOwner(rotSource) : fallbackOwner(rotSource)
      const rot = ((rotations ? (rotations[ownerForRot] || 0) : 0) + (opts.turnAll || 0)) % 360
      if (hasSurface) {
        const surface = opts.pieceSurface?.owners?.[ownerForRot]
        const ownerColors = surface || { fill: opts.pieceBorders?.[ownerForRot] || '#888', stroke: 'rgba(0,0,0,0.3)' }
        parts.push(renderSurfaceSVG('disc', pos.x, pos.y, drawSize, ownerColors, pieceImages[imageKey]))
      } else if (rot) {
        parts.push(`<g transform="rotate(${rot} ${pos.x} ${pos.y})"><image href="${pieceImages[imageKey]}" x="${x}" y="${y}" width="${drawSize}" height="${drawSize}" pointer-events="none"/></g>`)
      } else {
        parts.push(`<image href="${pieceImages[imageKey]}" x="${x}" y="${y}" width="${drawSize}" height="${drawSize}" pointer-events="none"/>`)
      }
    } else if (pieceImages[piece.type]) {
      const x = pos.x - drawSize / 2, y = pos.y - drawSize / 2
      parts.push(`<image href="${pieceImages[piece.type]}" x="${x}" y="${y}" width="${drawSize}" height="${drawSize}" pointer-events="none"/>`)
    } else if (opts.pieceDefs?.[piece.type]) {
      const x = pos.x - drawSize / 2, y = pos.y - drawSize / 2
      parts.push(`<use href="#piece-${piece.type}" x="${x}" y="${y}" width="${drawSize}" height="${drawSize}"/>`)
    }

    const depth = depths ? (depths[alg] || 0) : 0
    if (depth > 1) {
      const bx = pos.x + drawSize * 0.34
      const by = pos.y + drawSize * 0.34
      const r = Math.max(6, drawSize * 0.19)
      parts.push(`<circle cx="${bx}" cy="${by}" r="${r}" fill="#1a1a1a" fill-opacity="0.82"/>`)
      parts.push(`<text x="${bx}" y="${by + r * 0.36}" text-anchor="middle" font-size="${r * 1.25}" font-family="sans-serif" fill="#fff">${depth}</text>`)
    }
  }

  return parts.join('')
}

function collectDefs(position, pieceDefs) {
  if (!pieceDefs) return ''
  const needed = new Set()
  for (const raw of Object.values(position)) {
    const t = typeof raw === 'object' ? raw.type : String(raw)
    if (pieceDefs[t]) needed.add(t)
  }
  if (needed.size === 0) return ''
  const parts = ['<defs>']
  for (const t of needed) parts.push(`<symbol id="piece-${t}" viewBox="0 0 45 45">${pieceDefs[t]}</symbol>`)
  parts.push('</defs>')
  return parts.join('')
}

function renderOverlays(overlays, ctx) {
  const { rows, tileSize, ox, oy } = ctx
  const parts = []
  for (const o of overlays) {
    // A line along square edges (a harbour wall): `corners` are grid corners,
    // [row, col] from the board's top-left corner.
    if (Array.isArray(o.corners) && o.corners.length >= 2) {
      const d = o.corners.map(([r, c], i) => `${i === 0 ? 'M' : 'L'}${ox + c * tileSize},${oy + r * tileSize}`).join(' ')
      parts.push(`<path d="${d}" fill="none" stroke="${o.stroke || '#3a3a3a'}" stroke-width="${o.width || 4}" stroke-linecap="round" stroke-linejoin="round"/>`)
      continue
    }
    if (!o.path || o.path.length < 2) continue
    const points = o.path.map(alg => {
      const col = alg.charCodeAt(0) - 97
      const row = rows - parseInt(alg.slice(1), 10)
      return [ox + col * tileSize + tileSize / 2, oy + row * tileSize + tileSize / 2]
    })
    const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0]},${p[1]}`).join(' ')
    parts.push(`<path d="${d}" fill="none" stroke="${o.stroke || '#5a9ec8'}" stroke-width="${o.width || 3}" stroke-linecap="round" stroke-linejoin="round"/>`)
  }
  return parts.join('')
}

// --- Setup parsers ---

// One walk, three readings. These were three separate functions with three
// copies of the same loop over ranks, digits and brackets, and they disagreed:
// the bracketed one had its own tokeniser and read an uppercase symbol as the
// wrong seat. The walk is `readPosition` in core now, and all that differs
// between them is what a cell becomes.
function positionFromRanks(setup, rows, cols, alphabet, cellValue) {
  const position = {}
  const { cells } = readPosition(setup, { rows })
  for (const { row, col, symbol, promoted } of cells) {
    if (col >= cols) continue
    const file = alphabet ? alphabet[col] : fileLabel(col)
    position[`${file}${rows - row}`] = cellValue(symbol, promoted)
  }
  return position
}

// Uppercase is sente, seat 0, drawn with the `w` artwork. This is the same
// rule as `buildFenMapFromVocabulary` above and as chu-shogi's own fenMap,
// which spells it `C: wxC`. It is stated once because the copy that stated it
// backwards drew six boards with the camps swapped.
function seatPrefix(symbol) {
  return symbol === symbol.toUpperCase() ? 'w' : 'b'
}

export function fenToPosition(fen, rows, cols, alphabet) {
  return positionFromRanks(fen, rows, cols, alphabet, (symbol) => symbol)
}

function parseVocabularyFen(fen, rows, cols, vocabulary, alphabet) {
  return positionFromRanks(fen, rows, cols, alphabet, (symbol) => {
    const entry = vocabulary[symbol]
    if (!entry) return symbol
    return typeof entry === 'string' ? entry : { ...entry }
  })
}

// Bracketed setups: the large shogi variants, whose piece codes are longer
// than a letter. The artwork key is the seat prefix and the code. A symbol the
// variant's `fenMap` names is its own key: the play page writes a live board
// with brackets round every long symbol, and Tamerlane's Pawns (`[PP]`, `[pp]`)
// were drawn with the stand-in until the map was asked first.
function parseSfenToPosition(fen, rows, cols, fenMap = null, alphabet = null) {
  return positionFromRanks(fen, rows, cols, alphabet, (symbol, promoted) =>
    !promoted && fenMap && fenMap[symbol]
      ? symbol
      : seatPrefix(symbol) + (promoted ? '+' : '') + symbol.toUpperCase())
}

// Four-player boards write comma-separated tokens (`3,yR,yN`), which
// `readPosition` reads like any other rank. The token is the artwork key.
function parseFen4(fen4, rows, cols, alphabet = null) {
  return positionFromRanks(fen4, rows, cols, alphabet, (symbol) => symbol)
}

function parseGraphSetup(setup, vocabulary = {}) {
  const position = {}
  for (const entry of setup.split(',')) {
    // An entry ends at whitespace; a position's fields may follow the last.
    const [node, piece] = entry.trim().split(/\s+/)[0].split(':')
    if (node && piece) position[node] = symbolToPiece(piece, vocabulary)
  }
  return position
}

function parseHexPositionString(setup, vocabulary = {}) {
  const position = {}
  const entries = setup.match(/-?\d+,-?\d+:[A-Za-z+]+/g)
  if (!entries) return position
  for (const entry of entries) {
    const colonIdx = entry.lastIndexOf(':')
    position[entry.substring(0, colonIdx)] = symbolToPiece(entry.substring(colonIdx + 1), vocabulary)
  }
  return position
}

function parseTrackSetup(notation) {
  const dark = new Array(24).fill(0)
  const light = new Array(24).fill(0)
  const parsed = { dark, light }
  if (!notation || notation === 'empty') return parsed
  for (const pair of notation.split(',')) {
    const [where, countSymbol] = pair.split(':')
    if (!countSymbol) continue
    // Checkers waiting to enter (`home`) enter as a hit checker does, from the
    // bar, and are drawn there.
    const posStr = where === 'home' ? 'bar' : where
    // `5:1W/B` is a light checker holding a dark one pinned beneath it.
    const match = countSymbol.match(/^(\d+)([WB])(?:\/([WB]))?$/)
    if (!match) continue
    const count = parseInt(match[1], 10)
    const colour = match[2] === 'W' ? 'light' : 'dark'
    // A live position also says who is on the bar and who has borne off.
    if (posStr === 'bar' || posStr === 'off') {
      parsed[posStr] = parsed[posStr] || { light: 0, dark: 0 }
      parsed[posStr][colour] += count
      continue
    }
    const pos = parseInt(posStr, 10)
    if (colour === 'light') light[pos] = count
    else dark[pos] = count
    if (match[3]) {
      parsed.pinned = parsed.pinned || {}
      parsed.pinned[pos] = match[3] === 'W' ? 'light' : 'dark'
    }
  }
  return parsed
}

function parsePitSetup(setup) {
  const pits = [], stores = []
  for (const part of setup.split(';')) {
    if (part.includes(',')) pits.push(...part.split(',').map(Number))
    else stores.push(Number(part))
  }
  return { pits, stores }
}

// --- Zone map builders ---

function buildCellMap(zones, rows, cols) {
  if (!zones) return null
  return zoneCellMap(zones, rows, cols, zones.fill || true)
}


// --- Multi-board compositor ---

function renderMultiBoards(resolved, layers, opts) {
  const topo = resolved.topology || {}
  const render = resolved.render || {}
  const surface = resolved.surface || {}
  const { count, layout, labels, fens, colors: layerColors } = layers

  const gap = layout === 'horizontal' ? 20 : 12
  const labelH = 18
  const ts = render.cellSize || 40
  const rows = topo.rows || 8
  const cols = topo.cols || 8
  const innerPad = 24
  const boardW = cols * ts + innerPad * 2
  const boardH = rows * ts + innerPad * 2
  const pad = 4

  let totalW, totalH
  if (layout === 'horizontal') {
    totalW = count * boardW + (count - 1) * gap + pad * 2
    totalH = boardH + pad * 2 + labelH
  } else {
    totalW = boardW + pad * 2
    totalH = count * (boardH + labelH) + (count - 1) * gap + pad * 2
  }

  const parts = []
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}">`)

  for (let i = 0; i < count; i++) {
    let ox, oy
    if (layout === 'horizontal') {
      ox = pad + i * (boardW + gap)
      oy = pad + labelH
    } else {
      // Each board sits under its own label, the first included: from the
      // top edge the first label was drawn at y = 0, above the picture.
      ox = pad
      oy = pad + labelH + i * (boardH + labelH + gap)
    }

    const labelX = ox + boardW / 2
    const labelY = oy - 4
    parts.push(`<text x="${labelX}" y="${labelY}" text-anchor="middle" font-size="11" fill="#333" font-family="system-ui">${labels[i] || 'Board ' + (i + 1)}</text>`)

    const lc = layerColors && layerColors[i]
    const boardColors = lc
      ? { ...surface.colors, 'cell-light': lc['cell-light'] || lc.lightSquare || '#f0d9b5', 'cell-dark': lc['cell-dark'] || lc.darkSquare || '#b58863' }
      : surface.colors || {}

    const fen = fens && fens[i]

    let layerOps = render.ops
    if (layerOps && lc) {
      layerOps = layerOps.map(op => {
        if (op.op === 'cells' && op.pattern === 'checkered') {
          return { ...op, light: boardColors['cell-light'], dark: boardColors['cell-dark'] }
        }
        return op
      })
    }

    // A board's shape is every level's shape: voids are declared once for
    // the plane and the topology repeats them on each level (engine#181), so
    // each level is drawn with them too.
    const layerResolved = {
      topology: { type: 'grid', rows, cols, layout: topo.layout, ...(topo.voids && { voids: topo.voids }) },
      surface: { colors: boardColors },
      render: { cellSize: ts, ops: layerOps, labels: render.labels, inset: render.inset, insetFactor: render.insetFactor, idStyle: render.idStyle, ...(render.zones && { zones: render.zones }) },
      setup: fen || null,
      pieces: resolved.pieces,
    }

    const layerSvg = renderFromEngine(layerResolved, opts)
    if (!layerSvg) continue

    const innerStart = layerSvg.indexOf('>') + 1
    const innerEnd = layerSvg.lastIndexOf('</svg>')
    let innerContent = layerSvg.slice(innerStart, innerEnd)

    // Each board is rendered on its own and knows nothing of the others, so
    // every one of them called its top-left square `a8`. Two boards answering
    // to one id is a board you cannot click: Alice Chess drew both and every
    // square on the second belonged, as far as the page was concerned, to the
    // first. The layer goes into the id itself - `a8` and `a8-2` - which is
    // what js/play-cells.js reads back.
    if (i > 0) {
      innerContent = innerContent.replace(/data-sq="([^"]+)"/g, `data-sq="$1-${i + 1}"`)
    }

    parts.push(`<g transform="translate(${ox},${oy})" data-layer="${i}">`)
    parts.push(innerContent)
    parts.push('</g>')
  }

  parts.push('</svg>')
  return parts.join('\n')
}
