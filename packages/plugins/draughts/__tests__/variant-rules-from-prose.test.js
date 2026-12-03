import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#213's second pass over draughts: each variant's rules against what it
// plays. White moves up the board (towards row 0) and is to move.

const K = 'king', M = 'man'

// The captures White is offered, each as [row, col] of the moving piece and
// the [row, col] of every piece it takes, in the order taken.
function capturesOffered(variant, size, pieces) {
  const game = createGameForFamily('draughts', { variant, rngSeed: 1 })
  const base = game.getState()?.slice || game.getState()
  const board = new Array(size * size).fill(null)
  for (const [r, c, type, owner] of pieces) board[r * size + c] = { type, owner }
  game.loadState({ slice: { ...base, board }, players: { currentIndex: 0 } })
  const at = (i) => [Math.floor(i / size), i % size]
  return game.getLegalMoves()
    .filter(m => m.captures && m.captures.length)
    .map(m => ({ from: at(m.from), takes: m.captures.map(at) }))
}

// Wikipedia, Italian draughts (fetched 2026-12-03): the most pieces; then a
// king must make the capture; then the most kings; then the king taken first.
// Men cannot capture kings.
describe('Italian capture priority', () => {
  it('a king may take a king; only men may not', () => {
    // Two single captures for the White king: a man on one side, a king on the other.
    expect(capturesOffered('italian', 8, [[4, 3, K, 0], [3, 2, M, 1], [3, 4, K, 1]]))
      .toEqual([{ from: [4, 3], takes: [[3, 4]] }])
  })

  it('a man may not take a king', () => {
    expect(capturesOffered('italian', 8, [[4, 3, M, 0], [3, 4, K, 1]])).toEqual([])
  })

  it('with the count tied, a king must make the capture', () => {
    expect(capturesOffered('italian', 8, [[6, 5, K, 0], [5, 6, M, 1], [5, 2, M, 0], [4, 1, M, 1]]))
      .toEqual([{ from: [6, 5], takes: [[5, 6]] }])
  })

  it('with pieces and kings tied, the sequence that takes a king first', () => {
    // Both sequences take a king and a man; only one takes the king first.
    expect(capturesOffered('italian', 8, [[4, 3, K, 0], [3, 4, K, 1], [1, 6, M, 1], [3, 2, M, 1], [1, 2, K, 1]]))
      .toEqual([{ from: [4, 3], takes: [[3, 4], [1, 6]] }])
  })
})

describe('Ghanaian: "No majority rule: the player may freely choose"', () => {
  it('offers the single capture beside the double one', () => {
    const offered = capturesOffered('ghanaian', 10, [[6, 3, M, 0], [5, 2, M, 1], [5, 4, M, 1], [3, 6, M, 1], [0, 9, M, 1]])
    expect(offered.map(c => c.takes.length).sort()).toEqual([1, 2])
  })
})

describe('Diagonal: International rules, "Captures may be made in any diagonal direction"', () => {
  it('a man captures backwards', () => {
    expect(capturesOffered('diagonal', 10, [[5, 4, M, 0], [6, 5, M, 1], [0, 1, M, 1]]))
      .toEqual([{ from: [5, 4], takes: [[6, 5]] }])
  })
})

describe('Turkish: "a King cannot turn 180 degrees between two consecutive captures"', () => {
  it('a king that takes eastward may not come back west for the next', () => {
    const offered = capturesOffered('turkish-draughts', 8, [[4, 3, K, 0], [4, 4, M, 1], [4, 1, M, 1], [0, 7, M, 1]])
    expect(offered.length).toBeGreaterThan(0)
    expect(offered.every(c => c.takes.length === 1)).toBe(true)
  })

  it('"A King versus a single man results in a draw"', () => {
    const game = createGameForFamily('draughts', { variant: 'turkish-draughts', rngSeed: 1 })
    const base = game.getState()?.slice || game.getState()
    const board = new Array(64).fill(null)
    board[27] = { type: 'king', owner: 0 }
    board[9] = { type: 'man', owner: 1 }
    game.loadState({ slice: { ...base, board }, players: { currentIndex: 0 } })
    expect(game.checkWin()).toBe('draw')
  })
})
