// What a piece is worth by how far it moves, and what a position is worth by
// where its pieces stand: the two things a family's count of material cannot
// know about a board or a piece it was not written for.
//
// A family's count knows its own pieces and gives any other a Pawn's worth, so
// on a board of pieces of its own (Gygax Chess's Mage and Warrior alike, or
// Taikyoku Shogi's two hundred types) the search would trade anything for
// anything. A piece is worth what it reaches instead: the moves it has from a
// spread of cells on an empty board, which gives an orthodox Queen, Rook and
// Pawn close to their usual values.
//
// A search that counts material alone has no reason to move a piece that is
// not about to capture, and armies on a large board shuffle in place until the
// quiet-move limit draws the game. Each step between a piece and the nearest
// royal it plays against counts against its side, so pieces with nothing to
// take close in. What closes in must not be what covers its own royal: each
// piece touching a royal of its own side counts for that side, so a search too
// shallow to see the seat that would strike still sees what it gives up by
// moving the cover.

export const UNVALUED = 100
const PER_MOVE = 35
// The most a piece is worth by its reach: well below a royal and far below
// what a search counts as a win. Taikyoku Shogi's Hook Mover reaches most of
// its 36×36 board, and counted by its moves it was worth four Kings.
const MAX_VALUE = 3000
// Cells a reach is averaged over: every cell up to 64, then a spread of them.
// The largest boards take fewer, since every type is valued on the first
// move: at 64 cells, Taikyoku's two hundred types took a quarter of a second,
// most of a move's time at the easiest level.
const SAMPLE_CELLS = 64
const SAMPLE_CELLS_LARGE = 16
const LARGE_BOARD = 256
const PULL = 4
const SHELTER = 60

// `movesFrom(cell, board, type)` lists the moves a piece of `type` has from
// `cell`, where it stands alone on `board` (placed there, and taken off
// after, by this function). What counts is the cells they reach: a
// bent slider reaches one cell by many paths. A piece whose moves cannot be
// listed this way keeps the unvalued worth.
export function createReachValue({ cells, boardLength, movesFrom }) {
  const values = new Map()
  // One empty board for every piece: listing moves only reads it.
  const empty = new Array(boardLength).fill(null)
  return function reachValue(type) {
    if (values.has(type)) return values.get(type)
    let value = UNVALUED
    try {
      const samples = cells.length > LARGE_BOARD ? SAMPLE_CELLS_LARGE : SAMPLE_CELLS
      const stride = Math.max(1, Math.floor(cells.length / samples))
      let moves = 0, sampled = 0
      for (let i = 0; i < cells.length; i += stride) {
        empty[cells[i]] = { type, owner: 0 }
        try {
          moves += new Set(movesFrom(cells[i], empty, type).map(move => move.to)).size
        } finally {
          empty[cells[i]] = null
        }
        sampled++
      }
      if (sampled) value = Math.min(MAX_VALUE, Math.max(UNVALUED, UNVALUED + PER_MOVE * moves / sampled))
    } catch {
      value = UNVALUED
    }
    values.set(type, value)
    return value
  }
}

// The worth of where the pieces stand: `teamOf(owner)` the seats that do not
// play against it, `distance(a, b)` steps between two cells and
// `touching(a, b)` whether two cells are next to each other. What it returns
// scores `pieces` (every piece as { pos, owner, royal }) for `seat`, every
// other side's standing counting against `seat` as its material does.
//
// A royal seldom moves, so the steps from each cell a royal has stood on to
// every other cell are kept: on Taikyoku Shogi's board, eight hundred pieces
// measured against each royal on every position searched had cost more than
// the rest of the count together.
export function createStandingValue({ teamOf, distance, touching }) {
  // Per royal cell, the steps to each cell and whether it touches, indexed
  // by cell: an array reads a numbered cell faster than a map does.
  const fields = new Map()
  function fieldOf(royal) {
    let field = fields.get(royal)
    if (!field) {
      field = { steps: [], beside: [] }
      fields.set(royal, field)
    }
    return field
  }
  return function standingValue(pieces, seat) {
    const royals = pieces.filter(piece => piece.royal)
    if (!royals.length) return 0
    let score = 0
    const teams = new Map()
    for (const piece of pieces) {
      if (piece.royal) continue
      let team = teams.get(piece.owner)
      if (!team) teams.set(piece.owner, team = teamOf(piece.owner))
      let nearest = Infinity
      let covers = false
      for (const royal of royals) {
        const field = fieldOf(royal.pos)
        let steps = field.steps[piece.pos]
        if (steps === undefined) {
          steps = field.steps[piece.pos] = distance(piece.pos, royal.pos)
          field.beside[piece.pos] = touching(piece.pos, royal.pos)
        }
        if (team.includes(royal.owner)) {
          if (royal.owner === piece.owner && field.beside[piece.pos]) covers = true
          continue
        }
        if (steps < nearest) nearest = steps
      }
      const worth = (covers ? SHELTER : 0) - (nearest === Infinity ? 0 : PULL * nearest)
      score += piece.owner === seat ? worth : -worth
    }
    return score
  }
}

// How far apart two cells are and whether they touch, from whatever the board
// offers: its own distance where it has one, otherwise steps between
// neighbouring cells, counted outward from each royal once. A board that gave
// only its neighbours (Yalta's three sectors) had no pull at all, and its
// armies shuffled until the quiet-move limit drew every game.
export function boardMeasures(topology) {
  if (!topology) return null
  if (typeof topology.distance === 'function') {
    return {
      distance: topology.distance,
      touching: typeof topology.chebyshev === 'function'
        ? (a, b) => topology.chebyshev(a, b) === 1
        : (a, b) => topology.distance(a, b) === 1,
    }
  }
  if (typeof topology.neighbours !== 'function') return null
  const around = (cell) => {
    const diagonal = typeof topology.diagonalNeighbours === 'function' ? topology.diagonalNeighbours(cell) : []
    return [...topology.neighbours(cell), ...diagonal]
  }
  const fromCell = new Map()
  function stepsFrom(source) {
    let steps = fromCell.get(source)
    if (steps) return steps
    steps = new Map([[source, 0]])
    const queue = [source]
    for (let i = 0; i < queue.length; i++) {
      const next = steps.get(queue[i]) + 1
      for (const cell of around(queue[i])) {
        if (!steps.has(cell)) { steps.set(cell, next); queue.push(cell) }
      }
    }
    fromCell.set(source, steps)
    return steps
  }
  return {
    // The second cell is the royal: one count outward from it serves every piece.
    distance: (a, b) => stepsFrom(b).get(a) ?? Infinity,
    touching: (a, b) => stepsFrom(b).get(a) === 1,
  }
}

// The standing reading for a board, or null where the board measures nothing.
export function createStandingFor(topology, teamOf) {
  const measures = boardMeasures(topology)
  return measures ? createStandingValue({ teamOf, ...measures }) : null
}

// Room counted by its scarcity, for a side whose having no move ends the
// game: its last few moves are worth far more than its thirtieth. Fifteen
// Geese counted move for move valued their own thirty above the Fox's four,
// drifted sideways and lost every game on running out of forward moves.
export const ROOM = 120
export const scarcity = (moves) => ROOM / (moves + 1)
