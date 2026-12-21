import { createGameForFamily, loadFen, toFen, fenAfterMove, findLegalMove, writeMove, loadPuzzle } from '../index.js'
import '../test-helpers/setup-rules-reader.js'

// The play entry point carries the full-FEN reader and writer (engine#245), so
// a consumer loads a position with every field it states rather than through
// `setup`, which reads only the board.

describe('full FENs from the play entry point', () => {
  test('a FEN with Black to move, part castling rights, en passant and clocks loads and writes back unchanged', () => {
    for (const fen of [
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
      'r3k2r/8/8/8/8/8/8/R3K2R w Kq - 12 40',
    ]) {
      const game = createGameForFamily('chess', { variant: 'standard' })
      loadFen(game, fen)
      expect(toFen(game)).toBe(fen)
    }
  })

  test('the fields land in the game: the side to move and the castling rights', () => {
    const game = createGameForFamily('chess', { variant: 'standard' })
    loadFen(game, 'r3k2r/8/8/8/8/8/8/R3K2R b Kq - 12 40')
    expect(game.getState().players.currentIndex).toBe(1)
    // Black keeps only the queenside: the king may go to c8 (2) and not g8 (6).
    const castles = game.getLegalMoves().filter(m => m.castle).map(m => m.to)
    expect(castles).toEqual([2])
  })

  test('a move applied by the engine gives the next FEN, en passant square and clocks included', () => {
    expect(fenAfterMove('chess', 'standard', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', 'd7d5'))
      .toBe('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2')
  })

  test('the move helpers are reachable too', () => {
    const game = createGameForFamily('chess', { variant: 'standard' })
    loadFen(game, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
    const move = findLegalMove(game, 'e2e4')
    expect(move).toMatchObject({ from: 52, to: 36 })
    expect(typeof writeMove(move)).toBe('string')
    expect(loadPuzzle(createGameForFamily('chess', { variant: 'standard' }), { position: '8/8/8/8/8/8/8/K6k w - - 0 1' })).toBeTruthy()
  })
})
