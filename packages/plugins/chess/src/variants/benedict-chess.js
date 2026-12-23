export const benedictChess = {
  key: 'benedictChess',
  slug: 'benedict',

  moveFilter(moves, state, ctx) {
    const board = state.board
    return moves.filter(m => board[m.to] === null)
  },

  // The piece that moved turns every enemy piece it now attacks.
  afterMove(ctx) {
    const { move, board } = ctx
    const piece = board[move.to]
    if (!piece) return
    const opponent = 1 - piece.owner
    const turned = []
    for (let sq = 0; sq < board.length; sq++) {
      if (board[sq] && board[sq].owner === opponent && ctx.attacks(move.to, sq)) turned.push(sq)
    }
    for (const sq of turned) board[sq] = { type: board[sq].type, owner: piece.owner }
  },

}
