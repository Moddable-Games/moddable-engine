import { fileNames, readPosition } from '../../core/index.js'
// Loading a FEN and applying a move is the one operation every puzzle consumer
// needs and every consumer has so far reimplemented as string surgery on the
// FEN itself. Those hand-rolled mutators lose castling rights, forget to move
// the rook, leave the en-passant-captured pawn on the board and never touch the
// clocks. The engine already knows all of that — it is the thing that generates
// the moves — so the position after a move is computed by playing the move in a
// real game and serialising the result, not by editing a string.
//
// Everything here is board-size and vocabulary agnostic: dimensions come from
// the variant's topology and piece letters come from the plugin's vocabulary,
// so Grand Chess (10x10, files a..j, chancellor promotions) round-trips on the
// same code path as standard chess.

import { createGameForFamily } from './play.js'
import { moveToSAN } from '../../plugins/chess/index.js'

const WHITE = 0

export function createGameForVariant(family, variant, opts = {}) {
  return createGameForFamily(family, { variant, rngSeed: opts.rngSeed ?? 1 })
}

function pluginOf(game) {
  const plugins = game.raw.registry.getPlugins()
  return plugins.find(p => p.sliceName === game.getState().family) || plugins[0]
}

function dimsOf(game) {
  const topo = game.topology
  if (!topo || topo.rows === undefined) {
    throw new Error('FEN support requires a grid topology')
  }
  return { rows: topo.rows, cols: topo.cols, files: topo.files || null }
}

function tryDimsOf(game) {
  const topo = game.topology
  if (!topo || topo.rows === undefined) return null
  return { rows: topo.rows, cols: topo.cols, files: topo.files || null }
}

/** a1-style square id -> board index. Files run a.. beyond h, or are the
 *  board's own (`files`); ranks may be 2 digits. */
function squareToIndex(square, rows, cols, files = null) {
  const match = /^([a-z])(\d+)$/.exec(square)
  if (!match) return null
  const c = fileNames(files).index(match[1])
  const r = rows - parseInt(match[2], 10)
  if (c < 0 || c >= cols || r < 0 || r >= rows) return null
  return r * cols + c
}

function indexToSquare(index, rows, cols, files = null) {
  const r = Math.floor(index / cols)
  const c = index % cols
  return fileNames(files).label(c) + (rows - r)
}

/** Split "e2e4" / "i7h8q" / "c10g10" into from/to/promotion without assuming 8x8. */
function parseUci(uci, rows, cols, files = null) {
  const match = /^([a-z]\d+?)([a-z]\d+?)([a-zA-Z])?$/.exec(String(uci))
  if (!match) return null
  const from = squareToIndex(match[1], rows, cols, files)
  const to = squareToIndex(match[2], rows, cols, files)
  if (from === null || to === null) return null
  return { from, to, promotion: match[3] || null }
}

// A vocabulary symbol longer than one character is written bracketed, which is
// how the large shogi variants address 29 or more piece types on one board.
// Written raw, `LN` reads back as an `L` and an `N`: Dai Shogi exported a FEN
// whose every row was twice too long and re-imported as a different position.
function encodeSymbol(sym) {
  return String(sym).length > 1 ? `[${sym}]` : String(sym)
}

function symbolToType(vocabulary, letter) {
  const lower = letter.toLowerCase()
  for (const [type, def] of Object.entries(vocabulary)) {
    for (const symbol of Object.values(def.symbols || {})) {
      if (String(symbol).toLowerCase() === lower) return type
    }
  }
  return null
}

/**
 * Load a full FEN into a live game. Board comes through the topology's own
 * parser (so the plugin's vocabulary decides what every letter means), and the
 * remaining fields land in the slice keys the plugin actually reads.
 */
