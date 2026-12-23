export const medusaChess = {
  key: 'medusaChess',
  slug: 'medusa-chess',

  // A queen that moves turns to stone, for a turn, every enemy piece but a
  // king that it attacks.
  afterMove(ctx) {
    const { move, board } = ctx
    const piece = board[move.to]
    if (!piece || piece.type !== 'queen') return
    const owner = piece.owner
    const opponent = 1 - owner
    for (let sq = 0; sq < board.length; sq++) {
      const target = board[sq]
      if (!target || target.owner !== opponent || target.type === 'king') continue
      if (ctx.attacks(move.to, sq) && !ctx.hasEffect(sq, 'petrify')) {
        ctx.addEffect({ sq, type: 'petrify', duration: 2, owner })
      }
    }
  },

  moveFilter(moves, state, ctx) {
    const effects = state.effects || []
    return moves.filter(m => !effects.some(e => e.sq === m.from && e.type === 'petrify'))
  },
}
