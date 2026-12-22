// The occupied cells of a board, as [cell, piece] pairs: the default for a
// rule that reads pieces, for a board held as an array or as an object keyed
// by cell (a numeric key is read back as a number). A game whose pieces live
// elsewhere supplies its own.
export function boardPieces(state) {
  const board = state.board || []
  if (Array.isArray(board)) return board.map((piece, cell) => [cell, piece])
  return Object.entries(board).map(([key, piece]) => [/^\d+$/.test(key) ? Number(key) : key, piece])
}
