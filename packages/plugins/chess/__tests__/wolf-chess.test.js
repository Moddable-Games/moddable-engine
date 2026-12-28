import '../index.js'
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// rules#328: Wolf Chess (von Wilpert, 1943) as Bodlaender transcribes the
// booklet. 8 files by 10 ranks; cells are indices from a10 (0) to h1 (79).
const at = (name) => (10 - Number(name.slice(1))) * 8 + (name.charCodeAt(0) - 97)
const names = (cells) => cells.map(c => String.fromCharCode(97 + (c % 8)) + (10 - Math.floor(c / 8))).sort()
const start = () => createGameForFamily('chess', { variant: 'wolf-chess', rngSeed: 1 })
const targets = (g, from) => names(g.getLegalMoves().filter(m => m.from === at(from)).map(m => m.to))

function position(pieces, toMove = 0) {
  const g = start()
  const slice = g.getState().slice
  const board = slice.board.map(() => null)
  for (const [sq, type, owner] of pieces) board[at(sq)] = { type, owner }
  g.loadState({ slice: { ...slice, board }, players: { currentIndex: toMove } })
  return g
}

describe('Wolf Chess', () => {
  it('sets up Bodlaender\'s array', () => {
    const board = start().getState().slice.board
    const type = (sq) => board[at(sq)]?.type
    expect(['a1', 'b1', 'c1', 'd1', 'e1', 'f1', 'g1', 'h1'].map(type)).toEqual(['king', 'nightrider', 'bishop', 'bishop', 'rook', 'fox', 'wolf', 'queen'])
    expect(['b2', 'c2', 'f2', 'g2'].map(type)).toEqual(['sergeant', 'sergeant', 'sergeant', 'sergeant'])
    expect(['a2', 'd2', 'e2', 'h2', 'b3', 'c3', 'f3', 'g3'].every(sq => type(sq) === 'pawn')).toBe(true)
    expect(board[at('g10')]).toMatchObject({ type: 'wolf', owner: 1 })
  })

  it('every unmoved pawn may double-step, those on the third rank too', () => {
    const g = start()
    expect(targets(g, 'b3')).toEqual(['b4', 'b5'])
    expect(targets(g, 'a2')).toEqual(['a3', 'a4'])
  })

  it('a pawn that has stepped once does not double-step again', () => {
    const g = start()
    g.applyMove(g.getLegalMoves().find(m => m.from === at('a2') && m.to === at('a3')))
    g.applyMove(g.getLegalMoves().find(m => m.from === at('a9') && m.to === at('a8')))
    expect(targets(g, 'a3')).toEqual(['a4'])
  })

  it('a sergeant steps one forward or diagonally forward, or two from its starting rank', () => {
    const g = position([['a1', 'king', 0], ['a10', 'king', 1], ['d2', 'sergeant', 0]])
    expect(targets(g, 'd2')).toEqual(['b4', 'c3', 'd3', 'd4', 'e3', 'f4'])
    const moved = position([['a1', 'king', 0], ['a10', 'king', 1], ['d5', 'sergeant', 0]])
    expect(targets(moved, 'd5')).toEqual(['c6', 'd6', 'e6'])
  })

  it('a sergeant captures straight ahead, but not with its double move', () => {
    const g = position([['a1', 'king', 0], ['a10', 'king', 1], ['d2', 'sergeant', 0], ['d3', 'pawn', 1], ['f4', 'pawn', 1]])
    expect(targets(g, 'd2')).toEqual(['b4', 'c3', 'd3', 'e3'])
  })

  it('the nightrider repeats a knight\'s leap through empty landing squares', () => {
    const g = position([['a1', 'king', 0], ['a10', 'king', 1], ['b1', 'nightrider', 0], ['e7', 'pawn', 1]])
    expect(targets(g, 'b1')).toEqual(expect.arrayContaining(['c3', 'd5', 'e7', 'a3', 'd2', 'f3', 'h4']))
    expect(targets(g, 'b1')).not.toContain('f9')
  })

  it('a sergeant on the last rank promotes, but never to an elephant; a pawn may', () => {
    const g = position([['a1', 'king', 0], ['h10', 'king', 1], ['c9', 'sergeant', 0], ['e9', 'pawn', 0]])
    const promos = (from) => [...new Set(g.getLegalMoves().filter(m => m.from === at(from)).map(m => m.promotion))].sort()
    expect(promos('c9')).toEqual(['bishop', 'fox', 'knight', 'nightrider', 'queen', 'rook', 'wolf'])
    expect(promos('e9')).toContain('elephant')
  })

  it('there is no castling', () => {
    const g = position([['e1', 'king', 0], ['h1', 'rook', 0], ['a10', 'king', 1]])
    expect(targets(g, 'e1')).not.toContain('g1')
  })
})
