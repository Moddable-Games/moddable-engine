import '../test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../src/play.js'
import { createAI } from '../src/sdk.js'

// An AI given a seed plays the same game every time. The choice among the
// best few moves came from Math.random, whatever the seed, so a test of what
// the AI does passed or failed by chance (a bare King was mated two times in
// four, or three) and no arena run could be repeated.
function playedBy(seed) {
  const game = createGameForFamily('chess', { variant: 'standard', rngSeed: seed })
  const ai = createAI('chess', 'standard', { difficulty: 'easy', rngSeed: seed, searchOpts: { deterministic: true, nodes: 800 } })
  const moves = []
  for (let ply = 0; ply < 24; ply++) {
    const state = game.getState()
    const move = ai.pickMove(state.slice, state.players.currentIndex)
    moves.push(`${move.from}-${move.to}`)
    game.applyMove(move)
  }
  return moves.join(' ')
}

test('the same seed plays the same moves', () => {
  expect(playedBy(5)).toBe(playedBy(5))
})
