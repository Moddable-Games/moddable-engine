import { createGameForFamily } from '../../../play/index.js'
import '../../../play/test-helpers/setup-rules-reader.js'

// Los Alamos Vierschach (engine#246), held to its page: two allied teams side
// by side, Vierschach's batting order, a checkmated player eliminated, a team
// winning only when both opposing Kings are mated, and every army's pawns with
// their double step. The board is 10x10 with its corners void; a cell is
// row x 10 + column. Red is South, yellow North, green East, blue West.

const VARIANT = 'los-alamos-vierschach'
const at = (r, c) => r * 10 + c
const piece = (type, owner) => ({ type, owner })

// A game holding only the pieces given, with `seat` to move at `step` of the
// cycle [0, 1, 3, 2].
function position(pieces, seat, step, eliminated = []) {
  const game = createGameForFamily('chess', { variant: VARIANT })
  const state = game.getState()
  const board = state.slice.board.map(() => null)
  for (const [r, c, type, owner] of pieces) board[at(r, c)] = piece(type, owner)
  game.loadState({
    ...state,
    slice: { ...state.slice, board, enPassantTarget: null },
    players: { ...state.players, currentIndex: seat, orderStep: step, lastNormalIndex: seat, eliminated },
  })
  return game
}

describe('Los Alamos Vierschach', () => {
  test('play goes South, North, West, East, so the teams alternate', () => {
    const game = createGameForFamily('chess', { variant: VARIANT })
    const order = []
    for (let i = 0; i < 8; i++) {
      order.push(game.getState().players.currentIndex)
      game.applyMove(game.getLegalMoves()[0])
    }
    expect(order).toEqual([0, 1, 3, 2, 0, 1, 3, 2])
  })

  test('every army\'s pawns have their double step, the side armies\' included', () => {
    for (const seat of [0, 1, 2, 3]) {
      const game = createGameForFamily('chess', { variant: VARIANT })
      const state = game.getState()
      game.loadState({ ...state, players: { ...state.players, currentIndex: seat, lastNormalIndex: seat } })
      const board = game.getState().slice.board
      // Two ranks is 20 cells; two files is 2.
      const twoSquares = game.getLegalMoves().filter(m => board[m.from]?.type === 'pawn' && !m.capture && [20, 2].includes(Math.abs(m.to - m.from)))
      expect({ seat, doubles: twoSquares.length }).toEqual({ seat, doubles: 6 })
    }
  })

  test('a mate is settled for the seat due next in the batting order, and the mated army leaves the board', () => {
    // Yellow's rook comes to row 2 and mates Blue in the corner of the West
    // arm; the queen covers the King's other squares. Blue is due after Yellow,
    // Green after Blue: seat order would have looked at Green first.
    const game = position([
      [9, 5, 'king', 0],
      [0, 4, 'king', 1], [6, 5, 'rook', 1], [4, 1, 'queen', 1],
      [5, 9, 'king', 2],
      [2, 0, 'king', 3], [6, 0, 'knight', 3], [7, 0, 'pawn', 3],
    ], 1, 1)
    const mate = game.getLegalMoves().find(m => m.from === at(6, 5) && m.to === at(2, 5))
    const result = game.applyMove(mate)
    expect(result.ok).toBe(true)
    expect(result.winner).toBeNull()
    const after = game.getState()
    expect(after.slice.board.filter(cell => cell && cell.owner === 3)).toEqual([])
    // Gone, not handed to the mater as in Yalta: the knight and pawn are off the board.
    expect([after.slice.board[at(6, 0)], after.slice.board[at(7, 0)]]).toEqual([null, null])
    expect(after.players.eliminated).toEqual([3])
    expect(after.players.currentIndex).toBe(2)
  })

  test('mating one King of a team does not end the game; mating the second wins it for the other team', () => {
    // Blue is already out. Green's rook comes down to row 9 beside Red's King,
    // which the queen hems in: Red is mated, and with it the South-West team.
    const game = position([
      [9, 2, 'king', 0],
      [0, 4, 'king', 1],
      [5, 9, 'king', 2], [5, 6, 'rook', 2], [7, 3, 'queen', 2],
    ], 2, 3, [3])
    const mate = game.getLegalMoves().find(m => m.from === at(5, 6) && m.to === at(9, 6))
    const result = game.applyMove(mate)
    expect(result.ok).toBe(true)
    expect(result.winner).toEqual({ team: [1, 2] })
  })

  test('Vierschach\'s East and West armies have their double step too (14x14, two files is 2 cells)', () => {
    for (const seat of [2, 3]) {
      const game = createGameForFamily('chess', { variant: 'vierschach' })
      const state = game.getState()
      game.loadState({ ...state, players: { ...state.players, currentIndex: seat, lastNormalIndex: seat } })
      const board = game.getState().slice.board
      const twoFiles = game.getLegalMoves().filter(m => board[m.from]?.type === 'pawn' && Math.abs(m.to - m.from) === 2)
      expect({ seat, doubles: twoFiles.length }).toEqual({ seat, doubles: 8 })
    }
  })
})
