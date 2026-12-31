/**
 * A game of more than two seats, every seat for itself (engine#266). The
 * search had flipped the score's sign every ply, as if two were playing: a
 * position was scored from whichever seat was next, negated, and a seat two
 * turns away counted as an ally.
 */
import '../../play/test-helpers/setup-rules-reader.js'
import { createMinimax } from '../src/minimax.js'
import { createSimulator } from '../src/simulator.js'
import { createSimulatorForFamily } from '../../play/src/simulator-helper.js'
import { createGameForFamily } from '../../play/src/play.js'
import { createAI } from '../../play/src/sdk.js'

// Three seats, each with a stock of points. Seat 0's moves take points from
// another seat: `take` says from whom and how many. Every seat is worth its
// own points less everyone else's.
function toyGame(moves) {
  const plugin = {
    sliceName: 'toy',
    pureApplyMove: true,
    getLegalMoves: () => moves,
    applyMove: (move, state) => {
      const points = state.points.slice()
      points[move.from] -= move.take
      return { points }
    },
    checkWin: () => null,
  }
  const evaluate = (state, seat) => state.points.reduce((sum, p, s) => sum + (s === seat ? p : -p), 0)
  return createSimulator(plugin, { playerCount: 3, evaluate })
}

describe('searching a game of more than two seats (engine#266)', () => {
  test('a rival is a rival whichever seat it is: the larger prize is taken', () => {
    // 3 from seat 2 or 2 from seat 1. Scored from seat 1's side and negated,
    // taking from seat 2 looked like a loss.
    const sim = toyGame([{ from: 2, to: 2, take: 3 }, { from: 1, to: 1, take: 2 }])
    const ai = createMinimax(sim, { depth: 1, deterministic: true, nodes: 1000, topN: 1, spread: 0 })
    const move = ai.search({ points: [10, 10, 10] }, 0)
    expect(move.from).toBe(2)
  })

  test('the next seat is the one the game declares, not the next seat number', () => {
    const sim = createSimulatorForFamily('chess', null, { variant: 'gygax-four-player' })
    // South, West, North, East: seats 0, 3, 1, 2.
    expect([0, 3, 1, 2].map(seat => sim.nextPlayer(seat, false))).toEqual([3, 1, 2, 0])
    expect(sim.previousPlayer(0)).toBe(2)
  })

  test('a seat knocked out is the end of the game only for that seat', () => {
    const plugin = { sliceName: 'toy', checkWin: () => ({ eliminate: 2 }) }
    const sim = createSimulator(plugin, { playerCount: 4 })
    expect(sim.outcomeAfter({}, 0)).toEqual({ eliminate: 2 })
    const named = createSimulator({ sliceName: 'toy', checkWin: () => 'scarlet' }, { playerCount: 4, playerNames: ['gold', 'scarlet', 'white', 'black'] })
    expect(named.outcomeAfter({}, 0)).toBe(1)
  })

  test('Gygax Chess for Four is searched seat against the rest and plays a legal move', () => {
    const game = createGameForFamily('chess', { variant: 'gygax-four-player', rngSeed: 1 })
    // On a small node budget, not the clock: a slow CI runner timed out of
    // the first iteration and fell back on an unscored move.
    const ai = createAI('chess', 'gygax-four-player', { difficulty: 'easy', rngSeed: 1, searchOpts: { deterministic: true, nodes: 300 } })
    const move = ai.pickMove(game.getState().slice, 0)
    const legal = game.getLegalMoves()
    expect(legal.some(m => m.from === move.from && m.to === move.to)).toBe(true)
    expect(['search', 'partial']).toContain(ai.stats().chosenBy)
  })
})
