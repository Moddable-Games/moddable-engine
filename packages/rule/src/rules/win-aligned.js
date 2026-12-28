import { boardPieces } from '../board-pieces.js'

// A side whose pieces all stand on one line has lost (or won).
//
// Three Musketeers: the enemies win "when all three musketeers share a row or
// column", however far apart they stand. A line of three in a row (win.line)
// asks for neighbours; this asks only that every piece lies on the same line.
// Checked after every move, whichever side made it.
//
//   seats     the seats the rule watches (default: every seat)
//   piece     the pieces that count: a type, or a list of types (default:
//             every piece of the seat)
//   outcome   'loses' (the default) or 'wins': what standing in line means
//   atLeast   how many pieces must be counted before a line means anything
//             (default 2: a lone piece is always on a line)
//
// What the game supplies, because only it knows its board:
//
//   axes                         the lines' directions, one per axis (or a
//                                function giving them, for a game that only
//                                knows its board once it is set up)
//   step(cell, axis, sign, state) the next cell along an axis, forwards
//                                (sign 1) or back (-1); null off the board
//   cells(state)                 the occupied cells, as [cell, piece] pairs
//                                (default: state.board)
const OUTCOMES = ['loses', 'wins']

export function createAlignedWinRule(config = {}) {
  const outcome = config.outcome || 'loses'
  if (!OUTCOMES.includes(outcome)) throw new Error(`win.aligned: outcome must be "loses" or "wins", not "${outcome}"`)
  const atLeast = config.atLeast ?? 2
  const types = config.piece === undefined || config.piece === null ? null : [].concat(config.piece)

  // Every cell on the line through `cell` along `axis`, both ways.
  function lineThrough(cell, axis, state) {
    const line = new Set([cell])
    for (const sign of [1, -1]) {
      let at = config.step(cell, axis, sign, state)
      while (at !== null && at !== undefined && !line.has(at)) {
        line.add(at)
        at = config.step(at, axis, sign, state)
      }
    }
    return line
  }

  function aligned(cells, state) {
    if (cells.length < atLeast) return false
    const [first, ...rest] = cells
    const axes = typeof config.axes === 'function' ? config.axes(state) : config.axes
    return (axes || []).some(axis => {
      const line = lineThrough(first, axis, state)
      return rest.every(cell => line.has(cell))
    })
  }

  return {
    id: 'win.aligned',
    description: 'A side whose pieces all stand on one line, however far apart, has lost (or won).',
    category: 'terminal',
    requires: [],
    topologyNeeds: [],
    gameSupplies: ['axes', 'step'],

    configSchema: {
      seats: { type: 'array', default: null },
      piece: { type: 'string', default: null },
      outcome: { type: 'string', default: 'loses', enum: OUTCOMES },
      atLeast: { type: 'number', default: 2 },
      axes: { type: 'array', default: null },
      step: { type: 'function', default: null },
      cells: { type: 'function', default: null },
    },

    hooks: {
      checkWin(state, ctx) {
        const playerCount = ctx?.playerCount || 2
        const pieces = (config.cells || boardPieces)(state)
        const seats = config.seats || Array.from({ length: playerCount }, (_, seat) => seat)
        for (const seat of seats) {
          const mine = pieces
            .filter(([, piece]) => piece && piece.owner === seat && (!types || types.includes(piece.type)))
            .map(([cell]) => cell)
          if (!aligned(mine, state)) continue
          if (outcome === 'wins') return seat
          if (playerCount === 2) return 1 - seat
        }
        return null
      },
    },
  }
}
