// `toward`: a movement kept only where it brings the piece closer to a target.
// Atranj's Urdabegini moves "one square towards the opponent's King" (Murray,
// A History of Chess, 1913, III (13)); the primitive names no game and no
// topology, so it is proved here on a grid with two measures and on hex.
import { toward, rider, fromConfig } from '../index.js'
import { createGridTopology } from '../../topologies/grid/index.js'
import { createHexTopology } from '../../topologies/hex/index.js'

const grid = createGridTopology({ rows: 8, cols: 8 })
const at = (r, c) => r * 8 + c
const step = () => rider('all', { maxSteps: 1 })

function gridBoard(pieces) {
  const board = new Array(64).fill(null)
  for (const [pos, piece] of pieces) board[pos] = piece
  return board
}

describe('toward', () => {
  // Cells as the plugin's view board gives them: flagged from the mover's side.
  const mover = { type: 'urdabegini', owner: 0, friendly: true, enemy: false }
  const enemyKing = { type: 'king', owner: 1, friendly: false, enemy: true }

  it('steps only where it gets closer, in king moves', () => {
    // Target three rows down and one file right: three steps close in.
    const board = gridBoard([[at(2, 3), mover], [at(5, 4), enemyKing]])
    const piece = toward(step(), { target: { type: 'king', side: 'enemy' }, measure: 'chebyshev' })
    const to = piece.genMoves(grid, at(2, 3), board).map(m => m.to).sort((a, b) => a - b)
    expect(to).toEqual([at(3, 2), at(3, 3), at(3, 4)])
  })

  it('measured another way, other steps are closer', () => {
    // In Manhattan distance a sideways step towards the target's file counts too.
    const board = gridBoard([[at(2, 3), mover], [at(5, 4), enemyKing]])
    const piece = toward(step(), { target: { type: 'king' }, measure: 'distance' })
    const to = piece.genMoves(grid, at(2, 3), board).map(m => m.to).sort((a, b) => a - b)
    expect(to).toEqual([at(2, 4), at(3, 3), at(3, 4)])
  })

  it('reaches and attacks the target', () => {
    const board = gridBoard([[at(4, 4), mover], [at(5, 5), enemyKing]])
    const piece = toward(step(), { target: { type: 'king' }, measure: 'chebyshev' })
    expect(piece.genMoves(grid, at(4, 4), board)).toContainEqual({ from: at(4, 4), to: at(5, 5), capture: true })
    expect(piece.attacks(grid, at(4, 4), at(5, 5), board)).toBe(true)
    expect(piece.attacks(grid, at(4, 4), at(3, 3), board)).toBe(false)
  })

  it('targets whatever the variant names, on either side', () => {
    // Its own Queen as the target: a friendly piece is never captured, so the
    // step onto it is not a move, but the steps towards it are.
    const ownQueen = { type: 'queen', owner: 0, friendly: true, enemy: false }
    const board = gridBoard([[at(0, 0), mover], [at(0, 3), ownQueen], [at(7, 7), enemyKing]])
    const piece = toward(step(), { target: { type: 'queen', side: 'friendly' }, measure: 'chebyshev' })
    expect(piece.genMoves(grid, at(0, 0), board).map(m => m.to).sort((a, b) => a - b)).toEqual([at(0, 1), at(1, 1)])
  })

  it('with nothing to head for, it cannot move', () => {
    const board = gridBoard([[at(4, 4), mover]])
    const piece = toward(step(), { target: { type: 'king' }, measure: 'chebyshev' })
    expect(piece.genMoves(grid, at(4, 4), board)).toEqual([])
  })

  it('works on hex, with the hex distance', () => {
    const hex = createHexTopology({ radius: 3 })
    const board = {}
    for (const cell of hex.getAllCells()) board[cell] = null
    board['0,0'] = mover
    board['3,0'] = enemyKing
    const piece = toward(rider('orthogonal', { maxSteps: 1 }), { target: { type: 'king' } })
    const all = rider('orthogonal', { maxSteps: 1 }).genMoves(hex, '0,0', board)
    const to = piece.genMoves(hex, '0,0', board).map(m => m.to)
    expect(all.length).toBeGreaterThan(to.length)
    expect(to.length).toBeGreaterThan(0)
    for (const t of to) expect(hex.distance(t, '3,0')).toBe(2)
  })

  it('is built from a declaration', () => {
    const piece = fromConfig({ type: 'toward', move: { type: 'rider', dirs: 'all', maxSteps: 1 }, target: { type: 'king', side: 'enemy' }, measure: 'chebyshev' })
    const board = gridBoard([[at(2, 3), mover], [at(5, 4), enemyKing]])
    expect(piece.genMoves(grid, at(2, 3), board)).toHaveLength(3)
  })

  it('names the measure it could not find', () => {
    const piece = toward(step(), { target: { type: 'king' }, measure: 'nowhere' })
    const board = gridBoard([[at(2, 3), mover], [at(5, 4), enemyKing]])
    expect(() => piece.genMoves(grid, at(2, 3), board)).toThrow(/nowhere/)
  })
})
