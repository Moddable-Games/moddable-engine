import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { createAI } from '../../../play/src/sdk.js'
import { createRng } from '../../../core/index.js'

// Fox and Geese: the Geese win by leaving the Fox no move ("A player loses ...
// by being unable to move"). The AI counted every move of each side alike,
// so fifteen Geese valued their own thirty moves above the Fox's four,
// drifted sideways instead of closing in, and lost every game as the Geese,
// even against a Fox moving at random.
// The Geese's result against a Fox moving at random: 'win', 'loss', or
// 'open' when the game is still going.
function geeseResult(seed) {
  const game = createGameForFamily('asalto', { variant: 'fox-and-geese', rngSeed: seed })
  const ai = createAI('asalto', 'fox-and-geese', { difficulty: 'easy', rngSeed: seed })
  const rng = createRng(seed * 7919 + 1)
  const GEESE = 1
  for (let ply = 0; ply < 600; ply++) {
    const legal = game.getLegalMoves()
    if (!legal.length) return 'open'
    const seat = game.getState().players.currentIndex
    const move = seat === GEESE ? ai.pickMove(game.getState().slice, seat) : legal[Math.floor(rng.next() * legal.length)]
    const result = game.applyMove(move)
    if (result.winner !== null && result.winner !== undefined) return result.winner === GEESE ? 'win' : 'loss'
  }
  return 'open'
}

test('the Geese trap a Fox moving at random, and are not beaten by it', () => {
  // Seed 1 had lost in 549 plies; seeds 3 and 6 are won.
  const results = [1, 3, 6].map(geeseResult)
  expect(results).not.toContain('loss')
  expect(results.filter(r => r === 'win').length).toBeGreaterThanOrEqual(2)
})
