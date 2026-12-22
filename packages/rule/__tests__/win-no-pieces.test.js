import { createNoPiecesWinRule } from '../src/rules/win-no-pieces.js'

const board = (...owners) => owners.map(owner => (owner === null ? null : { owner }))

describe('win.no-pieces', () => {
  it('outcome wins: the bare seat has won', () => {
    const rule = createNoPiecesWinRule({ outcome: 'wins' })
    expect(rule.hooks.checkWin({ board: board(0, null) }, { playerCount: 2 })).toBe(1)
    expect(rule.hooks.checkWin({ board: board(0, 1) }, { playerCount: 2 })).toBeNull()
  })

  it('outcome loses: the last seat with pieces has won', () => {
    const rule = createNoPiecesWinRule({ outcome: 'loses' })
    expect(rule.hooks.checkWin({ board: board(0, null) }, { playerCount: 2 })).toBe(0)
  })

  it('outcome loses: with three seats, play goes on while two have pieces', () => {
    const rule = createNoPiecesWinRule({ outcome: 'loses' })
    expect(rule.hooks.checkWin({ board: board(0, 1) }, { playerCount: 3 })).toBeNull()
    expect(rule.hooks.checkWin({ board: board(2, null) }, { playerCount: 3 })).toBe(2)
  })

  it('asks the game whether a seat has pieces when told how', () => {
    const rule = createNoPiecesWinRule({ outcome: 'wins', hasPieces: (state, seat) => state.counts[seat] > 0 })
    expect(rule.hooks.checkWin({ counts: [3, 0] }, { playerCount: 2 })).toBe(1)
  })

  it('refuses an outcome it does not know', () => {
    expect(() => createNoPiecesWinRule({ outcome: 'draws' })).toThrow(/wins.*loses/)
  })
})
