export const andernachChess = {
  key: 'andernachChess',
  slug: 'andernach',

  // A piece that captures changes sides (kings excepted), so a capture is
  // illegal when the piece, changed, would attack its old king.
  moveFilter(moves, state, ctx) {
    const board = state.board
    const playerIdx = ctx.currentPlayer
    let kingPos = null
    for (let i = 0; i < board.length; i++) {
      if (board[i] && board[i].type === 'king' && board[i].owner === playerIdx) { kingPos = i; break }
    }
    if (kingPos === null) return moves

    return moves.filter(m => {
      if (!board[m.to]) return true
      const piece = board[m.from]
      if (piece.type === 'king') return true
      const after = [...board]
      after[m.from] = null
      after[m.to] = { ...piece, owner: 1 - playerIdx }
      return !ctx.attacks(m.to, kingPos, after)
    })
  },

  afterMove(ctx) {
    const { move, captured, board } = ctx
    if (!captured) return
    const piece = board[move.to]
    if (!piece || piece.type === 'king') return
    board[move.to] = { type: piece.type, owner: 1 - piece.owner }
  },
}
