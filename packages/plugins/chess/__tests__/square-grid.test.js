import '../index.js'
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily, getPlugin } from '../../../play/src/play.js'

// engine#260. The Square Grid & Counters hub's games, played by the chess
// plugin its rulebook names: Clobber (every move captures, the last player
// able to move wins) and Three Musketeers (musketeers must capture, enemies
// only step, the enemies win when the musketeers share a line).
// Cells are indices, row by row from the top.

function position(variant, pieces, toMove) {
  const g = createGameForFamily('square-grid', { variant, rngSeed: 1 })
  const slice = g.getState().slice
  const board = Array.isArray(slice.board) ? slice.board.map(() => null) : Object.fromEntries(Object.keys(slice.board).map(k => [k, null]))
  for (const [cell, type, owner] of pieces) board[cell] = { type, owner }
  g.loadState({ slice: { ...slice, board }, players: { currentIndex: toMove } })
  return g
}

const pieceCount = (g) => (Array.isArray(g.getState().slice.board) ? g.getState().slice.board : Object.values(g.getState().slice.board)).filter(Boolean).length

describe('Square Grid games play through the chess plugin (engine#260)', () => {
  it('is handed to the plugin its rulebook names', () => {
    expect(getPlugin('square-grid')?.factory).toBe(getPlugin('chess').factory)
  })
})

describe('Clobber', () => {
  const COLS = 6
  const at = (r, c) => r * COLS + c

  it('fills the 5x6 board with alternating stones, White to move', () => {
    const g = createGameForFamily('square-grid', { variant: 'clobber', rngSeed: 1 })
    expect(pieceCount(g)).toBe(30)
    expect(g.getState().players.currentIndex).toBe(0)
    const board = g.getState().slice.board
    expect(board[at(0, 0)].owner).not.toBe(board[at(0, 1)].owner)
    expect(board[at(0, 0)].owner).not.toBe(board[at(1, 0)].owner)
  })

  it('moves only onto an orthogonally adjacent enemy stone', () => {
    const g = position('clobber', [[at(2, 2), 'stone', 0], [at(2, 3), 'stone', 1], [at(3, 3), 'stone', 1], [at(1, 2), 'stone', 0]], 0)
    const from = g.getLegalMoves().filter(m => m.from === at(2, 2)).map(m => m.to)
    // Onto the enemy beside it; not the empty squares, not the diagonal enemy, not its own stone.
    expect(from).toEqual([at(2, 3)])
  })

  it('the player left with no move loses', () => {
    const g = position('clobber', [[at(0, 0), 'stone', 0], [at(0, 1), 'stone', 1], [at(4, 5), 'stone', 1]], 0)
    g.applyMove(g.getLegalMoves().find(m => m.from === at(0, 0)))
    expect(g.checkWin()).toBe(0)
  })
})

describe('Three Musketeers', () => {
  const COLS = 5
  const at = (r, c) => r * COLS + c
  const MUSKETEERS = 0
  const ENEMIES = 1

  it('opens with three musketeers and 22 enemies, musketeers to move', () => {
    const g = createGameForFamily('square-grid', { variant: 'three-musketeers', rngSeed: 1 })
    const board = g.getState().slice.board
    expect([at(4, 0), at(2, 2), at(0, 4)].map(cell => board[cell]?.type)).toEqual(['musketeer', 'musketeer', 'musketeer'])
    expect(pieceCount(g)).toBe(25)
    expect(g.getState().players.currentIndex).toBe(MUSKETEERS)
  })

  it('a musketeer must capture, and an enemy may only step to an empty square', () => {
    const g = position('three-musketeers', [
      [at(2, 2), 'musketeer', MUSKETEERS], [at(0, 0), 'musketeer', MUSKETEERS], [at(4, 4), 'musketeer', MUSKETEERS],
      [at(2, 3), 'enemy', ENEMIES], [at(1, 2), 'enemy', ENEMIES], [at(3, 0), 'enemy', ENEMIES],
    ], MUSKETEERS)
    expect(g.getLegalMoves().filter(m => m.from === at(2, 2)).map(m => m.to).sort((a, b) => a - b)).toEqual([at(1, 2), at(2, 3)])
    g.applyMove(g.getLegalMoves().find(m => m.from === at(2, 2) && m.to === at(2, 3)))
    const enemyMoves = g.getLegalMoves().filter(m => m.from === at(1, 2))
    expect(enemyMoves.every(m => !m.capture)).toBe(true)
    expect(enemyMoves.map(m => m.to).sort((a, b) => a - b)).toEqual([at(0, 2), at(1, 1), at(1, 3), at(2, 2)])
  })

  it('the enemies win when the musketeers line up, even by their own capture', () => {
    // The musketeer on (2,1) has one capture, onto (2,0), which puts all
    // three in column 0.
    const g = position('three-musketeers', [
      [at(0, 0), 'musketeer', MUSKETEERS], [at(2, 1), 'musketeer', MUSKETEERS], [at(4, 0), 'musketeer', MUSKETEERS],
      [at(2, 0), 'enemy', ENEMIES], [at(1, 1), 'enemy', ENEMIES], [at(3, 3), 'enemy', ENEMIES],
    ], MUSKETEERS)
    g.applyMove(g.getLegalMoves().find(m => m.from === at(2, 1) && m.to === at(2, 0)))
    expect(g.checkWin()).toBe(ENEMIES)
  })

  it('the musketeers win when none of them can move on their turn', () => {
    const g = position('three-musketeers', [
      [at(0, 0), 'musketeer', MUSKETEERS], [at(2, 2), 'musketeer', MUSKETEERS], [at(4, 3), 'musketeer', MUSKETEERS],
      [at(1, 4), 'enemy', ENEMIES], [at(4, 1), 'enemy', ENEMIES],
    ], ENEMIES)
    // The enemy steps away from everything; no musketeer is beside an enemy.
    g.applyMove(g.getLegalMoves().find(m => m.from === at(1, 4) && m.to === at(0, 4)))
    expect(g.checkWin()).toBe(MUSKETEERS)
  })
})
