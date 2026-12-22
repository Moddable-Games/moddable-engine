// A player left without pieces has won, or has lost.
//
// One rule for every game decided by what a side has left: Horde's White
// wiped out, the antichess family's player who has given everything away,
// Atomic's and Benedict's King gone, tafl's King captured, Djambi's last
// chief standing, Maharaja's Amazon taken, Extinction's lost piece type, and
// Codrus, where losing your King wins.
//
//   outcome   'loses' (the default) or 'wins': what being without means
//   piece     the pieces that count: a type, or a list of types (default:
//             every piece)
//   missing   with a list: 'all' (the default) - a seat is without when it has
//             none of them; 'any' - when it has lost every piece of any one
//             (Extinction)
//   seats     the seats the rule applies to (default: every seat): Maharaja's
//             Black, an ordinary army, is beaten by checkmate, not this rule
//
// What the game may supply:
//
//   cells(state)   the occupied cells, as [cell, piece] pairs (default:
//                  state.board, an array or an object)
//
// With 'wins', the first seat without wins. With 'loses', the game ends when
// one seat alone is left with pieces, which wins, or when none is, a draw:
// Atomic's capture next to both Kings blows up both.
function boardPieces(state) {
  const board = state.board || []
  return Array.isArray(board) ? board.map((piece, cell) => [cell, piece]) : Object.entries(board)
}

export function createNoPiecesWinRule(config = {}) {
  const outcome = config.outcome || 'loses'
  if (outcome !== 'wins' && outcome !== 'loses') throw new Error(`win.no-pieces: outcome must be "wins" or "loses", not "${outcome}"`)
  const missing = config.missing || 'all'
  if (missing !== 'all' && missing !== 'any') throw new Error(`win.no-pieces: missing must be "all" or "any", not "${missing}"`)
  const types = config.piece === undefined || config.piece === null ? null : [].concat(config.piece)

  function without(state, seat) {
    const mine = (config.cells || boardPieces)(state).filter(([, piece]) => piece && piece.owner === seat)
    if (!types) return mine.length === 0
    const kept = types.filter(type => mine.some(([, piece]) => piece.type === type))
    return missing === 'any' ? kept.length < types.length : kept.length === 0
  }

  return {
    id: 'win.no-pieces',
    description: 'A player left without pieces, or without a kind of piece, has won or lost.',
    category: 'terminal',
    requires: [],
    topologyNeeds: [],

    configSchema: {
      outcome: { type: 'string', default: 'loses' },
      piece: { type: 'string', default: null },
      missing: { type: 'string', default: 'all' },
      seats: { type: 'array', default: null },
      cells: { type: 'function', default: null },
    },

    hooks: {
      checkWin(state, ctx) {
        const all = Array.from({ length: ctx.playerCount || 2 }, (_, seat) => seat)
        const subject = config.seats ? all.filter(seat => config.seats.includes(seat)) : all
        const out = subject.filter(seat => without(state, seat))
        if (!out.length) return null
        if (outcome === 'wins') return out[0]
        const standing = all.filter(seat => !out.includes(seat))
        if (standing.length === 1) return standing[0]
        return standing.length === 0 ? 'draw' : null
      },
    },
  }
}
