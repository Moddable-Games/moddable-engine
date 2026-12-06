// Serialising the live board back to a setup string is the half of the render
// loop that decides whether a piece is drawn at all. It is driven entirely by
// the vocabulary the plugin declares, which is the same vocabulary the
// variant's frontmatter uses, so the symbols emitted here are the ones the
// piece set resolves.
//
// This lives in a package rather than in the play page because it is the part
// worth testing: when it was inline browser code, draughts men serialised to
// symbols that resolved to chess artwork and nothing caught it.

import { writePosition, writeTokenPositions } from '../../core/index.js'

export function cellToSymbol(cell, vocabulary = {}) {
  if (cell === null || cell === undefined) return null

  // Go keeps bare colour strings; owner 0 is the first declared player.
  if (typeof cell === 'string') {
    const stone = vocabulary.stone || Object.values(vocabulary)[0]
    return stone?.symbols?.[cell === 'black' ? 0 : 1] ?? null
  }

  // Reversi keeps raw owner indices against a single piece type.
  if (typeof cell === 'number') {
    const only = Object.values(vocabulary)[0]
    return only?.symbols?.[cell] ?? null
  }

  const entry = vocabulary[cell.type]
  if (entry) return entry.symbols?.[cell.owner] ?? null

  // Shogi models a promoted piece as its own type. The canonical notation
  // writes it as the base symbol behind a "+".
  if (typeof cell.type === 'string' && cell.type.startsWith('promoted_')) {
    const base = vocabulary[cell.type.slice('promoted_'.length)]
    const symbol = base?.symbols?.[cell.owner]
    return symbol ? `+${symbol}` : null
  }

  return null
}

// A board whose occupied cells are all numbers is a count board. Checked by
// shape rather than by family name, so a new sowing game needs no edit here.
function isCountBoard(board) {
  if (!Array.isArray(board) || board.length === 0) return false
  let seen = 0
  for (const cell of board) {
    if (cell === null || cell === undefined) continue
    if (typeof cell !== 'number') return false
    seen++
  }
  return seen > 0
}

// The board is laid out as every pit, then the stores: for kalah,
// [ ...6 pits, ...6 pits, store0, store1 ]. The corpus writes the same
// position as "4,4,4,4,4,4;0;4,4,4,4,4,4;0", which is what the renderer parses,
// so this is a regrouping rather than a translation.
function pitBoardToSetup(board, slice, topo) {
  const counts = board.map(n => Number(n) || 0)
  // Oware and ayo have no store on the board: captured seeds are held to the
  // side, in `slice.held`. Writing a zero there regardless meant a player
  // could take twenty seeds and the board would show none of them, so there
  // was no way to see who was winning a game whose win condition is exactly
  // that count.
  const heldAside = Array.isArray(slice?.held) ? slice.held : null
  // A side is a row of pits in every variant but Bao, which gives each player
  // two. Taking `cols` as the side length there wrote three groups of eight and
  // dropped the last eight pits entirely, so half of Bao's board serialised to
  // nothing and the renderer drew it empty.
  const rowsPerSide = topo.rows ? Math.max(1, Math.round(topo.rows / 2)) : 1
  const perSide = topo.pitsPerSide
    || ((topo.cols || Math.trunc(counts.length / 2)) * rowsPerSide)
  if (!perSide) return counts.join(',')

  const sides = Math.max(2, Math.round(counts.length / perSide) - 1 || 2)
  const pitTotal = perSide * sides
  const pits = counts.slice(0, pitTotal)
  const stores = counts.slice(pitTotal)

  const parts = []
  for (let side = 0; side < sides; side++) {
    parts.push(pits.slice(side * perSide, (side + 1) * perSide).join(','))
    // Where the board has no store, the seeds a player is holding go in the
    // same slot: it is the same quantity, and the renderer draws it in the
    // same bowl.
    parts.push(String(stores[side] ?? heldAside?.[side] ?? 0))
  }
  return parts.join(';')
}

// Checkers counted per point: every occupied cell has a numeric `count`.
function isStackBoard(board) {
  if (!board || Array.isArray(board)) return false
  let seen = 0
  for (const cell of Object.values(board)) {
    if (cell === null || cell === undefined) continue
    if (typeof cell !== 'object' || typeof cell.count !== 'number') return false
    seen++
  }
  return seen > 0
}

