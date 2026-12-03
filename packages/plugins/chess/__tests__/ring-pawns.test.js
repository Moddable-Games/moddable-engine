import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#216: on the round boards each side's pawns run round the ring in two
// groups, one each way. Rows are rings, columns are files (16, wrapping).
// Sources: Khalfine and Troyan, "Computer analysis of the two versions of
// Byzantine chess" (arXiv math/0701598); Wikipedia, Circular chess; Mats
// Winther on Reynolds' circular chess; Jocly's circular rules.

const COLS = 16
const at = (r, c) => r * COLS + c
const rc = (i) => [Math.floor(i / COLS), i % COLS]

function game(variant) {
  return createGameForFamily('chess', { variant, rngSeed: 1 })
}

function sliceOf(g) {
  const s = g.getState()
  return s?.slice || s
}

function load(g, pieces, toMove = 0) {
  const base = sliceOf(g)
  const board = new Array(base.board.length).fill(null)
  for (const [r, c, type, owner] of pieces) board[at(r, c)] = { type, owner }
  g.loadState({ slice: { ...base, board }, players: { currentIndex: toMove } })
}

function targetsFrom(g, r, c) {
  return g.getLegalMoves()
    .filter(m => m.from === at(r, c))
    .map(m => rc(m.to).join(','))
    .sort()
}

describe('the opening position: every pawn can step along its ring', () => {
  for (const variant of ['circular-chess', 'byzantine-chess', 'toroidal-byzantine']) {
    it(`${variant}: White has eight pawn moves, each one file along`, () => {
      const g = game(variant)
      const board = sliceOf(g).board
      const pawnMoves = g.getLegalMoves().filter(m => /^pawn/.test(board[m.from]?.type))
      expect(pawnMoves).toHaveLength(8)
      for (const m of pawnMoves) {
        const [fr, fc] = rc(m.from), [tr, tc] = rc(m.to)
        expect(tr).toBe(fr)
        expect([1, COLS - 1]).toContain((tc - fc + COLS) % COLS)
      }
    })
  }

  it('byzantine-chess: the two White groups run opposite ways', () => {
    const g = game('byzantine-chess')
    const board = sliceOf(g).board
    const steps = new Set(g.getLegalMoves()
      .filter(m => /^pawn/.test(board[m.from]?.type))
      .map(m => (rc(m.to)[1] - rc(m.from)[1] + COLS) % COLS))
    expect([...steps].sort()).toEqual([1, COLS - 1])
  })
})

describe('Byzantine: a pawn moves one file and captures diagonally forward', () => {
  it('pawn (towards later files)', () => {
    const g = game('byzantine-chess')
    load(g, [[0, 0, 'king', 0], [2, 8, 'king', 1], [1, 4, 'pawn', 0], [2, 5, 'rook', 1], [0, 5, 'rook', 0]])
    expect(targetsFrom(g, 1, 4)).toEqual(['1,5', '2,5'])
  })

  it('pawn_down (towards earlier files), across the seam', () => {
    const g = game('byzantine-chess')
    load(g, [[3, 4, 'king', 0], [3, 8, 'king', 1], [1, 0, 'pawn_down', 0], [0, 15, 'rook', 1]])
    expect(targetsFrom(g, 1, 0)).toEqual(['0,15', '1,15'])
  })

  it('two facing pawns of one side are both removed', () => {
    const g = game('byzantine-chess')
    // White's pawn on 1,4 steps to 1,5, facing White's pawn_down on 1,6.
    load(g, [[3, 0, 'king', 0], [3, 10, 'king', 1], [1, 4, 'pawn', 0], [1, 6, 'pawn_down', 0]])
    g.applyMove(g.getLegalMoves().find(m => m.from === at(1, 4) && m.to === at(1, 5)))
    const board = sliceOf(g).board
    expect(board[at(1, 5)]).toBeNull()
    expect(board[at(1, 6)]).toBeNull()
  })

  it('facing pawns of different sides stay', () => {
    const g = game('byzantine-chess')
    load(g, [[3, 0, 'king', 0], [3, 10, 'king', 1], [1, 4, 'pawn', 0], [1, 6, 'pawn_down', 1]])
    g.applyMove(g.getLegalMoves().find(m => m.from === at(1, 4) && m.to === at(1, 5)))
    const board = sliceOf(g).board
    expect(board[at(1, 5)]).toEqual(expect.objectContaining({ type: 'pawn', owner: 0 }))
    expect(board[at(1, 6)]).toEqual(expect.objectContaining({ type: 'pawn_down', owner: 1 }))
  })
})

describe('Circular: a pawn promotes six files from its start', () => {
  it('White pawn from file 9 promotes on file 15', () => {
    const g = game('circular-chess')
    load(g, [[3, 0, 'king', 0], [3, 8, 'king', 1], [1, 14, 'pawn', 0]])
    const promos = g.getLegalMoves().filter(m => m.from === at(1, 14))
    expect(promos.map(m => m.promotion).sort()).toEqual(['bishop', 'knight', 'queen', 'rook'])
  })

  it('White pawn_down from file 6 promotes on file 0', () => {
    const g = game('circular-chess')
    load(g, [[3, 4, 'king', 0], [3, 10, 'king', 1], [2, 1, 'pawn_down', 0]])
    const promos = g.getLegalMoves().filter(m => m.from === at(2, 1))
    expect(promos.every(m => rc(m.to)[1] === 0 && m.promotion)).toBe(true)
    expect(promos).toHaveLength(4)
  })

  it('no promotion short of that file', () => {
    const g = game('circular-chess')
    load(g, [[3, 0, 'king', 0], [3, 8, 'king', 1], [1, 12, 'pawn', 0]])
    expect(g.getLegalMoves().filter(m => m.from === at(1, 12)).map(m => m.promotion)).toEqual([undefined])
  })
})
