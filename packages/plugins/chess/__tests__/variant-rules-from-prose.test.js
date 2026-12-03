import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily, resolveFromDisk, definitionFromResolved, getVariantConfig } from '../../../play/index.js'

// engine#213's second pass: each variant's prose against what it plays. Every
// case here quotes the rule from the variant's own file and checks the game
// does it.

function game(variant, position) {
  const resolved = resolveFromDisk('chess', variant)
  return createGameForFamily('chess', {
    variant, rngSeed: 1,
    definition: definitionFromResolved('chess', variant, resolved, getVariantConfig('chess', variant) || {}, position ? { position } : {}),
  })
}
// A White pawn on the second rank from the top (index `cols`) and what it may
// become on the corner square above it.
function promotionsOffered(variant, position, cols) {
  return game(variant, position).getLegalMoves()
    .filter(m => m.from === cols && m.to === 0)
    .map(m => m.promotion)
    .sort()
}

describe('promotion choices the prose names', () => {
  it.each([
    ['archchess', '4k5/P9/10/10/10/10/10/10/10/5K4', 10, ['queen']],
    ['los-alamos', '4k1/P5/6/6/6/5K', 6, ['knight', 'queen', 'rook']],
    ['diana', '4k1/P5/6/6/6/5K', 6, ['bishop', 'rook']],
  ])('%s', (variant, position, cols, expected) => {
    expect(promotionsOffered(variant, position, cols)).toEqual(expected)
  })

  it('mini-hexchess: "Rook, Bishop, or Knight"', () => {
    // A hex board: read what the game is handed rather than walk a pawn there.
    const def = definitionFromResolved('chess', 'mini-hexchess', resolveFromDisk('chess', 'mini-hexchess'), {})
    expect([...def.engine.plugins.chess.promotionChoices].sort()).toEqual(['bishop', 'knight', 'rook'])
  })
})

describe('Breakthrough: "Pawns may also MOVE one square diagonally forward"; first to the far rank wins', () => {
  it('moves straight or diagonally forward, one square', () => {
    const g = game('breakthrough')
    // 7 pawns on the front rank: 7 forward moves and 12 diagonal ones.
    expect(g.getLegalMoves().length).toBe(19)
  })

  it('a pawn reaching the far rank wins, and stays a pawn', () => {
    const g = game('breakthrough', '7/P6/7/7/7/6p/7')
    g.applyMove(g.getLegalMoves().find(m => m.from === 7 && m.to === 0))
    expect(g.getState().slice.board[0]).toMatchObject({ type: 'pawn', owner: 0 })
    expect(g.checkWin()).toBe(0)
  })
})

describe('Pawns Only: "First player to promote a pawn wins immediately"', () => {
  it('a pawn reaching the far rank wins', () => {
    const g = game('pawns-only', '4k3/P7/8/8/8/8/7p/4K3')
    g.applyMove(g.getLegalMoves().find(m => m.from === 8 && m.to === 0))
    expect(g.checkWin()).toBe(0)
  })
})