function stackBoardToSetup(board, slice) {
  const letter = side => (side === 1 ? 'B' : 'W')
  const colourOf = cell => (cell.side !== undefined ? cell.side : cell.owner)
  const points = []
  const extras = []
  for (const [id, cell] of Object.entries(board)) {
    if (!cell || !cell.count) continue
    const point = /^point-(\d+)$/.exec(id)
    const bar = /^bar-(\d+)$/.exec(id)
    if (point) {
      const pinned = cell.under !== undefined && cell.under !== null ? `/${letter(cell.under)}` : ''
      points.push([Number(point[1]) - 1, `${Number(point[1]) - 1}:${cell.count}${letter(colourOf(cell))}${pinned}`])
    } else if (bar) {
      extras.push(`bar:${cell.count}${letter(colourOf(cell))}`)
    }
  }
  points.sort((a, b) => a[0] - b[0])
  const off = Array.isArray(slice?.off) ? slice.off.map((n, side) => `off:${n}${letter(side)}`) : []
  return [...points.map(p => p[1]), ...extras, ...off].join(',')
}

// Cell names compared with their numbers as numbers: n2 before n10.
const cellOrder = new Intl.Collator('en', { numeric: true }).compare

// A plugin whose state the board notation cannot carry (a race game's stacks,
// routes and reserve) says so with `positionFields(slice)`, and what it returns
// is written after the board, separated by a space as a FEN's fields are. The
// readers stop at that space, so the board still draws (engine#206).
export function boardToSetup(slice, topo = {}, vocabulary = {}, opts = {}) {
  const board = boardOnlyToSetup(slice, topo, vocabulary, opts)
  const fields = typeof opts.plugin?.positionFields === 'function' ? opts.plugin.positionFields(slice) : null
  if (!fields || typeof board !== 'string') return board
  return board ? `${board} ${fields}` : fields
}

function boardOnlyToSetup(slice, topo = {}, vocabulary = {}, opts = {}) {
  const board = slice.board || []

  // A sowing board holds seed counts, not pieces. Running integers through FEN
  // serialisation produced "2sS2/2sS2" - a piece letter per pit, arrived at by
  // treating a number as a cell - and the pit renderer, handed that, drew its
  // default empty board. Every mancala variant showed twelve empty pits on the
  // play page while the engine had the seeds all along.
  //
  // The format is the one the corpus already writes:
  //   4,4,4,4,4,4;0;4,4,4,4,4,4;0
  if (topo.type === 'pit' || isCountBoard(board)) {
    return pitBoardToSetup(board, slice, topo)
  }

  // A layered board is written one plane at a time, because that is what the
  // renderer draws and what the corpus already writes - Alice Chess gives its
  // two boards as two FENs. Serialising all 128 cells into one string produced
  // a position no grid could lay out, and the multi-board renderer, which only
  // fires on an array, never ran: the game played on two boards and the page
  // drew one.
  if (topo.layers > 1 && Array.isArray(board) && topo.rows && topo.cols) {
    const plane = topo.rows * topo.cols
    const planeTopo = { ...topo, layers: 1 }
    // A board played by its own seats (`layerSeats`) is written as the ordinary
    // FEN it was read from: its seats become White and Black again.
    const seatsOf = (layer) => (Array.isArray(topo.layerSeats) ? topo.layerSeats[layer] : null)
    const asBoardSides = (cells, seats) => (seats
      ? cells.map(cell => (cell && seats.includes(cell.owner) ? { ...cell, owner: seats.indexOf(cell.owner) } : cell))
      : cells)
    return Array.from({ length: topo.layers }, (_, layer) =>
      boardOnlyToSetup({ ...slice, board: asBoardSides(board.slice(layer * plane, (layer + 1) * plane), seatsOf(layer)) },
        planeTopo, vocabulary, opts))
  }

  // A track game keeps its players on the track, not in cells: landlords holds
  // forty nulls in `board` from start to finish and its tokens in `positions`.
  // Serialising the board gave an empty string, so the renderer was handed a
  // board with nobody on it and drew exactly that. A plugin whose players
  // own things on squares (houses) lists them with `trackHoldings(slice)`.
  if (topo.type === 'track' && Array.isArray(slice?.positions)) {
    const holdings = typeof opts.plugin?.trackHoldings === 'function' ? opts.plugin.trackHoldings(slice) : []
    return writeTokenPositions(slice.positions, holdings || [])
  }

  // A track that stacks checkers keeps a count on each point, keyed `point-N`,
  // with each side's bar beside them. It is written the way the corpus writes
  // such a position - `0:2W,5:5B` - followed by the bar and the checkers borne
  // off, and a checker pinned beneath another as `5:1W/B`. The letter is the
  // cell's colour (`side`), which is not always its seat: a game can seat more
  // players than it has colours.
  if (topo.type === 'track' && isStackBoard(board)) return stackBoardToSetup(board, slice)

  // A board kept as an object may still be a grid: the race games key their
  // cells by the grid's own index. Written as coordinates, the grid renderer
  // read nothing and drew an empty board, so a grid-indexed board goes the
  // FEN way like an array does.
  const gridIndexed = !Array.isArray(board) && topo.rows && topo.cols &&
    Object.keys(board).every(key => /^\d+$/.test(key))
  if (!Array.isArray(board) && !gridIndexed) {
    const entries = []
    // In the board's cell order, not the order the keys happen to be in. A
    // board that holds only its occupied cells (the hop games) re-adds a piece
    // at the end when it moves, so the same position came out as a different
    // string after a move and again after reloading it (engine#202).
    for (const coord of Object.keys(board).sort(cellOrder)) {
      const cell = board[coord]
      // `if (!cell)` drops seat 0, because seat 0 is the number 0. Hex and
      // morris store the owner index directly in the cell, so every one of the
      // first player's stones vanished on the way to the renderer and only the
      // second player's appeared on the board.
      if (cell === null || cell === undefined || cell === '') continue
      const sym = cellToSymbol(cell, vocabulary)
      if (sym) entries.push(`${coord}:${sym}`)
    }
    return entries.join(',')
  }
  const cols = topo.cols || Math.round(Math.sqrt(board.length))
  const rows = topo.rows || Math.round(board.length / cols)
  const players = opts.players || []

  // The four-player format exists to write down four OWNERS. Seating four
  // people is not the same thing: pair play seats four and gives them two
  // colours, and a Go stone records the colour rather than who placed it. Such
  // a board has nothing extra to encode, and writing it in the wider format
  // produced a position the renderer read back wrong.
  const ownersInPlay = new Set()
  for (const cell of Array.isArray(board) ? board : Object.values(board)) {
    if (cell && typeof cell === 'object' && cell.owner !== undefined) ownersInPlay.add(cell.owner)
  }
  if (players.length > 2 && ownersInPlay.size > 2) {
    return boardToFen4(board, rows, cols, vocabulary, players)
  }

  // `writePosition` brackets a symbol longer than one character. Dai Shogi's
  // vocabulary is two-character codes, and written raw `LN` reads back as an
  // `L` and an `N`, so every row served to the renderer was twice too long and
  // the board came back with pieces that were never on it.
  const ranks = []
  for (let r = 0; r < rows; r++) {
    const cells = []
    for (let c = 0; c < cols; c++) cells.push(cellToSymbol(board[r * cols + c], vocabulary) || null)
    ranks.push(cells)
  }
  // A promoted piece is written `+P`, the marker outside any brackets, which
  // is how the plugins read it. Without `promotion` it came out as `[+P]` and
  // loaded back unpromoted (engine#202).
  return writePosition(ranks, { promotion: true })
}

