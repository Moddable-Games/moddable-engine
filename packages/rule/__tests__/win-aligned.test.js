import { createAlignedWinRule } from '../index.js'

// A 5x5 board held as an array, row by row: the lines run along rows and
// columns. Three Musketeers' enemies win when the musketeers share one.
const COLS = 5
const step = (cell, [dr, dc], sign) => {
  const r = Math.floor(cell / COLS) + dr * sign, c = cell % COLS + dc * sign
  return r >= 0 && r < COLS && c >= 0 && c < COLS ? r * COLS + c : null
}
const board = (pieces) => {
  const cells = Array(25).fill(null)
  for (const [cell, owner, type = 'piece'] of pieces) cells[cell] = { owner, type }
  return { board: cells }
}
const rule = (config = {}) => createAlignedWinRule({ axes: [[0, 1], [1, 0]], step, ...config })
const judge = (r, state) => r.hooks.checkWin(state, { playerCount: 2 })

describe('win.aligned', () => {
  it('a seat whose pieces all share a column loses, however far apart', () => {
    expect(judge(rule({ seats: [0] }), board([[0, 0], [10, 0], [20, 0], [7, 1]]))).toBe(1)
  })

  it('pieces on different lines decide nothing', () => {
    expect(judge(rule({ seats: [0] }), board([[0, 0], [12, 0], [24, 0]]))).toBeNull()
  })

  it('a diagonal is not a line unless the game names that axis', () => {
    const diagonal = board([[0, 0], [12, 0], [24, 0]])
    expect(judge(rule({ seats: [0], axes: [[0, 1], [1, 0], [1, 1]] }), diagonal)).toBe(1)
  })

  it('watches only the seats it is given', () => {
    expect(judge(rule({ seats: [0] }), board([[0, 1], [4, 1], [12, 0], [24, 0]]))).toBeNull()
  })

  it('counts only the pieces named, and a lone piece is never a line', () => {
    const state = board([[0, 0, 'musketeer'], [20, 0, 'musketeer'], [7, 0, 'pawn']])
    expect(judge(rule({ piece: 'musketeer' }), state)).toBe(1)
    expect(judge(rule(), board([[3, 0]]))).toBeNull()
  })

  it('may mean a win instead', () => {
    expect(judge(rule({ seats: [1], outcome: 'wins' }), board([[5, 1], [9, 1]]))).toBe(1)
  })

  it('takes its axes from a function, for a game that knows its board late', () => {
    expect(judge(rule({ seats: [0], axes: () => [[1, 0]] }), board([[2, 0], [22, 0]]))).toBe(1)
  })
})

describe('win.aligned: the AI reading', () => {
  const read = (state, playerIndex) => rule({ seats: [0] }).hooks.evaluate(state, { playerCount: 2, playerIndex })
  it('the watched side scores higher the further its pieces are from any one line', () => {
    const twoOff = board([[0, 0], [12, 0], [24, 0]])
    const oneOff = board([[0, 0], [10, 0], [24, 0]])
    expect(read(twoOff, 0)).toBeGreaterThan(read(oneOff, 0))
  })
  it('and its opponent scores higher the nearer they are', () => {
    const twoOff = board([[0, 0], [12, 0], [24, 0]])
    const oneOff = board([[0, 0], [10, 0], [24, 0]])
    expect(read(oneOff, 1)).toBeGreaterThan(read(twoOff, 1))
  })
})
