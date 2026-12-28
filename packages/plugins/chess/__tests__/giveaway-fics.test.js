import '../index.js'
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// rules#325. Giveaway plays the FICS rules for losing chess (Wikipedia, Losing
// chess): "FICS rules resolve stalemate as a win for the player with the fewer
// number of pieces remaining"; equal numbers draw (the Chess Variant Pages).
// Squares are indices, a8 = 0, h1 = 63.
const WHITE = 0
const BLACK = 1
const sq = (name) => (8 - Number(name[1])) * 8 + (name.charCodeAt(0) - 97)

function position(pieces, toMove) {
  const g = createGameForFamily('chess', { variant: 'giveaway', rngSeed: 1 })
  const slice = g.getState().slice
  const board = slice.board.map(() => null)
  for (const [at, type, owner] of pieces) board[sq(at)] = { type, owner }
  g.loadState({ slice: { ...slice, board }, players: { currentIndex: toMove } })
  return g
}

describe('Giveaway (FICS rules): a stalemate goes to the side with fewer pieces', () => {
  // Black's pawns on the a-file are blocked, the lowest by White's pawn on a2,
  // and have nothing to take. White plays h2-h3, and Black, to move, cannot.
  const stalemate = (blackPawns) => {
    const g = position([['a2', 'pawn', WHITE], ['h2', 'pawn', WHITE], ...blackPawns.map(at => [at, 'pawn', BLACK])], WHITE)
    g.applyMove(g.getLegalMoves().find(m => m.from === sq('h2') && m.to === sq('h3')))
    return g.checkWin()
  }

  it('the stalemated side wins with fewer pieces', () => {
    expect(stalemate(['a3'])).toBe(BLACK)
  })

  it('and loses with more', () => {
    expect(stalemate(['a3', 'a4', 'a5'])).toBe(WHITE)
  })

  it('equal numbers draw', () => {
    expect(stalemate(['a3', 'a4'])).toBe('draw')
  })
})
