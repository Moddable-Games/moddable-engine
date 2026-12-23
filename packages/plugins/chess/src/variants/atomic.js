export const atomic = {
  key: 'atomic',

  // A capture explodes: the capturer, the captured and every piece but a
  // pawn on the cells around go.
  moveApply({ move, board, setCell, getCell, around }) {
    const target = getCell(board, move.to)
    if (target && !move.enPassant) {
      setCell(board, move.to, null)
      setCell(board, move.from, null)
      for (const sq of around(move.to)) {
        const p = getCell(board, sq)
        if (p && p.type !== 'pawn') setCell(board, sq, null)
      }
    } else if (move.enPassant) {
      setCell(board, move.to, getCell(board, move.from))
      setCell(board, move.from, null)
      if (move.captured !== undefined) setCell(board, move.captured, null)
    } else {
      setCell(board, move.to, getCell(board, move.from))
      setCell(board, move.from, null)
    }
  },

}
