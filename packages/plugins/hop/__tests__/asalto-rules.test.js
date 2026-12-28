import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#213. Wikipedia (Asalto): "The rebel player takes the first turn."
// Seat 0 is the officers and seat 1 the soldiers.
const moversOf = (game) => {
  const { slice } = game.getState()
  return new Set(game.getLegalMoves().map(m => slice.board[m.from]?.owner))
}

describe('Asalto: the soldiers move first', () => {
  it.each(['standard', 'royal-garrison'])('%s', (variant) => {
    const game = createGameForFamily('asalto', { variant, rngSeed: 1 })
    expect(game.getState().players.currentIndex).toBe(1)
    expect(moversOf(game)).toEqual(new Set([1]))
  })

  it('and the officers answer', () => {
    const game = createGameForFamily('asalto', { variant: 'standard', rngSeed: 1 })
    game.applyMove(game.getLegalMoves()[0])
    expect(game.getState().players.currentIndex).toBe(0)
    expect(moversOf(game)).toEqual(new Set([0]))
  })
})

// Huffing (engine#219). Wikipedia (Asalto): "If the officers' player fails to
// capture a rebel piece when possible, the rebel player can point out the
// missed capture and remove the officer that failed to make it. If both
// officers are huffed, the rebel player wins." The huff is free: the rebels
// still move (decided 2026-12-04).
describe('Asalto: huffing', () => {
  const OFFICERS = 0
  const SOLDIERS = 1
  // The Officer on n17 can jump the Soldier on n24 to n29; the others are out
  // of reach and keep the Soldiers above the nine they need.
  const FAR = ['n28', 'n30', 'n31', 'n32', 'n33', 'n21', 'n22', 'n26', 'n27']
  function position(officers) {
    const game = createGameForFamily('asalto', { variant: 'standard', rngSeed: 1 })
    const board = {}
    for (const cell of officers) board[cell] = { type: 'piece', owner: OFFICERS }
    for (const cell of ['n24', ...FAR]) board[cell] = { type: 'piece', owner: SOLDIERS }
    const { slice } = game.getState()
    game.loadState({ slice: { ...slice, board, toMove: OFFICERS, winner: null, huffable: [] }, players: { currentIndex: OFFICERS } })
    return game
  }
  const huffsOffered = (game) => [...new Set(game.getLegalMoves().filter(m => m.huff).map(m => m.huff))]

  it('an Officer that passes up a capture may be huffed, and the Soldiers still move', () => {
    const game = position(['n17', 'n1'])
    expect(game.getLegalMoves().some(m => m.from === 'n17' && m.captures?.includes('n24'))).toBe(true)
    game.applyMove(game.getLegalMoves().find(m => m.from === 'n1' && !m.captures))
    expect(huffsOffered(game)).toEqual(['n17'])
    const move = game.getLegalMoves().find(m => m.huff === 'n17' && m.from === 'n26')
    game.applyMove(move)
    const board = game.getState().slice.board
    expect(board.n17).toBeUndefined()
    expect(board[move.to]?.owner).toBe(SOLDIERS)
    expect(game.getState().players.currentIndex).toBe(OFFICERS)
  })

  it('the huff is optional', () => {
    const game = position(['n17', 'n1'])
    game.applyMove(game.getLegalMoves().find(m => m.from === 'n1' && !m.captures))
    game.applyMove(game.getLegalMoves().find(m => !m.huff && m.from === 'n26'))
    expect(game.getState().slice.board.n17?.owner).toBe(OFFICERS)
    expect(huffsOffered(game)).toEqual([])
  })

  it('no huff when the capture was made', () => {
    const game = position(['n17', 'n1'])
    game.applyMove(game.getLegalMoves().find(m => m.from === 'n17' && m.captures?.includes('n24')))
    expect(huffsOffered(game)).toEqual([])
  })

  it('with both Officers huffed, the Soldiers win', () => {
    // One Officer already gone: huffing the second leaves the Officers nothing.
    const game = position(['n17'])
    game.applyMove(game.getLegalMoves().find(m => m.from === 'n17' && !m.captures))
    game.applyMove(game.getLegalMoves().find(m => m.huff))
    expect(game.checkWin()).toBe(SOLDIERS)
  })
})

