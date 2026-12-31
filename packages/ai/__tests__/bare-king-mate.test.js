import '../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../play/src/play.js'
import { createAI } from '../../play/src/sdk.js'
import { createRng } from '../../core/index.js'

// A side with nothing left but its King can only be mated, and a search a few
// plies deep that counts material cannot see how: with a Queen against a lone
// King the AI mated a random defender once in twenty games, drawing the rest by
// the fifty-move rule. Squares left to the bare King, and steps between it and
// the hunting pieces, now count against the hunter.

function kingAndPieceAgainstKing(seed, piece) {
  const game = createGameForFamily('chess', { variant: 'standard', rngSeed: seed })
  const state = game.getState()
  const board = new Array(64).fill(null)
  board[36] = { type: 'king', owner: 0 } // e4
  board[27] = { type: 'king', owner: 1 } // d5
  board[63] = { type: piece, owner: 0 } // h1
  const none = { 0: { king: false, queen: false }, 1: { king: false, queen: false } }
  game.loadState({ slice: { ...state.slice, board, castlingRights: none, enPassant: null, halfmoveClock: 0 } })
  return game
}

function mates(seed, piece) {
  const game = kingAndPieceAgainstKing(seed, piece)
  const ai = createAI('chess', 'standard', { difficulty: 'easy', rngSeed: seed, searchOpts: { deterministic: true } })
  const rng = createRng(seed)
  for (let ply = 0; ply < 100; ply++) {
    const legal = game.getLegalMoves()
    if (!legal.length) return false
    const move = game.getState().currentPlayer === 'white'
      ? ai.pickMove(game.getState().slice, 0)
      : legal[Math.floor(rng.next() * legal.length)]
    const result = game.applyMove(move)
    if (result.winner !== null && result.winner !== undefined) return result.winner === 0
  }
  return false
}

describe('the AI mates a bare King', () => {
  test('King and Queen against King, three of four random defences at least inside the fifty-move rule', () => {
    const won = [1, 2, 3, 4].filter(seed => mates(seed, 'queen')).length
    expect(won).toBeGreaterThanOrEqual(3)
  })
})
