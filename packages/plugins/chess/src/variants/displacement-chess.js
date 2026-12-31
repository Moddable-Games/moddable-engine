export const displacementChess = {
  key: 'displacementChess',
  slug: 'displacement-chess',

  moveFilter(moves, state, ctx) {
    const board = state.board
    const playerIdx = ctx.currentPlayer
    // Two pieces of one side standing side by side may swap, each pair once.
    // "The King may not swap into a square where it would be in check", and
    // no swap may leave it there, so each is tested as any move is.
    const swaps = []
    for (let i = 0; i < board.length; i++) {
      const p = board[i]
      if (!p || p.owner !== playerIdx) continue
      for (const target of ctx.around(i)) {
        if (target <= i) continue
        if (!board[target] || board[target].owner !== playerIdx) continue
        swaps.push({ from: i, to: target, swap: true })
      }
    }
    return moves.concat(ctx.legal(swaps))
  },

  moveApply({ move, board, setCell, getCell }) {
    if (move.swap) {
      const a = getCell(board, move.from)
      const b = getCell(board, move.to)
      setCell(board, move.from, b)
      setCell(board, move.to, a)
    } else {
      setCell(board, move.to, getCell(board, move.from))
      setCell(board, move.from, null)
    }
  },
}
