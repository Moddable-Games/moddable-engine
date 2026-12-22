export const kingOfTheHill = {
  key: 'kingOfTheHill',
  slug: 'king-of-the-hill',

  evaluate(state, ctx) {
    const board = state.board
    const cols = 8
    let score = 0
    for (let i = 0; i < board.length; i++) {
      const piece = board[i]
      if (!piece || piece.type !== 'king') continue
      const row = Math.floor(i / cols)
      const col = i % cols
      const distR = Math.abs(row - 3.5)
      const distC = Math.abs(col - 3.5)
      const dist = distR + distC
      const bonus = (7 - dist) * 150
      if (piece.owner === ctx.currentPlayer) score += bonus
      else score -= bonus
    }
    return score
  },

}
