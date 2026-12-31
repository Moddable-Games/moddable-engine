import '../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../play/src/play.js'
import { createAI } from '../../play/src/sdk.js'

// A side left without a move has not always drawn. Surakarta's rulebook says
// a stalemated side loses (`stalemateMeaning: loss`), and taking the last
// enemy stone leaves it so. The search had scored every position without a
// move as checkmate or a drawn stalemate, so taking the last stone looked
// like a draw, worse than keeping a stone up: the AI never finished a game,
// and lost 10 of 10 to a random mover.

function position(cells) {
  return [...cells].map(c => (c === 'w' ? { type: 'stone', owner: 0 } : c === 'b' ? { type: 'stone', owner: 1 } : null))
}

describe('what having no move means is the game\'s to say', () => {
  test('Surakarta: the AI takes the last enemy stone', () => {
    const game = createGameForFamily('surakarta', { variant: 'standard', rngSeed: 1 })
    const state = game.getState()
    game.loadState({ slice: { ...state.slice, board: position('..........b..................www..w.'), halfmoveClock: 0 } })
    const ai = createAI('surakarta', 'standard', { difficulty: 'easy', rngSeed: 1, searchOpts: { deterministic: true } })
    const move = ai.pickMove(game.getState().slice, 0)
    expect(move).toMatchObject({ from: 31, to: 10 })
    expect(game.applyMove(move).winner).toBe(0)
  })

  test('chess: the AI still plays the mate', () => {
    // Black to move would be mated; White to move mates with Qg7.
    const game = createGameForFamily('chess', { variant: 'standard', rngSeed: 1 })
    const state = game.getState()
    const board = new Array(64).fill(null)
    board[7] = { type: 'king', owner: 1 } // h8
    board[21] = { type: 'king', owner: 0 } // f6
    board[38] = { type: 'queen', owner: 0 } // g3 -> mates on g7
    board[46] = null
    const none = { 0: { king: false, queen: false }, 1: { king: false, queen: false } }
    game.loadState({ slice: { ...state.slice, board, castlingRights: none, enPassant: null } })
    const ai = createAI('chess', 'standard', { difficulty: 'easy', rngSeed: 1, searchOpts: { deterministic: true } })
    const move = ai.pickMove(game.getState().slice, 0)
    const result = game.applyMove(move)
    expect(result.winner).toBe(0)
  })
})
