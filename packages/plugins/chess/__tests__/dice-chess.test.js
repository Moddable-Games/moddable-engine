import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#274. Dice Chess: "Before each move, the player rolls two dice.
// Numbers correspond to piece types: 1 = Pawn, 2 = Knight, 3 = Bishop,
// 4 = Rook, 5 = Queen, 6 = King." Doubles move any piece, castling needs a 4,
// a 6 or doubles, a throw no piece can use passes the turn, and a King left in
// check that way can be taken.

const KING = 'king'
const ROOK = 'rook'

function diceGame() {
  return createGameForFamily('chess', { variant: 'dice-chess', rngSeed: 1 })
}

const throwOf = (value) => ({ action: 'throw', value })

describe('Dice Chess (engine#274)', () => {
  test('every turn starts with a throw of two dice, kept in the game', () => {
    const game = diceGame()
    expect(game.getLegalMoves()).toEqual([{ action: 'throw' }])
    game.applyMove(throwOf([2, 3]))
    expect(game.getState().slice._thrown).toEqual([2, 3])
  })

  test('the two dice name the pieces that may move', () => {
    const game = diceGame()
    game.applyMove(throwOf([2, 3]))
    // Knight and Bishop: only the Knights can move from the start.
    const board = game.getState().slice.board
    const movers = new Set(game.getLegalMoves().map(m => board[m.from].type))
    expect([...movers]).toEqual(['knight'])
    expect(game.getLegalMoves()).toHaveLength(4)
  })

  test('doubles move any piece', () => {
    const game = diceGame()
    game.applyMove(throwOf([4, 4]))
    expect(game.getLegalMoves()).toHaveLength(20)
  })

  test('a throw no piece can use passes the turn, and is no draw', () => {
    const game = diceGame()
    // Rook and Queen cannot move from the start.
    const result = game.applyMove(throwOf([4, 5]))
    expect(result.winner).toBeNull()
    expect(game.getState().currentPlayer).toBe('black')
    expect(game.getLegalMoves()).toEqual([{ action: 'throw' }])
  })

  test('castling is allowed on a Rook throw as well as a King throw', () => {
    const game = diceGame()
    const state = game.getState()
    const board = state.slice.board.slice()
    board[61] = null // f1
    board[62] = null // g1
    game.loadState({ slice: { ...state.slice, board } })
    game.applyMove(throwOf([4, 1]))
    expect(game.getLegalMoves().some(m => m.castle)).toBe(true)
    game.loadState({ slice: { ...state.slice, board } })
    game.applyMove(throwOf([2, 1]))
    expect(game.getLegalMoves().some(m => m.castle)).toBe(false)
  })

  test('a King left in check by a dead throw is taken, and that ends the game', () => {
    const game = diceGame()
    const state = game.getState()
    const board = new Array(64).fill(null)
    board[0] = { type: KING, owner: 1 } // a8, in check down the a-file
    board[56] = { type: ROOK, owner: 0 } // a1
    board[63] = { type: KING, owner: 0 } // h1
    const noCastling = { 0: { king: false, queen: false }, 1: { king: false, queen: false } }
    game.loadState({ slice: { ...state.slice, board, castlingRights: noCastling, _thrown: null }, players: { currentIndex: 1 } })
    // Black has only its King and throws a Pawn and a Knight: the turn passes.
    game.applyMove(throwOf([1, 2]))
    expect(game.getState().currentPlayer).toBe('white')
    game.applyMove(throwOf([4, 1]))
    const take = game.getLegalMoves().find(m => m.from === 56 && m.to === 0)
    expect(take).toBeDefined()
    expect(game.applyMove(take).winner).toBe(0)
  })
})
