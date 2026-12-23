import { createGameForFamily, findLegalMove } from '../../../play/index.js'
import '../../../play/src/bootstrap-plugins.js'
import '../../../play/test-helpers/setup-rules-reader.js'

// The antichess family plays compulsory capture through the shared
// `forced-capture` rule, switched on in each variant's frontmatter
// (`engine.rules`); chess only says how a capture reads (engine#88).
// Omnicide is the member whose captures are optional.

function after(variant, moves) {
  const game = createGameForFamily('chess', { variant, rngSeed: 1 })
  for (const notation of moves) {
    const move = findLegalMove(game, notation)
    if (!move) throw new Error(`${variant}: ${notation} is not legal`)
    game.applyMove(move)
  }
  return game
}

// After 1. e3 b5 the White bishop on f1 can take on b5.
const OPENING = ['e2e3', 'b7b5']
const isCapture = (game, move) => game.getState().slice.board[move.to] != null || Boolean(move.enPassant)

describe('compulsory capture in the antichess family', () => {
  for (const variant of ['antichess', 'giveaway', 'suicideChess']) {
    it(`${variant}: with a capture on offer, only captures may be played`, () => {
      const game = after(variant, OPENING)
      const legal = game.getLegalMoves()
      expect(legal.length).toBeGreaterThan(0)
      expect(legal.every(m => isCapture(game, m))).toBe(true)
      expect(findLegalMove(game, 'f1b5')).toBeTruthy()
    })
  }

  it('omnicide: captures are optional', () => {
    const game = after('omnicide', OPENING)
    const legal = game.getLegalMoves()
    expect(legal.some(m => isCapture(game, m))).toBe(true)
    expect(legal.some(m => !isCapture(game, m))).toBe(true)
  })
})
