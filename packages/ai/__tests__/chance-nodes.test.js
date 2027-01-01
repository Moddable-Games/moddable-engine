/**
 * A move left to chance is searched over every outcome, each by its odds
 * (engine#276). The search had rolled the dice from its own copy of the game's
 * generator and planned around that one roll.
 */
import { createMinimax } from '../src/minimax.js'
import { createSimulator } from '../src/simulator.js'

// Seat 0 takes a point, or gambles: a throw that, rolled the way the game's
// generator happens to roll it, gains 10, and otherwise loses 30, even odds.
function gambleGame({ offersOutcomes }) {
  const plugin = {
    sliceName: 'toy',
    pureApplyMove: true,
    getLegalMoves: (state, full) => {
      if (full.__players.currentIndex !== 0 || state.phase === 'done') return [{ kind: 'pass' }]
      if (state.phase === 'throw') return [{ action: 'throw' }]
      return [{ kind: 'safe' }, { kind: 'gamble' }]
    },
    applyMove: (move, state) => {
      if (move.kind === 'safe') return { ...state, points: state.points + 1, phase: 'done' }
      if (move.kind === 'gamble') return { state: { ...state, phase: 'throw' }, continueTurn: true }
      if (move.action === 'throw') return { ...state, points: state.points + (move.value ?? 10), phase: 'done' }
      return state
    },
    checkWin: () => null,
  }
  if (offersOutcomes) {
    plugin.chanceOutcomes = (move) => (move.action === 'throw' && move.value === undefined
      ? [{ move: { action: 'throw', value: 10 }, probability: 0.5 }, { move: { action: 'throw', value: -30 }, probability: 0.5 }]
      : null)
  }
  const evaluate = (state, seat) => (seat === 0 ? state.points : -state.points)
  return createSimulator(plugin, { playerCount: 2, evaluate })
}

const search = (sim) => createMinimax(sim, { depth: 3, deterministic: true, nodes: 1000, topN: 1, spread: 0 })
  .search({ points: 0, phase: 'choose' }, 0).kind

test('a gamble that loses on average is turned down for a sure point', () => {
  expect(search(gambleGame({ offersOutcomes: true }))).toBe('safe')
})

test('a game that offers no outcomes is searched as before, on the one roll it makes', () => {
  expect(search(gambleGame({ offersOutcomes: false }))).toBe('gamble')
})
