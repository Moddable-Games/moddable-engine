/**
 * The easier levels choose among the best moves, weighing how far apart they
 * score. A game declares how big a small mistake is in its own evaluation
 * (`evaluationScale`); chess counts in centipawns and declares nothing. The
 * Landlord's Game counts money, and read as centipawns a lot worth $64 more
 * than passing it looked like a small slip: easy turned it down a third of
 * the time.
 */
import { createMinimax } from '../src/minimax.js'
import { createSimulator } from '../src/simulator.js'

// Seat 0 picks one of two moves worth 64 apart; after that, seats only wait.
function choice(evaluationScale) {
  const plugin = {
    sliceName: 'toy',
    pureApplyMove: true,
    getLegalMoves: (state) => (state.done ? [{ kind: 'wait' }] : [{ kind: 'buy' }, { kind: 'pass' }]),
    applyMove: (move, state) => (move.kind === 'wait' ? state : { ...state, points: move.kind === 'buy' ? 64 : 0, done: true }),
    checkWin: () => null,
    ...(evaluationScale && { evaluationScale }),
  }
  const evaluate = (state, seat) => (seat === 0 ? state.points : -state.points)
  return createSimulator(plugin, { playerCount: 2, evaluate })
}

// How often, in 200 choices with a fixed sequence of random numbers, the
// weaker move is played at a spread of 1.
function passes(sim) {
  let seed = 7
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const ai = createMinimax(sim, { depth: 1, deterministic: true, nodes: 100, topN: 2, spread: 1, random })
  let n = 0
  for (let i = 0; i < 200; i++) if (ai.search({ points: 0, done: false }, 0).kind === 'pass') n++
  return n
}

test('a game that declares its scale makes mistakes sized in its own units', () => {
  // Read as centipawns, 64 apart is a small gap, and the weaker move is often played.
  expect(passes(choice())).toBeGreaterThan(40)
  // Declared as a lot priced at 8, 64 apart is eight small mistakes: almost never.
  expect(passes(choice(8))).toBeLessThan(5)
})
