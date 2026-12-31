import { createZoneWinRule, reachedZone } from '../src/rules/win-zone.js'

// A board of six cells, 0-5. The zone is cells 4 and 5.
const piece = (owner, type = 'man') => ({ owner, type })
const boardOf = (entries) => {
  const board = new Array(6).fill(null)
  for (const [cell, p] of entries) board[cell] = p
  return { board }
}
const zone = () => [4, 5]
const win = (config, state, mover, playerCount = 2) =>
  createZoneWinRule({ zone, ...config }).hooks.checkWin(state, { playerIndex: mover, playerCount })

describe('win.zone', () => {
  it('the mover wins with a piece in the zone', () => {
    expect(win({}, boardOf([[4, piece(0)]]), 0)).toBe(0)
    expect(win({}, boardOf([[3, piece(0)]]), 0)).toBeNull()
  })

  it('only the named piece counts', () => {
    expect(win({ piece: 'king' }, boardOf([[4, piece(0)]]), 0)).toBeNull()
    expect(win({ piece: 'king' }, boardOf([[4, piece(0, 'king')]]), 0)).toBe(0)
  })

  it('fill: every cell of the zone must hold the seat\'s pieces', () => {
    expect(win({ fill: true }, boardOf([[4, piece(0)]]), 0)).toBeNull()
    expect(win({ fill: true }, boardOf([[4, piece(0)], [5, piece(1)]]), 0)).toBeNull()
    expect(win({ fill: true }, boardOf([[4, piece(0)], [5, piece(0)]]), 0)).toBe(0)
  })

  it('fill refuses a zone it cannot count', () => {
    expect(() => win({ fill: true, zone: () => (cell) => cell > 3 }, boardOf([[4, piece(0)]]), 0)).toThrow(/list of cells/)
  })

  it('escort: the arriving piece must be ringed by its guards', () => {
    const neighbours = (cell) => [cell - 1]
    const config = { piece: 'queen', escort: 'guard', neighbours }
    expect(win(config, boardOf([[4, piece(0, 'queen')], [3, piece(0)]]), 0)).toBeNull()
    expect(win(config, boardOf([[4, piece(0, 'queen')], [3, piece(0, 'guard')]]), 0)).toBe(0)
  })

  it('qualifies: a further test the arrival must pass', () => {
    const state = { ...boardOf([[4, piece(0)]]), travelled: false }
    expect(win({ qualifies: (s) => s.travelled }, state, 0)).toBeNull()
    expect(win({ qualifies: (s) => s.travelled }, { ...state, travelled: true }, 0)).toBe(0)
  })

  describe('equalTurns', () => {
    const config = { equalTurns: true }
    it('the first seat to arrive waits for the round to end', () => {
      expect(win(config, boardOf([[4, piece(0)]]), 0)).toBeNull()
    })
    it('and wins if no later seat arrives', () => {
      expect(win(config, boardOf([[4, piece(0)], [1, piece(1)]]), 1)).toBe(0)
    })
    it('and draws if one does', () => {
      expect(win(config, boardOf([[4, piece(0)], [5, piece(1)]]), 1)).toBe('draw')
    })
    it('the last seat to move wins at once', () => {
      expect(win(config, boardOf([[5, piece(1)]]), 1)).toBe(1)
    })
    it('a seat left to reply that cannot move has lost', () => {
      const state = boardOf([[4, piece(0)], [1, piece(1)]])
      expect(win({ ...config, canMove: () => false }, state, 0)).toBe(0)
      expect(win({ ...config, canMove: () => true }, state, 0)).toBeNull()
    })
  })

  it('reachedZone reads a board kept as an object', () => {
    expect(reachedZone({ board: { 4: piece(0), 5: piece(0) } }, 0, { fill: true, zone })).toBe(true)
  })
})

// Agon's queen must reach the throne ringed by her guards. The rule had
// scored nothing at all when an escort was declared, so the AI had no idea
// of either, and won none of ten games against a random mover.
describe('win.zone tells the AI how near an escorted arrival is', () => {
  // Cells 0-5 in a line; neighbours are the cells either side.
  const neighbours = (cell) => [cell - 1, cell + 1].filter(c => c >= 0 && c < 6)
  const evaluate = (state) => createZoneWinRule({ zone: () => [5], piece: 'queen', escort: 'guard', neighbours })
    .hooks.evaluate(state, { playerIndex: 0, playerCount: 2 })

  it('scores the queen nearer the zone above one further away', () => {
    const near = boardOf([[4, piece(0, 'queen')], [0, piece(0, 'guard')]])
    const far = boardOf([[1, piece(0, 'queen')], [0, piece(0, 'guard')]])
    expect(evaluate(near)).toBeGreaterThan(evaluate(far))
  })

  it('scores a guard beside the queen above one further away', () => {
    const beside = boardOf([[2, piece(0, 'queen')], [3, piece(0, 'guard')]])
    const apart = boardOf([[2, piece(0, 'queen')], [5, piece(0, 'guard')]])
    expect(evaluate(beside)).toBeGreaterThan(evaluate(apart))
  })
})
