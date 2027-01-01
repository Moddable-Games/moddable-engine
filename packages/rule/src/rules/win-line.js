import { boardPieces } from '../board-pieces.js'

// A player wins with a line of their pieces.
//
// One rule for every game won by making a row: Gomoku's five, Renju's five
// with Black's overline a loss, Ninuki Renju's five or more, and any game of
// the same shape on any board.
//
//   length     how many in a row win
//   overline   what a longer line does: 'wins' (the default), 'nothing'
//              (Gomoku: exactly five), or 'loses'; one for every seat, or a
//              list with one per seat (Renju: [loses, wins], Black's six is
//              White's win)
//
// What the game supplies, because only it knows its board:
//
//   axes                       the directions a line runs in, one per axis
//                              (its opposite is the same axis walked back)
//   step(cell, axis, sign, state)  the next cell along an axis, forwards
//                              (sign 1) or back (-1); null off the board
//   last(state)                the cell just played, so only lines through it
//                              are counted; without it, every piece is
//   cells(state)               the occupied cells, as [cell, piece] pairs
//                              (default: state.board)
//
// A line is counted for the seat whose piece stands at its cell, so the rule
// is told nothing about whose move it was.
const OUTCOMES = ['wins', 'nothing', 'loses']

// A run one short of a line is worth RUN_BASE ** 3, each piece fewer a
// factor of RUN_BASE less; a run open at both ends is worth OPEN_BOTH times
// one open at one: it cannot be blocked in a single move.
const RUN_BASE = 10
const OPEN_BOTH = 5

export function createLineWinRule(config = {}) {
  const length = config.length
  if (length !== undefined && length !== null && (!Number.isInteger(length) || length < 2)) throw new Error(`win.line: length must be a whole number of at least 2, not "${length}"`)
  const overlines = [].concat(config.overline || 'wins')
  for (const outcome of overlines) {
    if (!OUTCOMES.includes(outcome)) throw new Error(`win.line: overline must be "wins", "nothing" or "loses", not "${outcome}"`)
  }
  const overlineFor = (seat) => overlines.length > 1 ? overlines[seat] || 'wins' : overlines[0]

  // The longest run of `seat`'s pieces through `cell`.
  function longest(cell, seat, owners, state) {
    let best = 0
    for (const axis of config.axes) {
      let run = 1
      for (const sign of [1, -1]) {
        let at = config.step(cell, axis, sign, state)
        while (at !== null && at !== undefined && owners.get(at) === seat) {
          run++
          at = config.step(at, axis, sign, state)
        }
      }
      best = Math.max(best, run)
    }
    return best
  }

  return {
    id: 'win.line',
    description: 'A player wins with a row of their pieces: exactly so many, or at least.',
    category: 'terminal',
    requires: [],
    topologyNeeds: [],
    gameSupplies: ['axes', 'step'],

    configSchema: {
      length: { type: 'number', default: null },
      overline: { type: 'string', default: 'wins', enum: OUTCOMES },  // or one per seat
      axes: { type: 'array', default: null },
      step: { type: 'function', default: null },
      last: { type: 'function', default: null },
      cells: { type: 'function', default: null },
    },

    hooks: {
      // The AI's reading of the board: each run of a seat's pieces, by how
      // near it is to a winning line and how many of its ends are open. A
      // run with both ends blocked can never grow into a line and counts
      // nothing. Without a reading the search saw only lines already made,
      // and the family's own count (territory, for the go family) said
      // nothing about rows.
      evaluate(state, ctx) {
        if (!length) return 0
        const owners = new Map()
        for (const [cell, piece] of (config.cells || boardPieces)(state)) {
          if (piece && piece.owner !== undefined && piece.owner !== null) owners.set(cell, piece.owner)
        }
        const open = (at) => at !== null && at !== undefined && !owners.has(at)
        let score = 0
        for (const [cell, seat] of owners) {
          for (const axis of config.axes) {
            // Each run once, from the cell at its back end.
            const back = config.step(cell, axis, -1, state)
            if (back !== null && back !== undefined && owners.get(back) === seat) continue
            let run = 1
            let at = config.step(cell, axis, 1, state)
            while (at !== null && at !== undefined && owners.get(at) === seat) {
              run++
              at = config.step(at, axis, 1, state)
            }
            if (run >= length) continue
            const ends = (open(back) ? 1 : 0) + (open(at) ? 1 : 0)
            if (!ends) continue
            const value = (ends === 2 ? OPEN_BOTH : 1) * RUN_BASE ** (run - length + 4)
            score += seat === ctx.playerIndex ? value : -value
          }
        }
        return score
      },

      checkWin(state, ctx) {
        if (!length) return null
        const owners = new Map()
        for (const [cell, piece] of (config.cells || boardPieces)(state)) {
          if (piece && piece.owner !== undefined && piece.owner !== null) owners.set(cell, piece.owner)
        }
        const last = config.last ? config.last(state) : undefined
        const through = last === undefined ? [...owners.keys()] : (last === null ? [] : [last])
        for (const cell of through) {
          const seat = owners.get(cell)
          if (seat === undefined) continue
          const run = longest(cell, seat, owners, state)
          if (run === length) return seat
          if (run < length) continue
          const outcome = overlineFor(seat)
          if (outcome === 'wins') return seat
          if (outcome === 'loses' && (ctx.playerCount || 2) === 2) return 1 - seat
        }
        return null
      },
    },
  }
}
