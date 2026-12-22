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

  it('reads the pieces from the game when told how', () => {
    const rule = createNoPiecesWinRule({ outcome: 'wins', cells: (state) => state.stacks.map((owner, cell) => [cell, owner === null ? null : { owner }]) })
    expect(rule.hooks.checkWin({ stacks: [0, null] }, { playerCount: 2 })).toBe(1)
  })

  it('refuses an outcome it does not know', () => {
    expect(() => createNoPiecesWinRule({ outcome: 'draws' })).toThrow(/wins.*loses/)
  })

  describe('kinds of piece', () => {
    const at = (...pieces) => ({ board: pieces })
    const p = (owner, type) => ({ owner, type })

    it('piece: only that kind counts (Atomic: a side without its King)', () => {
      const rule = createNoPiecesWinRule({ piece: 'king' })
      expect(rule.hooks.checkWin(at(p(0, 'king'), p(1, 'rook')), { playerCount: 2 })).toBe(0)
      expect(rule.hooks.checkWin(at(p(0, 'king'), p(1, 'king')), { playerCount: 2 })).toBeNull()
    })

    it('no seat left with one is a draw', () => {
      const rule = createNoPiecesWinRule({ piece: 'king' })
      expect(rule.hooks.checkWin(at(p(0, 'rook'), p(1, 'rook')), { playerCount: 2 })).toBe('draw')
    })

    it('missing: any - losing every piece of one kind is enough (Extinction)', () => {
      const rule = createNoPiecesWinRule({ piece: ['king', 'knight'], missing: 'any' })
      const board = at(p(0, 'king'), p(0, 'knight'), p(1, 'king'))
      expect(rule.hooks.checkWin(board, { playerCount: 2 })).toBe(0)
      expect(createNoPiecesWinRule({ piece: ['king', 'knight'] }).hooks.checkWin(board, { playerCount: 2 })).toBeNull()
    })

    it('seats: only those seats can be beaten this way (Maharaja)', () => {
      const rule = createNoPiecesWinRule({ piece: 'amazon', seats: [0] })
      expect(rule.hooks.checkWin(at(p(0, 'amazon'), p(1, 'king')), { playerCount: 2 })).toBeNull()
      expect(rule.hooks.checkWin(at(p(1, 'king')), { playerCount: 2 })).toBe(1)
    })

    it('outcome wins with a kind: losing it wins (Codrus)', () => {
      const rule = createNoPiecesWinRule({ piece: 'king', outcome: 'wins' })
      expect(rule.hooks.checkWin(at(p(0, 'rook'), p(1, 'king')), { playerCount: 2 })).toBe(0)
    })

    it('fewerThan: below a count is beaten, per seat, 0 not subject (Asalto)', () => {
      const rule = createNoPiecesWinRule({ fewerThan: [0, 3] })
      expect(rule.hooks.checkWin(at(p(0, 'officer'), p(1, 'man'), p(1, 'man'), p(1, 'man')), { playerCount: 2 })).toBeNull()
      expect(rule.hooks.checkWin(at(p(0, 'officer'), p(1, 'man'), p(1, 'man')), { playerCount: 2 })).toBe(0)
      expect(rule.hooks.checkWin(at(p(1, 'man'), p(1, 'man'), p(1, 'man')), { playerCount: 2 })).toBeNull()
    })

    it('refuses a missing it does not know', () => {
      expect(() => createNoPiecesWinRule({ missing: 'some' })).toThrow(/missing must be/)
    })
  })
})
