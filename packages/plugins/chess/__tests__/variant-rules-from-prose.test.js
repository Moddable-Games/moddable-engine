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

// Hex boards. Source: Wikipedia, Hexagonal chess (fetched 2026-12-03).
describe('Gliński: a pawn on a starting cell may advance two cells, and be taken en passant', () => {
  it('every unmoved pawn may double-step', () => {
    const g = game('glinski')
    const pawnMoves = g.getLegalMoves().filter(m => g.getState().slice.board[m.from]?.type === 'pawn')
    // Nine pawns, each with a single and a double step, except the centre
    // pawn: its two-cell advance lands on Black's centre pawn.
    expect(pawnMoves.length).toBe(17)
  })

  it('a double step past an enemy pawn can be taken en passant', () => {
    const g = game('glinski')
    for (const [from, to] of [['-4,5', '-4,4'], ['-2,-1', '-2,1'], ['-1,2', '-1,0']]) {
      g.applyMove(g.getLegalMoves().find(m => m.from === from && m.to === to))
    }
    expect(g.getLegalMoves().find(m => m.enPassant)).toMatchObject({ from: '-2,1', to: '-1,1', captured: '-1,0' })
  })

  it("search records the square a hex double step passed over, as the game's move does", () => {
    const g = game('glinski')
    const plugin = g.raw.registry.getPlugins().find(p => p.sliceName === 'chess')
    const state = structuredClone(g.getState().slice)
    plugin.searchMakeMove(state, { from: '-2,-1', to: '-2,1' }, 1)
    expect(state.enPassantTarget).toBe('-2,0')
  })
})

describe('McCooey: "The f-file pawn may not make an initial double step. All other pawns may."', () => {
  it('six pawns double-step and the f-file pawn does not', () => {
    const g = game('mccooey')
    const fromCentre = g.getLegalMoves().filter(m => m.from === '0,1')
    expect(fromCentre).toEqual([{ from: '0,1', to: '0,0' }])
    const pawnMoves = g.getLegalMoves().filter(m => g.getState().slice.board[m.from]?.type === 'pawn')
    expect(pawnMoves.length).toBe(7 + 6)
  })

  it('"En passant applies"', () => {
    const g = game('mccooey')
    for (const [from, to] of [['-3,4', '-3,3'], ['-3,-1', '-3,0'], ['-1,2', '-1,0']]) {
      g.applyMove(g.getLegalMoves().find(m => m.from === from && m.to === to))
    }
    expect(g.getLegalMoves().some(m => m.enPassant && m.from === '0,-1')).toBe(true)
  })
})

describe('De Vasa and Brusky: an initial double step; Brusky: "En passant applies"', () => {
  it.each([['de-vasa', 9], ['brusky', 10]])('%s: every pawn may advance one or two cells', (variant, pawns) => {
    const g = game(variant)
    const pawnMoves = g.getLegalMoves().filter(m => g.getState().slice.board[m.from]?.type === 'pawn')
    expect(pawnMoves.length).toBe(pawns * 2)
  })

  it('brusky: a double step past a pawn is taken en passant', () => {
    const g = game('brusky', '-1,3:P,0,1:p,-3,7:K,4,0:k')
    g.applyMove(g.getLegalMoves().find(m => m.from === '-3,7'))
    g.applyMove(g.getLegalMoves().find(m => m.from === '0,1' && m.to === '0,3'))
    expect(g.getLegalMoves().filter(m => m.enPassant)).toEqual([
      { from: '-1,3', to: '0,2', capture: true, enPassant: true, captured: '0,3' },
    ])
  })
})
