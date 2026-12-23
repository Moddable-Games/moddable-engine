import { createGameForVariant } from '../../../play/src/fen.js'
import '../../../play/test-helpers/setup-rules-reader.js'
import '../../index.js'

// The Go variants won by something other than territory end through shared
// rules switched on in their pages (engine#88): a line (win.line), a number of
// captures (win.threshold). Without passing, a full board is a draw, which is
// Go's own. Played through real games.

function game(variant) {
  return createGameForVariant('go', variant)
}
const at = (g, r, c) => r * g.topology.cols + c

// Plays points in turn, Black first, and returns the game.
function play(variant, points) {
  const g = game(variant)
  for (const [r, c] of points) {
    const move = g.getLegalMoves().find(m => m.coord === at(g, r, c))
    if (!move) throw new Error(`${r},${c} is not legal`)
    g.applyMove(move)
  }
  return g
}

// A position: Black's and White's points, the one played last, any captures.
function position(variant, { black = [], white = [], last = null, captures = { 0: 0, 1: 0 }, fill = null }) {
  const g = game(variant)
  const state = g.getState()
  const cols = g.topology.cols
  const board = state.slice.board.map((cell, point) => (fill ? fill(Math.floor(point / cols), point % cols) : null))
  for (const [r, c] of black) board[at(g, r, c)] = 'black'
  for (const [r, c] of white) board[at(g, r, c)] = 'white'
  g.loadState({ ...state, slice: { ...state.slice, board, lastPlaced: last === null ? null : at(g, ...last), captures } })
  return g
}
const row = (r, from, to) => Array.from({ length: to - from + 1 }, (_, i) => [r, from + i])

describe('Gomoku', () => {
  it('five in a row wins', () => {
    const moves = []
    for (let c = 0; c < 5; c++) { moves.push([0, c]); if (c < 4) moves.push([2, c]) }
    expect(play('gomoku', moves).checkWin()).toBe(0)
  })

  it('down a column and along either diagonal too', () => {
    const line = (dr, dc, r0, c0) => Array.from({ length: 5 }, (_, i) => [r0 + dr * i, c0 + dc * i])
    expect(position('gomoku', { black: line(1, 0, 3, 3), last: [5, 3] }).checkWin()).toBe(0)
    expect(position('gomoku', { black: line(1, 1, 3, 3), last: [5, 5] }).checkWin()).toBe(0)
    expect(position('gomoku', { white: line(1, -1, 3, 9), last: [5, 7] }).checkWin()).toBe(1)
  })

  it('six in a row does not', () => {
    expect(position('gomoku', { black: row(0, 0, 5), last: [0, 3] }).checkWin()).toBeNull()
  })

  it('a full board with no line is a draw', () => {
    // Pairs of each colour along a row, shifted every row: no three in a line.
    const fill = (r, c) => ((c + 2 * r) % 4 < 2 ? 'black' : 'white')
    expect(position('gomoku', { fill, last: [0, 0] }).checkWin()).toBe('draw')
  })
})

describe('Renju', () => {
  it('an overline loses for Black', () => {
    expect(position('renju', { black: row(0, 0, 5), last: [0, 3] }).checkWin()).toBe(1)
  })

  it('an overline wins for White', () => {
    expect(position('renju', { white: row(0, 0, 5), last: [0, 3] }).checkWin()).toBe(1)
  })

  it('exactly five wins for Black', () => {
    expect(position('renju', { black: row(0, 0, 4), last: [0, 2] }).checkWin()).toBe(0)
  })
})

describe('Ninuki Renju', () => {
  it('five or more in a row wins', () => {
    expect(position('ninuki-renju', { black: row(0, 0, 5), last: [0, 3] }).checkWin()).toBe(0)
  })

  it('ten captured stones win', () => {
    expect(position('ninuki-renju', { black: [[7, 7]], last: [7, 7], captures: { 0: 0, 1: 10 } }).checkWin()).toBe(1)
    expect(position('ninuki-renju', { black: [[7, 7]], last: [7, 7], captures: { 0: 9, 1: 0 } }).checkWin()).toBeNull()
  })
})

describe('Capture Go', () => {
  it('the first capture wins', () => {
    // White's corner stone, taken by Black's second.
    expect(play('capture-go', [[0, 1], [0, 0], [1, 0]]).checkWin()).toBe(0)
  })

  it('no capture, no winner', () => {
    expect(play('capture-go', [[0, 1], [4, 4]]).checkWin()).toBeNull()
  })
})
