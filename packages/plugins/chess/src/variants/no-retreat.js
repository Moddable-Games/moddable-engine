export const noRetreat = {
  key: 'noRetreat',
  slug: 'no-retreat',

  // No piece moves back toward its own side.
  moveFilter(moves, state, ctx) {
    return moves.filter(m => {
      const piece = state.board[m.from]
      if (!piece) return true
      return ctx.rank(m.to, piece.owner) >= ctx.rank(m.from, piece.owner)
    })
  },
}