function boardToFen4(board, rows, cols, vocabulary, players) {
  const ranks = []
  for (let r = 0; r < rows; r++) {
    const tokens = []
    for (let c = 0; c < cols; c++) {
      const cell = board[r * cols + c]
      if (!cell) { tokens.push(null); continue }
      // Not every family stores a piece as an object. Go holds a stone as its
      // colour, and this path is taken whenever a game seats more than two -
      // which pair play does, with four seats and two colours. `cellToSymbol`
      // already knows how each family writes a cell down; this branch had its
      // own copy of that knowledge and it only covered piece objects, so the
      // first stone placed in a four-seat Go game threw on `cell.type[0]`.
      const shared = cellToSymbol(cell, vocabulary)
      if (shared) { tokens.push(shared); continue }
      if (typeof cell !== 'object') { tokens.push(null); continue }
      const entry = vocabulary[cell.type]
      const ownerSym = entry?.symbols?.[String(cell.owner)]
      if (ownerSym) {
        tokens.push(ownerSym)
      } else {
        const prefix = players[cell.owner]?.[0]?.toLowerCase() || 'w'
        const letter = entry?.symbols?.['0'] || cell.type[0].toUpperCase()
        tokens.push(prefix + letter)
      }
    }
    ranks.push(tokens)
  }
  return writePosition(ranks, { commas: true })
}

// Every symbol boardToSetup can emit, so a test can assert each one resolves to
// artwork rather than discovering it at render time.
export function emittableSymbols(vocabulary = {}) {
  const symbols = []
  for (const [type, def] of Object.entries(vocabulary)) {
    for (const [owner, symbol] of Object.entries(def.symbols || {})) {
      symbols.push({ type, owner: Number(owner), symbol })
    }
  }
  return symbols
}
