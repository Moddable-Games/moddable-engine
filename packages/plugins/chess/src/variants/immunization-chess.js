export const immunizationChess = {
  key: 'immunizationChess',
  slug: 'immunization-chess',

  afterMove(ctx) {
    const { move, captured, board, effects, playerIdx } = ctx
    if (move.from !== move.to) {
      for (const eff of effects) {
        if (eff.type === 'immune' && eff.sq === move.from && eff.owner === playerIdx) {
          eff.sq = move.to
          break
        }
      }
    }
    if (!captured) return
    for (const sq of ctx.around(move.to)) {
      const piece = board[sq]
      if (!piece) continue
      if (piece.owner !== playerIdx && piece.type !== 'king') {
        if (!ctx.hasEffect(sq, 'immune')) {
          ctx.addEffect({ sq, type: 'immune', duration: 4, owner: piece.owner })
        }
      }
    }
  },

  moveFilter(moves, state, ctx) {
    const effects = state.effects || []
    return moves.filter(m => {
      const target = state.board[m.to]
      if (!target) return true
      return !effects.some(e => e.sq === m.to && e.type === 'immune')
    })
  },
}
