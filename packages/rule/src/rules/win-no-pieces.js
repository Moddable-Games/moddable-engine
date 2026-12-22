// A player left with no pieces on the board has won, or has lost.
//
//   outcome: wins    the antichess family: lose every piece to win
//   outcome: loses   Horde, and every game where being wiped out ends it
//
//   hasPieces(state, seat)  whether a seat still has pieces (default: a cell
//                           of state.board it owns)
//
// With `wins`, the first seat to be bare wins. With `loses`, the game ends
// when one seat alone still has pieces, and that seat wins.
export function createNoPiecesWinRule(config = {}) {
  const outcome = config.outcome || 'loses'
  if (outcome !== 'wins' && outcome !== 'loses') throw new Error(`win.no-pieces: outcome must be "wins" or "loses", not "${outcome}"`)
  const hasPieces = config.hasPieces || ((state, seat) => (state.board || []).some(cell => cell && cell.owner === seat))

  return {
    id: 'win.no-pieces',
    description: 'A player left with no pieces has won, or has lost.',
    category: 'terminal',
    requires: [],
    topologyNeeds: [],

    configSchema: {
      outcome: { type: 'string', default: 'loses' },
      hasPieces: { type: 'function', default: null },
    },

    hooks: {
      checkWin(state, ctx) {
        const seats = Array.from({ length: ctx.playerCount || 2 }, (_, seat) => seat)
        const bare = seats.filter(seat => !hasPieces(state, seat))
        if (!bare.length) return null
        if (outcome === 'wins') return bare[0]
        const standing = seats.filter(seat => !bare.includes(seat))
        return standing.length === 1 ? standing[0] : null
      },
    },
  }
}
