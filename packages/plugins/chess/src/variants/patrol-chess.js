export const patrolChess = {
  key: 'patrolChess',
  slug: 'patrol',

  // A piece captures only while a piece of its own side guards it.
  moveFilter(moves, state, ctx) {
    const board = state.board
    return moves.filter(m => {
      const target = board[m.to]
      const isCapture = (target !== null && target !== undefined) || m.enPassant
      if (!isCapture) return true
      return isPatrolled(board, m.from, ctx.currentPlayer, ctx)
    })
  },
}

function isPatrolled(board, sq, owner, ctx) {
  for (let i = 0; i < board.length; i++) {
    if (!board[i] || board[i].owner !== owner || i === sq) continue
    if (ctx.attacks(i, sq)) return true
  }
  return false
}
