import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { createSimulatorForFamily } from '../../../play/src/simulator-helper.js'

// Fox and Hounds: "A fox with no move has been trapped: the hounds win." The
// count had no reading of it (the pieces never change), and the AI as the
// Hounds marched forward until it had no move and the game was drawn.
test('the Hounds score higher with the Fox hemmed in than with it loose', () => {
  const game = createGameForFamily('square-grid', { variant: 'fox-and-hounds', rngSeed: 1 })
  const sim = createSimulatorForFamily('square-grid', game.getState(), { variant: 'fox-and-hounds' })
  const slice = game.getState().slice
  const at = (pieces) => {
    const board = new Array(64).fill(null)
    for (const [cell, type, owner] of pieces) board[cell] = { type, owner }
    return { ...slice, board }
  }
  // The Fox on a3 (40), at the edge with two ways out, against the same Fox
  // on d3 (43) with four: the same row, so the same distance from its goal.
  const hounds = [[1, 'hound', 1], [3, 'hound', 1], [5, 'hound', 1], [7, 'hound', 1]]
  const hemmed = sim.evaluatePosition(at([[40, 'fox', 0], ...hounds]), 1)
  const loose = sim.evaluatePosition(at([[43, 'fox', 0], ...hounds]), 1)
  expect(hemmed).toBeGreaterThan(loose)
})