export function loadFen(game, fen) {
  const topo = game.topology
  const plugin = pluginOf(game)
  const state = game.getState()

  if (topo && !topo.rows && topo.parsePosition) {
    return loadFenHex(game, fen, topo, plugin)
  }

  const { rows, cols, files } = dimsOf(game)
  const parts = String(fen).trim().split(/\s+/)

  if (state.slice.hands && !plugin.config?.castling) {
    return loadFenWithHands(game, fen, parts, topo, plugin, rows, cols)
  }

  const [boardPart, turnPart = 'w', castlingPart = '-', epPart = '-', halfPart = '0', fullPart = '1'] = parts

  const board = topo.parsePosition(boardPart, plugin.vocabulary)
  const previous = state.slice
  const slice = { ...previous, board, halfmoveClock: Number(halfPart) || 0, fullmoveNumber: Number(fullPart) || 1 }

  if ('castlingRights' in previous || plugin.config?.castling) {
    slice.castlingRights = {
      0: { king: castlingPart.includes('K'), queen: castlingPart.includes('Q') },
      1: { king: castlingPart.includes('k'), queen: castlingPart.includes('q') },
    }
  }

  if ('enPassantTarget' in previous || plugin.config?.enPassant) {
    const target = epPart === '-' ? null : squareToIndex(epPart, rows, cols, files)
    slice.enPassantTarget = target
    slice.enPassantPawn = target === null ? null : findEnPassantPawn(board, target, cols, turnPart === 'w' ? 1 : 0, plugin)
  }

  const turnIndex = turnPart === 'b' ? 1 : WHITE
  game.loadState({ slice, players: { ...game.getState().players, currentIndex: turnIndex } })
  return game
}

function loadFenWithHands(game, fen, parts, topo, plugin, rows, cols) {
  const [boardPart, turnPart = 'w', handPart = '-', halfPart = '0', fullPart = '1'] = parts
  const board = parseBoardWithPromotions(boardPart, topo, plugin, rows, cols)
  const previous = game.getState().slice
  const hands = parseHands(handPart, plugin.vocabulary, previous.hands.length)
  const slice = { ...previous, board, hands, halfmoveClock: Number(halfPart) || 0, fullmoveNumber: Number(fullPart) || 1 }
  const turnIndex = turnPart === 'b' ? 1 : WHITE
  game.loadState({ slice, players: { ...game.getState().players, currentIndex: turnIndex } })
  return game
}

function parseBoardWithPromotions(boardPart, topo, plugin, rows, cols) {
  if (!boardPart.includes('+')) return topo.parsePosition(boardPart, plugin.vocabulary)

  const vocabulary = plugin.vocabulary || {}
  const fromSym = new Map()
  for (const [type, def] of Object.entries(vocabulary)) {
    if (def.symbols) {
      for (const [owner, symbol] of Object.entries(def.symbols)) {
        fromSym.set(symbol, { type, owner: /^\d+$/.test(owner) ? parseInt(owner, 10) : owner })
      }
    }
  }

  const promotionMap = plugin.config?.promotionMap || null
  function getPromotedType(type) {
    if (promotionMap) return promotionMap[type] || null
    if (type.startsWith('promoted_')) return null
    if (type === (plugin.config?.royalType || 'king') || type === 'gold') return null
    return `promoted_${type}`
  }

  const cells = new Array(rows * cols).fill(null)
  // The walk is `readPosition`; this decides only what a cell becomes. The
  // hand-rolled loop that used to be here had brackets bolted on separately
  // from the three other copies of the same walk.
  for (const { row, col, symbol, promoted } of readPosition(boardPart, { rows }).cells) {
    if (col >= cols) continue
    const piece = fromSym.get(symbol)
    if (!piece) continue
    if (promoted) {
      const pType = getPromotedType(piece.type)
      cells[row * cols + col] = { type: pType || piece.type, owner: piece.owner }
    } else {
      cells[row * cols + col] = { ...piece }
    }
  }
  return cells
}

