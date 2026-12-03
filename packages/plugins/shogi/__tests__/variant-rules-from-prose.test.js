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

// Dobutsu Shogi, 3 files by 4 ranks; sente (0) advances towards rank 0.
// "Move your own Lion to the opponent's last rank without it being on a square
// the opponent can immediately capture it on. This wins the game."
describe('Dobutsu: the Lion\'s try', () => {
  it('a Lion safe on the last rank wins', () => {
    expect(result('dobutsu', 12, [[1, 'lion', 0], [9, 'lion', 1]], 0)).toBe(0)
  })

  it('a Lion the opponent can take there does not', () => {
    expect(result('dobutsu', 12, [[1, 'lion', 0], [9, 'lion', 1], [2, 'giraffe', 1]], 0)).toBeNull()
  })

  it('short of the last rank, nothing yet', () => {
    expect(result('dobutsu', 12, [[4, 'lion', 0], [9, 'lion', 1]], 0)).toBeNull()
  })
})

// Sho Shogi (9x9): "A side that has promoted its Drunken Elephant to Crown
// Prince requires both the King and Crown Prince to be neutralised before
// that side loses." Dai Shogi (15x15): "player loses only when their last
// royal is captured". Tai Shogi: "While a player holds more than one royal
// there is no check obligation."
describe('the Crown Prince is royal', () => {
  it('Sho: the King taken, the Crown Prince plays on', () => {
    expect(result('sho-shogi', 81, [[0, 'king', 1], [40, 'promoted_elephant', 0]], 1)).toBeNull()
  })

  it('Sho: with neither left, that side has lost', () => {
    expect(result('sho-shogi', 81, [[0, 'king', 1], [40, 'gold', 0]], 1)).toBe(1)
  })

  it('Sho: a King with no escape is not mated while the Crown Prince stands', () => {
    // Rooks on files 8 and 7 cover the corner King's every square.
    expect(result('sho-shogi', 81, [[0, 'king', 1], [8, 'rook', 1], [7, 'rook', 1], [80, 'king', 0], [40, 'promoted_elephant', 0]], 1)).toBeNull()
  })

  it('Dai: the prince is the last royal', () => {
    expect(result('dai-shogi', 225, [[0, 'king', 1], [112, 'prince', 0]], 1)).toBeNull()
  })
})
