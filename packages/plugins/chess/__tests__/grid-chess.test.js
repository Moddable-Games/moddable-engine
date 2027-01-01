import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// Grid Chess: the board is ruled into 2×2 blocks (lines between files b-c,
// d-e, f-g and ranks 2-3, 4-5, 6-7). "A move is only legal if the piece
// crosses at least one grid line", and "Check only exists if the checking
// piece's attack crosses a grid line". The engine had no such rule: the game
// played as chess without check, so checkmate was a draw.
function position(pieces) {
  const game = createGameForFamily('chess', { variant: 'grid-chess', rngSeed: 1 })
  const slice = game.getState().slice
  const board = new Array(64).fill(null)
  for (const [cell, type, owner] of pieces) board[cell] = { type, owner }
  const none = { 0: { king: false, queen: false }, 1: { king: false, queen: false } }
  game.loadState({ slice: { ...slice, board, castlingRights: none, enPassant: null, halfmoveClock: 0 } })
  return game
}

test('a King may not step within its own block', () => {
  // King on e1 (60): f1, e2 and f2 share its block; d1 and d2 are over the d-e line.
  const game = position([[60, 'king', 0], [4, 'king', 1]])
  const to = game.getLegalMoves().filter(m => m.from === 60).map(m => m.to).sort((a, b) => a - b)
  expect(to).toEqual([51, 59])
})

test('a King in a corner block has no move, and a Rook checking it from outside mates', () => {
  // Black King h8 (7): g8, g7 and h7 are its own block. Ra1-a8 checks along the rank.
  const game = position([[7, 'king', 1], [56, 'rook', 0], [60, 'king', 0]])
  const mate = game.getLegalMoves().find(m => m.from === 56 && m.to === 0)
  expect(game.applyMove(mate).winner).toBe(0)
})

test("a piece inside the King's own block neither checks it nor can be taken by it", () => {
  // A white Rook on g8 (6), beside the black King on h8 in the same block.
  // After a quiet a2-a3 the King is not in check and cannot move: stalemate.
  const game = position([[7, 'king', 1], [6, 'rook', 0], [60, 'king', 0], [48, 'pawn', 0]])
  const quiet = game.getLegalMoves().find(m => m.from === 48 && m.to === 40)
  expect(game.applyMove(quiet).winner).toBe('draw')
})