function parseHands(handPart, vocabulary, playerCount) {
  const hands = Array.from({ length: playerCount }, () => [])
  if (handPart === '-') return hands

  const fromSym = new Map()
  for (const [type, def] of Object.entries(vocabulary)) {
    if (def.symbols) {
      for (const [owner, symbol] of Object.entries(def.symbols)) {
        fromSym.set(symbol, { type, owner: /^\d+$/.test(owner) ? parseInt(owner, 10) : owner })
      }
    }
  }

  let count = 0
  for (let i = 0; i < handPart.length; i++) {
    const ch = handPart[i]
    if (ch >= '0' && ch <= '9') {
      count = count * 10 + parseInt(ch, 10)
      continue
    }
    const piece = fromSym.get(ch)
    if (piece) {
      const n = count || 1
      for (let j = 0; j < n; j++) hands[piece.owner].push(piece.type)
    }
    count = 0
  }
  return hands
}

function loadFenHex(game, fen, topo, plugin) {
  const parts = String(fen).trim().split(/\s+/)
  const [boardPart, turnPart = 'w', halfPart = '0', fullPart = '1'] = parts
  const board = topo.parsePosition(boardPart, plugin.vocabulary)
  const previous = game.getState().slice
  const slice = { ...previous, board, halfmoveClock: Number(halfPart) || 0, fullmoveNumber: Number(fullPart) || 1 }
  const turnIndex = turnPart === 'b' ? 1 : WHITE
  game.loadState({ slice, players: { ...game.getState().players, currentIndex: turnIndex } })
  return game
}

function findEnPassantPawn(board, target, cols, owner, plugin) {
  const pawnType = plugin.config?.pawnType || 'pawn'
  for (const candidate of [target - cols, target + cols]) {
    const cell = board[candidate]
    if (cell && cell.owner === owner && cell.type === pawnType) return candidate
  }
  return null
}

function findWrittenMove(game, notation) {
  let wanted
  try { wanted = JSON.parse(notation) } catch { return null }
  const matches = game.getLegalMoves().filter(move =>
    Object.entries(wanted).every(([key, value]) => JSON.stringify(move[key]) === JSON.stringify(value)))
  return matches[0] || null
}

// A move as `findLegalMove` reads it back when it has no square notation. Given
// the legal moves, only the fields that pick it out among them are written:
// what a move-list derives for itself - the stones a Go move would capture -
// is not part of saying which move it is, and a record that wrote it could not
// be read back where the derivation differs.
const IDENTIFYING_FIELDS = ['action', 'from', 'to', 'coord', 'pit', 'pos', 'type', 'promotion', 'remove']

export function writeMove(move, legal = null) {
  const own = {}
  for (const key of Object.keys(move).sort()) {
    const value = move[key]
    if (value === undefined || typeof value === 'function') continue
    own[key] = value
  }
  if (!Array.isArray(legal) || !legal.length) return JSON.stringify(own)
  const order = [...IDENTIFYING_FIELDS.filter(k => k in own), ...Object.keys(own).filter(k => !IDENTIFYING_FIELDS.includes(k))]
  const chosen = {}
  const matches = () => legal.filter(m => Object.entries(chosen).every(([k, v]) => JSON.stringify(m[k]) === JSON.stringify(v)))
  for (const key of order) {
    if (matches().length === 1) break
    chosen[key] = own[key]
  }
  const sorted = {}
  for (const key of Object.keys(chosen).sort()) sorted[key] = chosen[key]
  return JSON.stringify(sorted)
}

/**
 * A puzzle's position loaded into a game. A position a FEN carries exactly is
 * given as `position`; one it cannot carry - seed counts, a morris board, hex
 * stones, a Landlord's Game table - is given as `state`, the engine's own
 * snapshot, which is faithful by construction. The one reader for both, used by
 * the generator, the merge, the rating and the tests.
 */
export function loadPuzzle(game, record) {
  if (record.state) {
    game.loadState(structuredClone(record.state))
    return game
  }
  return loadFen(game, record.position || record.fen)
}

