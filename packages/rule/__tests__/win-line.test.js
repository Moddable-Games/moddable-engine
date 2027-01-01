import { createLineWinRule } from '../src/rules/win-line.js'

// A row of eight cells; a line runs along it.
const step = (cell, axis, sign) => {
  const next = cell + sign
  return next >= 0 && next < 8 ? next : null
}
const row = (...owners) => ({ board: owners.map(owner => (owner === null ? null : { owner })) })
const rule = (settings) => createLineWinRule({ axes: ['row'], step, ...settings })
const won = (settings, state) => rule(settings).hooks.checkWin(state, { playerCount: 2 })

describe('win.line', () => {
  it('a line of the length wins for the seat that made it', () => {
    expect(won({ length: 3 }, row(1, 1, 1, null, 0, null, null, null))).toBe(1)
    expect(won({ length: 3 }, row(1, 1, null, 1, 0, 0, null, null))).toBeNull()
  })

  it('overline wins by default', () => {
    expect(won({ length: 3 }, row(0, 0, 0, 0, null, null, null, null))).toBe(0)
  })

  it('overline nothing: only exactly the length wins (Gomoku)', () => {
    expect(won({ length: 3, overline: 'nothing' }, row(0, 0, 0, 0, null, null, null, null))).toBeNull()
  })

  it('overline per seat: one seat\'s long line loses, the other\'s wins (Renju)', () => {
    const renju = { length: 3, overline: ['loses', 'wins'] }
    expect(won(renju, row(0, 0, 0, 0, null, null, null, null))).toBe(1)
    expect(won(renju, row(1, 1, 1, 1, null, null, null, null))).toBe(1)
    expect(won(renju, row(0, 0, 0, null, null, null, null, null))).toBe(0)
  })

  it('counts only lines through the cell just played, when told it', () => {
    const state = row(0, 0, 0, null, 1, null, null, null)
    expect(won({ length: 3, last: () => 4 }, state)).toBeNull()
    expect(won({ length: 3, last: () => 1 }, state)).toBe(0)
  })

  it('refuses settings it cannot play', () => {
    expect(() => createLineWinRule({ length: 1 })).toThrow(/length must be/)
    expect(() => createLineWinRule({ length: 5, overline: 'draws' })).toThrow(/overline must be/)
  })
})

describe('win.line: the AI reading', () => {
  const read = (state, playerIndex) => rule({ length: 5 }).hooks.evaluate(state, { playerCount: 2, playerIndex })
  it('a run nearer a line is worth more, and open at both ends more than at one', () => {
    const openThree = row(null, 0, 0, 0, null, null, null, null)
    const openTwo = row(null, 0, 0, null, null, null, null, null)
    const closedThree = row(1, 0, 0, 0, null, null, null, null)
    expect(read(openThree, 0)).toBeGreaterThan(read(openTwo, 0))
    expect(read(openThree, 0)).toBeGreaterThan(read(closedThree, 0) + read(row(1, null, null, null, null, null, null, null), 0))
  })
  it('a run blocked at both ends counts nothing, and the other seat reads it against itself', () => {
    // Seat 0's three is shut in; all that counts is seat 1's piece on the
    // fifth cell, a run of one open at one end, worth 1 against seat 0.
    expect(read(row(1, 0, 0, 0, 1, null, null, null), 0)).toBe(-1)
    expect(read(row(null, 0, 0, 0, null, null, null, null), 1)).toBe(-read(row(null, 0, 0, 0, null, null, null, null), 0))
  })
})
