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

  test('a budget spent before the first iteration ends leaves the move unscored', () => {
    const ai = createMinimax(toySimulator(40), { depth: 3, deterministic: true, nodes: 10, topN: 1, spread: 0 })
    ai.search(start, 0)
    const stats = ai.getStats()
    expect(stats.depthCompleted).toBe(0)
    expect(stats.depthStarted).toBe(1)
    expect(stats.rootMoves).toBe(40)
    expect(stats.rootScored).toBeLessThan(40)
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
