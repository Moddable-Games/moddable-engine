import '../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../play/src/play.js'
import { createAI } from '../../play/src/sdk.js'

// engine#267. On a very large board the AI's time went on building move lists
// rather than searching: at easy (400 ms) Taikyoku Shogi's AI could not score
// every move it had even once, and played whichever came fourth in the list.
// The floor is far below what a laptop reaches (depth 2, about 1,400
// positions), so a slow shared runner still clears it.

describe('search on the largest boards (engine#267)', () => {
  test('Taikyoku at easy scores every move and chooses by search', () => {
    const game = createGameForFamily('shogi', { variant: 'taikyoku-shogi', rngSeed: 1 })
    const ai = createAI('shogi', 'taikyoku-shogi', { difficulty: 'easy', rngSeed: 1 })
    for (let ply = 0; ply < 2; ply++) {
      const move = ai.pickMove(game.getState().slice, ply % 2)
      const stats = ai.stats()
      expect(stats.chosenBy).toBe('search')
      expect(stats.depthCompleted).toBeGreaterThanOrEqual(1)
      game.applyMove(move)
    }
  })
})
