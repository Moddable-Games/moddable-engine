/**
 * What a search reports about itself (engine#265): how deep it finished, how
 * deep it started, how many root moves it scored, and how the move was chosen.
 * Self-play measures every AI change by these.
 */
import { createMinimax } from '../src/minimax.js'

// A toy game: each position offers `width` moves, numbered; a move adds its
// number to the mover's total. Positions are worth the difference in totals.
function toySimulator(width) {
  return {
    playerCount: 2,
    hasMakeUnmake: false,
    getLegalMoves: () => Array.from({ length: width }, (_, i) => ({ from: i, to: i })),
    applyMove(state, move, player) {
      const totals = state.totals.slice()
      totals[player] += move.from
      return { state: { totals }, continueTurn: false }
    },
    nextPlayer: (player) => 1 - player,
    evaluatePosition: (state, player) => state.totals[player] - state.totals[1 - player],
    positionKey: (state, player) => `${state.totals.join(',')}:${player}`,
  }
}

const start = { totals: [0, 0] }

describe('search statistics (engine#265)', () => {
  test('a search that finishes its iterations reports the depth and every root move scored', () => {
    const ai = createMinimax(toySimulator(5), { depth: 2, deterministic: true, nodes: 100000, topN: 1, spread: 0 })
    const move = ai.search(start, 0)
    const stats = ai.getStats()
    expect(move.from).toBe(4)
    expect(stats.depthCompleted).toBe(2)
    expect(stats.depthStarted).toBe(2)
    expect(stats.rootMoves).toBe(5)
    expect(stats.rootScored).toBe(5)
    expect(stats.chosenBy).toBe('search')
    expect(stats.nodesSearched).toBeGreaterThan(5)
  })

  test('a budget spent part way through the first iteration plays the best move it scored (engine#268)', () => {
    // Moves are worth their number, and the list runs from 0 upwards, so the
    // first iteration scores the worst moves first and stops short of the
    // rest. The best of those it scored is the last; the first in the list,
    // or the fourth, is what an unscored search fell back on.
    for (const topN of [1, 4]) {
      const ai = createMinimax(toySimulator(40), { depth: 3, deterministic: true, nodes: 10, topN, spread: 0 })
      const move = ai.search(start, 0)
      const stats = ai.getStats()
      expect(stats.depthCompleted).toBe(0)
      expect(stats.depthStarted).toBe(1)
      expect(stats.rootMoves).toBe(40)
      expect(stats.rootScored).toBeGreaterThan(1)
      expect(stats.rootScored).toBeLessThan(40)
      expect(stats.chosenBy).toBe('partial')
      expect(move.from).toBe(stats.rootScored - 1)
    }
  })

  test('with a spread, unscored moves are never weighed: the scored ones are chosen between', () => {
    const ai = createMinimax(toySimulator(40), { depth: 3, deterministic: true, nodes: 10, topN: 40, spread: 1, random: () => 0.999 })
    const move = ai.search(start, 0)
    expect(move.from).toBeLessThan(ai.getStats().rootScored)
  })

  test('a move whose search the budget cut short is not scored, so the depth is not finished', () => {
    // Five moves at depth 1 cost two positions each. Nine positions finish
    // four of them and stop inside the fifth, whose half-made score of 0 had
    // been kept and the depth counted as done.
    const ai = createMinimax(toySimulator(5), { depth: 1, deterministic: true, nodes: 9, topN: 1, spread: 0 })
    const move = ai.search(start, 0)
    const stats = ai.getStats()
    expect(stats.depthCompleted).toBe(0)
    expect(stats.rootScored).toBe(4)
    expect(stats.chosenBy).toBe('partial')
    expect(move.from).toBe(3)
  })

  test('a clock spent before any move is scored leaves the move unscored', () => {
    const slow = toySimulator(40)
    const getLegalMoves = slow.getLegalMoves
    slow.getLegalMoves = (...args) => { const until = Date.now() + 5; while (Date.now() < until); return getLegalMoves(...args) }
    const ai = createMinimax(slow, { depth: 3, timeLimit: 1, topN: 1, spread: 0 })
    ai.search(start, 0)
    const stats = ai.getStats()
    expect(stats.rootScored).toBe(0)
    expect(stats.chosenBy).toBe('unscored')
  })

  test('a single legal move is played without a search', () => {
    const ai = createMinimax(toySimulator(1), { depth: 3, deterministic: true, nodes: 1000 })
    ai.search(start, 0)
    const stats = ai.getStats()
    expect(stats.chosenBy).toBe('only')
    expect(stats.rootMoves).toBe(1)
    expect(stats.depthStarted).toBe(0)
  })
})
