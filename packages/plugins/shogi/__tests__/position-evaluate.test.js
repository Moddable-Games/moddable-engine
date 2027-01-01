import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { createSimulatorForFamily } from '../../../play/src/simulator-helper.js'

// Taikyoku Shogi's pieces the count has no value for are worth what they
// reach, and where they stand counts. Every one of its two hundred types had
// counted as a Pawn-and-a-bit, and its armies went thousands of plies without
// a capture.
describe('Taikyoku Shogi: what the plugin adds to the count', () => {
  const game = createGameForFamily('shogi', { variant: 'taikyoku-shogi', rngSeed: 1 })
  const slice = game.getState().slice
  const sim = createSimulatorForFamily('shogi', game.getState(), { variant: 'taikyoku-shogi' })
  const kings = slice.board.map((piece, cell) => (piece && piece.type === 'king' ? cell : -1)).filter(cell => cell >= 0)

  function score(pieces, seat = 0) {
    const board = slice.board.map(() => null)
    for (const cell of kings) board[cell] = slice.board[cell]
    for (const [cell, type, owner] of pieces) board[cell] = { type, owner }
    return sim.evaluatePosition({ ...slice, board }, seat)
  }
  const centre = 18 * 36 + 18

  test('a Lion Dog, which ranges far, is worth more than a Stone General, which steps', () => {
    expect(score([[centre, 'lion_dog', 0]]) - score([[centre, 'stone_general', 0]])).toBeGreaterThan(1000)
  })

  test('no piece counts for more than a King', () => {
    expect(score([[centre, 'hook_mover', 0]])).toBeLessThan(score([]) + 20000)
  })

  test('a piece nearer the opposing King scores above the same piece further off', () => {
    const seat = slice.board[kings[0]].owner
    const theirs = kings.find(cell => slice.board[cell].owner !== seat)
    const toward = theirs < centre ? 36 : -36
    expect(score([[theirs + 3 * toward, 'stone_general', seat]], seat)).toBeGreaterThan(score([[theirs + 20 * toward, 'stone_general', seat]], seat))
  })
})
