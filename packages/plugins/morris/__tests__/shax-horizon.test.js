import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { createAI } from '../../../play/src/sdk.js'
import { createRng } from '../../../core/index.js'

// Shax is settled by its last placements: once the board fills, the last man
// placed comes off, and a side with no man beside the hole has lost. Read
// three plies deep the AI could not see it. With five men still to place
// here, n11 and n19 hold and the other three placements lose, whatever the
// AI does after (found by playing every line to the end).
function position() {
  const game = createGameForFamily('morris', { variant: 'shax', rngSeed: 2 })
  const rng = createRng(2 * 7919 + 1)
  for (let ply = 0; ply < 19; ply++) {
    const legal = game.getLegalMoves()
    game.applyMove(legal[Math.floor(rng.next() * legal.length)])
  }
  return game.getState()
}

test('the AI reads the last placements to the full board', () => {
  const state = position()
  expect(state.slice.placed).toEqual([10, 9])
  for (const seed of [1, 2, 3, 4, 5]) {
    const ai = createAI('morris', 'shax', { difficulty: 'easy', rngSeed: seed, searchOpts: { deterministic: true } })
    expect(['n11', 'n19']).toContain(ai.pickMove(state.slice, state.players.currentIndex, state.players).to)
  }
})
