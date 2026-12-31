import '../index.js'
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// "Congo features no check or checkmate. You win by capturing the opponent's
// Lion." The variant had declared neither: no piece was royal (the Lion is
// not a King), so nothing could ever win, and every game ended drawn by the
// fifty-move rule, a side with seven pieces against a lone Lion included.

const COLS = 7
const at = (file, rank) => (7 - rank) * COLS + 'abcdefg'.indexOf(file)

function only(g, placements) {
  const slice = g.getState().slice
  const source = slice.board.slice()
  slice.board = slice.board.map(() => null)
  for (const [square, type, owner] of placements) {
    const template = source.find(p => p && p.type === type && p.owner === owner)
    slice.board[at(square[0], Number(square[1]))] = template ? { ...template } : { type, owner }
  }
  return slice
}

describe('Congo is won by capturing the Lion', () => {
  it('ends the game when a Lion is taken', () => {
    const g = createGameForFamily('chess', { variant: 'congo', rngSeed: 1 })
    // The Lions face each other down the open d-file, and White's may jump.
    only(g, [['d1', 'lion', 0], ['d7', 'lion', 1], ['a7', 'zebra', 1], ['a1', 'zebra', 0]])
    const take = g.getLegalMoves().find(m => m.from === at('d', 1) && m.to === at('d', 7))
    expect(take).toBeDefined()
    expect(g.applyMove(take).winner).toBe(0)
  })

  it('has no check: a Lion may be left attacked', () => {
    const g = createGameForFamily('chess', { variant: 'congo', rngSeed: 1 })
    // Black's Zebra on c3 attacks d1; White may still move its own Zebra.
    only(g, [['d1', 'lion', 0], ['d7', 'lion', 1], ['c3', 'zebra', 1], ['a1', 'zebra', 0], ['e7', 'elephant', 1]])
    expect(g.getLegalMoves().some(m => m.from === at('a', 1))).toBe(true)
  })
})