/** Serialise a live game back to a full FEN. */
export function toFen(game) {
  const topo = game.topology
  const plugin = pluginOf(game)
  const state = game.getState()
  const slice = state.slice

  if (topo && !topo.rows && topo.serializePosition) {
    return toFenHex(game, topo, plugin, slice)
  }

  const { rows, cols, files } = dimsOf(game)
  const boardPart = serializeBoardWithPromotions(slice.board, topo, plugin, rows, cols)
  const turnPart = playerIndex(game) === WHITE ? 'w' : 'b'

  if (slice.hands && !plugin.config?.castling) {
    const handPart = serializeHands(slice.hands, plugin.vocabulary)
    return [boardPart, turnPart, handPart, slice.halfmoveClock ?? 0, slice.fullmoveNumber ?? 1].join(' ')
  }

  let castlingPart = '-'
  if (slice.castlingRights) {
    const rights = [
      slice.castlingRights[0]?.king ? 'K' : '',
      slice.castlingRights[0]?.queen ? 'Q' : '',
      slice.castlingRights[1]?.king ? 'k' : '',
      slice.castlingRights[1]?.queen ? 'q' : '',
    ].join('')
    castlingPart = rights || '-'
  }

  // A pawn advance of three or more cells leaves a list of crossed cells;
  // FEN's field holds one square, so it names the first.
  const epPart = slice.enPassantTarget === null || slice.enPassantTarget === undefined
    ? '-'
    : indexToSquare([].concat(slice.enPassantTarget)[0], rows, cols, files)

  return [
    boardPart,
    turnPart,
    castlingPart,
    epPart,
    slice.halfmoveClock ?? 0,
    slice.fullmoveNumber ?? 1,
  ].join(' ')
}

function serializeBoardWithPromotions(board, topo, plugin, rows, cols) {
  const hasPromoted = board.some(c => c && typeof c.type === 'string' && c.type.startsWith('promoted_'))
  if (!hasPromoted) return topo.serializePosition(board, plugin.vocabulary)

  const vocabulary = plugin.vocabulary || {}
  const rowStrings = []
  for (let r = 0; r < rows; r++) {
    let rowStr = ''
    let empty = 0
    for (let c = 0; c < cols; c++) {
      const cell = board[r * cols + c]
      if (cell === null || cell === undefined) {
        empty++
      } else {
        if (empty > 0) { rowStr += String(empty); empty = 0 }
        if (typeof cell.type === 'string' && cell.type.startsWith('promoted_')) {
          const baseType = cell.type.slice('promoted_'.length)
          const entry = vocabulary[baseType]
          const sym = entry?.symbols?.[cell.owner]
          rowStr += sym ? '+' + encodeSymbol(sym) : '?'
        } else {
          const entry = vocabulary[cell.type]
          const sym = entry?.symbols?.[cell.owner]
          rowStr += sym ? encodeSymbol(sym) : '?'
        }
      }
    }
    if (empty > 0) rowStr += String(empty)
    rowStrings.push(rowStr)
  }
  return rowStrings.join('/')
}

function serializeHands(hands, vocabulary) {
  let result = ''
  for (let owner = 0; owner < hands.length; owner++) {
    const hand = hands[owner]
    if (!hand || hand.length === 0) continue
    const counts = {}
    for (const type of hand) {
      counts[type] = (counts[type] || 0) + 1
    }
    for (const [type, count] of Object.entries(counts)) {
      const entry = vocabulary[type]
      const sym = entry?.symbols?.[owner]
      if (!sym) continue
      if (count > 1) result += String(count)
      result += sym
    }
  }
  return result || '-'
}

function toFenHex(game, topo, plugin, slice) {
  const boardPart = topo.serializePosition(slice.board, plugin.vocabulary)
  const turnPart = playerIndex(game) === WHITE ? 'w' : 'b'
  return [boardPart, turnPart, slice.halfmoveClock ?? 0, slice.fullmoveNumber ?? 1].join(' ')
}

