import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { createRng } from '../../../core/index.js'

// Four Player Shogi: a mated King "may be captured" on the mating player's
// next turn. Until then the mated seat has no legal move, and Shogi's rule is
// that a player with no legal move loses. The game had stopped there, with a
// seat to move and nothing to play: in this seeded game, at ply 1,156.

// Seeded random play, captures preferred, as the game was found.
function playOut(seed, maxPlies) {
  const game = createGameForFamily('shogi', { variant: 'four-player-shogi', rngSeed: seed })
  const rng = createRng(seed)
  for (let ply = 0; ply < maxPlies; ply++) {
    const legal = game.getLegalMoves()
    if (!legal.length) return { stuck: true, ply, game }
    const board = game.getState().slice.board
    const captures = legal.filter(m => m.capture || board[m.to])
    const move = captures.length && rng.next() < 0.8
      ? captures[Math.floor(rng.next() * captures.length)]
      : legal[Math.floor(rng.next() * legal.length)]
    game.applyMove(move)
    if (game.getState().players.eliminated.length) return { stuck: false, ply, game }
  }
  return { stuck: false, ply: maxPlies, game }
}

describe('Four Player Shogi: a seat with no legal move is out', () => {
  test('the game never leaves a seat to move with nothing to play', () => {
    const { stuck, ply, game } = playOut(1, 3000)
    expect({ stuck, ply }).toEqual(expect.objectContaining({ stuck: false }))
    expect(game.getState().players.eliminated.length).toBeGreaterThan(0)
  })
})
