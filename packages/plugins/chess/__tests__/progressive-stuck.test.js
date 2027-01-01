import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// "If, during their turn, a player has no legal moves but is not in check, the
// game is a draw by progressive stalemate" (Progressive chess, Wikipedia, for
// both the Scottish and the Italian rules). The game had stopped instead, with
// the seat to move partway through its series and nothing it could play.
//
// White is to make a long series with a King on f1 and a Pawn on b2. After
// b3 the Pawn is blocked by b4, and every square round the King is covered:
// e1 by the Bishop on h4, e2 and g2 by the Knight on f4, f2 and g1 by the Rook
// on g2. The King is not in check.
function stuckAfterB3(variant) {
  const game = createGameForFamily('chess', { variant, rngSeed: 1 })
  const slice = game.getState().slice
  const board = new Array(64).fill(null)
  board[23] = { type: 'king', owner: 1 } // h6
  board[39] = { type: 'bishop', owner: 1 } // h4
  board[33] = { type: 'pawn', owner: 1 } // b4
  board[37] = { type: 'knight', owner: 1 } // f4
  board[47] = { type: 'pawn', owner: 1 } // h3
  board[54] = { type: 'rook', owner: 1 } // g2
  board[61] = { type: 'king', owner: 0 } // f1
  board[49] = { type: 'pawn', owner: 0 } // b2
  const none = { 0: { king: false, queen: false }, 1: { king: false, queen: false } }
  game.loadState({ slice: { ...slice, board, castlingRights: none, enPassant: null, halfmoveClock: 0, _turn: { number: 24, moves: 0 } } })
  const move = game.getLegalMoves().find(m => m.from === 49 && m.to === 41)
  return game.applyMove(move)
}

describe('a player with no move partway through a series', () => {
  test('Progressive: the game is drawn', () => {
    expect(stuckAfterB3('progressive').winner).toBe('draw')
  })

  test('Progressive Italian: the game is drawn', () => {
    expect(stuckAfterB3('progressive-italian').winner).toBe('draw')
  })
})
