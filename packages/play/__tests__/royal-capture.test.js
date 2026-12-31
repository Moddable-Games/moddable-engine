/**
 * A two-player game never goes on after a side loses its last royal piece.
 *
 * Losing it ends the game: by mate, by its capture where the rules allow
 * one, or by whatever the variant declares. A game that plays on without it
 * has let a King be taken that its own check test should have kept safe.
 * Random play over every variant found three such gaps at once:
 *
 *   Displacement Chess   swaps were added after the legality test, untested
 *   Metamachy            the Eagle's bent move attacked nothing in the check
 *                        test, which reads a board with no enemy marks
 *   Alice Chess          a move was tested where it landed, not on the other
 *                        board where the piece ends up
 *
 * Metamachy's took 429 plies of one playout to show, longer than this plays;
 * the bent mover's own test covers it (piece-definitions.test.js).
 *
 * Each was a different path to the same symptom, which is why this asks about
 * the symptom: any move generator and check test that disagree show up here,
 * whatever the cause. Games with no check are left out, and so are variants
 * with more seats, where a King left in check by a third player may be taken
 * (Vierschach's first King, Four-Handed Chess with no check at all).
 */

import '../test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../src/play.js'
import { createRng } from '../../core/index.js'
import { readFileSync } from 'fs'
import { join } from 'path'

const SEEDS = 4
const PLIES = 300

const manifest = JSON.parse(readFileSync(join(process.cwd(), 'play', 'playability-manifest.json'), 'utf8'))
  .filter(entry => entry.playable)

function royalPlugin(game) {
  return (game.raw.registry?.getPlugins?.() || []).find(plugin => typeof plugin.hasRoyal === 'function') || null
}

// The first move after which a seat that had a royal has none, and the game
// has not ended; null when every playout keeps its royals or ends.
function royalLostInPlay(family, variant) {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const game = createGameForFamily(family, { variant, rngSeed: seed })
    const plugin = royalPlugin(game)
    const rng = createRng(seed)
    const royals = () => [0, 1].map(seat => plugin.hasRoyal(game.getState().slice.board, seat))
    let before = royals()
    for (let ply = 0; ply < PLIES; ply++) {
      const moves = game.getLegalMoves()
      if (!moves.length) break
      const move = moves[Math.floor(rng.next() * moves.length)]
      const result = game.applyMove(move)
      if (result && result.winner !== null && result.winner !== undefined) break
      const verdict = game.checkWin()
      if (verdict !== null && verdict !== undefined) break
      const after = royals()
      const lost = [0, 1].find(seat => before[seat] && !after[seat])
      if (lost !== undefined) return { seed, ply, seat: lost, move }
      before = after
    }
  }
  return null
}

const variants = manifest.filter(({ family, variant }) => {
  const game = createGameForFamily(family, { variant, rngSeed: 1 })
  const plugin = royalPlugin(game)
  if (!plugin || game.raw.definition.players.names.length !== 2) return false
  // With no check (Antichess, Giveaway, Omnicide) the King is a piece like
  // any other, and taking it is the game.
  if (plugin.config?.noCheck) return false
  const board = game.getState().slice.board
  return plugin.hasRoyal(board, 0) || plugin.hasRoyal(board, 1)
})

describe('no two-player game goes on after a side loses its last royal', () => {
  test('there are variants to check', () => {
    expect(variants.length).toBeGreaterThan(100)
  })

  test.each(variants.map(({ family, variant }) => [`${family}/${variant}`, family, variant]))('%s', (_, family, variant) => {
    expect(royalLostInPlay(family, variant)).toBeNull()
  })
})
