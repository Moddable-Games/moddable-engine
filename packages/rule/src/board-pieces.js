// The occupied cells of a board, as [cell, piece] pairs: the default for a
// rule that reads pieces, for a board held as an array or as an object keyed
// by cell. A game whose pieces live elsewhere supplies its own.
export function boardPieces(state) {
  const board = state.board || []
  return Array.isArray(board) ? board.map((piece, cell) => [cell, piece]) : Object.entries(board)
}