function playerIndex(game) {
  const players = game.getState().players
  return players && typeof players.currentIndex === 'number' ? players.currentIndex : WHITE
}

/**
 * Find the engine's own move object for a move string among the legal moves.
 * UCI is the pool's usual notation; the six historical records carry SAN, so
 * both are accepted. Bare-square notation ("d3") matches placement moves
 * (reversi, go) where the move has no from-square.
 * Returns null when the move is not legal — callers decide whether that is a
 * data defect or an expected skip.
 */
export function findLegalMove(game, notation) {
  // A move with no square notation - a mancala sow, a morris placement, a hex
  // stone - is written as the move itself, and names a legal move whose fields
  // it states. Fields it leaves out are free: a morris puzzle states where to
  // go and leaves which man the mill removes to the solver.
  if (typeof notation === 'string' && notation.trim().startsWith('{')) return findWrittenMove(game, notation)
  const dims = tryDimsOf(game)
  if (!dims) {
    return findHexMove(game, notation)
  }
  const { rows, cols, files } = dims
  const parsed = parseUci(notation, rows, cols, files)
  if (!parsed) {
    const placement = findPlacementMove(game, notation, rows, cols, files)
    if (placement) return placement
    return findSanMove(game, notation)
  }
  const plugin = pluginOf(game)
  const wanted = parsed.promotion ? symbolToType(plugin.vocabulary, parsed.promotion) : null
  const candidates = game.getLegalMoves()
    .filter(m => m.from === parsed.from && m.to === parsed.to)
  if (candidates.length === 0) return null
  if (wanted) {
    const exact = candidates.find(m => m.promotion === wanted)
    if (exact) return exact
  }
  const plain = candidates.find(m => !m.promotion)
  return plain || candidates[0]
}

function findPlacementMove(game, notation, rows, cols, files = null) {
  const target = squareToIndex(notation, rows, cols, files)
  if (target === null) return null
  const candidates = game.getLegalMoves()
    .filter(m => m.from === undefined && (m.coord === target || m.to === target))
  if (candidates.length === 0) return null
  return candidates[0]
}

function findHexMove(game, notation) {
  const legal = game.getLegalMoves()
  const sepIdx = notation.indexOf('>')
  if (sepIdx !== -1) {
    const from = notation.slice(0, sepIdx)
    const to = notation.slice(sepIdx + 1)
    const match = legal.find(m => m.from === from && m.to === to)
    if (match) return match
  }
  const match = legal.find(m => m.from === notation || m.to === notation)
  return match || null
}

/** SAN match, using the engine's own notation writer so disambiguation agrees. */
function findSanMove(game, san) {
  const wanted = String(san).replace(/[+#!?]+$/, '')
  const board = game.getState().slice.board
  const legal = game.getLegalMoves()
  if (!legal.length || legal[0].from === undefined) return null
  for (const move of legal) {
    try {
      const written = moveToSAN(move, board, game.topology, legal).replace(/[+#!?]+$/, '')
      if (written === wanted) return move
    } catch { continue }
  }
  return null
}

/** Play a UCI (or SAN) move through the engine. Throws when it is not legal. */
function applyMoveNotation(game, notation) {
  const move = findLegalMove(game, notation)
  if (!move) {
    throw new Error(`Move "${notation}" is not legal in ${toFen(game)}`)
  }
  const result = game.applyMove(move)
  if (result && result.ok === false) {
    throw new Error(`Move "${notation}" rejected by the engine: ${result.reason}`)
  }
  return { move, result }
}

/**
 * The whole point of this module: given a FEN and a UCI move, return the FEN of
 * the resulting position, computed by the engine that owns the rules.
 */
export function fenAfterMove(family, variant, fen, uci, opts = {}) {
  const game = createGameForVariant(family, variant, opts)
  loadFen(game, fen)
  applyMoveNotation(game, uci)
  return toFen(game)
}