// engine#258. Fox and Geese on Asalto's cross (Masters Traditional Games):
// no fortress, one Fox in the centre, fifteen Geese, Geese first. The Fox may
// pass up a capture without being huffed; the Geese lose at two pieces.
describe('Fox and Geese', () => {
  const FOX = 0
  const GEESE = 1
  const fresh = () => createGameForFamily('asalto', { variant: 'fox-and-geese', rngSeed: 1 })
  const count = (board, seat) => Object.values(board).filter(p => p?.owner === seat).length
  function position(fox, geese, toMove) {
    const game = fresh()
    const board = {}
    for (const cell of fox) board[cell] = { type: 'piece', owner: FOX }
    for (const cell of geese) board[cell] = { type: 'piece', owner: GEESE }
    const { slice } = game.getState()
    game.loadState({ slice: { ...slice, board, toMove, winner: null, huffable: [] }, players: { currentIndex: toMove } })
    return game
  }

  it('opens with one Fox on the centre point and fifteen Geese, Geese to move', () => {
    const game = fresh()
    const { board } = game.getState().slice
    expect(board.n17?.owner).toBe(FOX)
    expect(count(board, FOX)).toBe(1)
    expect(count(board, GEESE)).toBe(15)
    expect(game.getState().players.currentIndex).toBe(GEESE)
    expect(moversOf(game)).toEqual(new Set([GEESE]))
  })

  it('a Fox that passes up a capture is not huffed', () => {
    // The Fox on n17 can jump the Goose on n24 to n29.
    const game = position(['n17'], ['n24', 'n31', 'n32', 'n33'], FOX)
    expect(game.getLegalMoves().some(m => m.captures?.includes('n24'))).toBe(true)
    game.applyMove(game.getLegalMoves().find(m => m.from === 'n17' && m.to === 'n10' && !m.captures))
    expect(game.getLegalMoves().some(m => m.huff)).toBe(false)
  })

  it('the Geese never step back towards their own side', () => {
    const game = position(['n1'], ['n17', 'n31', 'n32', 'n33'], GEESE)
    const targets = game.getLegalMoves().filter(m => m.from === 'n17').map(m => m.to).sort()
    // Forward, diagonally forward, sideways: rows 2 and 3, never row 4.
    expect(targets).toEqual(['n9', 'n10', 'n11', 'n16', 'n18'].sort())
  })

  it('the Geese lose when reduced to two', () => {
    const game = position(['n17'], ['n24', 'n32', 'n33'], FOX)
    game.applyMove(game.getLegalMoves().find(m => m.captures?.includes('n24')))
    expect(game.getState().slice.winner).toBe(FOX)
  })

  it('the Geese win by leaving the Fox no move', () => {
    // The Fox in the top corner n1: a Goose steps from n10 to n4, and every
    // point the Fox could step or jump to is taken.
    const game = position(['n1'], ['n2', 'n3', 'n5', 'n9', 'n10', 'n11'], GEESE)
    game.applyMove(game.getLegalMoves().find(m => m.from === 'n10' && m.to === 'n4'))
    expect(game.getState().slice.winner).toBe(GEESE)
  })

  it('draws no fortress', async () => {
    const { gridCrossPoints } = await import('../../../topologies/graph/src/grid-cross.js')
    const { points } = gridCrossPoints({ rows: [[2,3,4],[2,3,4],[0,1,2,3,4,5,6],[0,1,2,3,4,5,6],[0,1,2,3,4,5,6],[2,3,4],[2,3,4]], fortressRows: 0 })
    expect(points.filter(p => p.fortress)).toEqual([])
  })
})
