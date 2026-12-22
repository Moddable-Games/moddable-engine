export const madrasiChess = {
  key: 'madrasiChess',
  slug: 'madrasi',

  // A piece attacked by an enemy piece of its own kind is paralysed.
  moveFilter(moves, state, ctx) {
    const board = state.board
    return moves.filter(m => {
      const piece = board[m.from]
      if (!piece || piece.type === 'king') return true
      const enemy = 1 - piece.owner
      for (let i = 0; i < board.length; i++) {
        if (!board[i] || board[i].owner !== enemy || board[i].type !== piece.type) continue
        if (ctx.attacks(i, m.from)) return false
      }
      return true
    })
  },
}
