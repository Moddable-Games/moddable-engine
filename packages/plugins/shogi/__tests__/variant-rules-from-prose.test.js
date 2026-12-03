import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#213's second pass over shogi: each variant's rules against what it
// plays. Pieces are [index, type, owner]; `mover` has just moved.
function result(variant, size, pieces, mover) {
  const game = createGameForFamily('shogi', { variant, rngSeed: 1 })
  const base = game.getState().slice
  const board = new Array(size).fill(null)
  for (const [i, type, owner] of pieces) board[i] = { type, owner }
  game.loadState({ slice: { ...base, board }, players: { currentIndex: mover } })
  return game.checkWin()
}

// Heian Shogi: "A player wins by capturing all of the opponent's pieces except
// the King. However, a bare King may secure a draw by also baring the
// opponent's King on the immediately following move." 9 files by 8 ranks.
describe('Heian Shogi: the bare King', () => {
  it('baring the King wins when it cannot bare back', () => {
    expect(result('heian-shogi', 72, [[4, 'king', 1], [67, 'king', 0], [60, 'gold', 0]], 0)).toBe(0)
  })

  it('the bared King that can take the last piece plays on', () => {
    expect(result('heian-shogi', 72, [[4, 'king', 1], [67, 'king', 0], [13, 'gold', 0]], 0)).toBeNull()
  })

  it('both Kings bare is a draw', () => {
    expect(result('heian-shogi', 72, [[4, 'king', 1], [67, 'king', 0]], 1)).toBe('draw')
  })
})
