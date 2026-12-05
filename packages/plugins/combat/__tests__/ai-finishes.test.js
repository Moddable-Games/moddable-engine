// engine#222. The AI plays every variant to a finish. Each seed listed here
// once stalled: a piece's own square read as unreachable (so every move off
// it looked like progress), a Flag carrier with no wish to go home, a carrier
// walled in by its own harbour, and two sides facing each other with nothing
// drawing either forward. Seeds whose games reach a position neither side
// can win are left out (each side's Mine Layer holding the other's Flag with
// no Destroyer left to sink it; a gun line no Bomber remains to break): the
// rules give no end for those.
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { findFamilyPlugin } from '../../../play/src/find-plugin.js'

const LIMIT = 1500

function playOut(variant, seed) {
  const game = createGameForFamily('lattaque', { variant, rngSeed: seed })
  const plugin = findFamilyPlugin(game.raw.registry.getPlugins(), 'lattaque')
  let plies = 0
  while (game.getState().slice.winner === null && plies < LIMIT) {
    const slice = game.getState().slice
    const n = plies
    game.applyMove(plugin.policy(slice, slice.toMove, game.getLegalMoves(), { random: () => ((n * 7919) % 100) / 100 }))
    plies++
  }
  return game.getState().slice.winner
}

describe('the AI plays each game to its end', () => {
  it.each([
    ['dover-patrol', 1], ['dover-patrol', 3], ['dover-patrol', 5], ['dover-patrol', 6], ['dover-patrol', 8], ['dover-patrol', 19], ['dover-patrol', 13], ['dover-patrol', 20],
    ['aviation', 2], ['aviation', 4], ['aviation', 5], ['aviation', 6],
    ['tri-tactics', 1], ['tri-tactics', 2],
    ['standard', 1], ['standard', 2],
  ])('%s, seed %i', (variant, seed) => {
    expect(playOut(variant, seed)).not.toBeNull()
  })
})
