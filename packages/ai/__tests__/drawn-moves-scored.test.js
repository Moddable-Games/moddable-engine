/**
 * The easier levels draw their move from the best few, weighing how far apart
 * they score. Alpha-beta at the root scored each move after the first only as
 * far as it needed to know it was no better: a move that loses came back
 * scored level with the best, and the draw among "equals" played it. The
 * deeper the search, the more lines end decided, and the more often: reading
 * Shax's last placements to the end, the AI picked a losing placement over
 * the two that held.
 */
import { createMinimax } from '../src/minimax.js'
import { createSimulator } from '../src/simulator.js'

// Seat 0 picks one of four moves. After `safe`, nothing happens. After any
// other, seat 1's first reply is harmless and its second wins on the spot.
function toy() {
  const plugin = {
    sliceName: 'toy',
    pureApplyMove: true,
    getLegalMoves: (state) => {
      if (state.winner !== null || state.replied) return []
      if (state.picked === null) return ['safe', 'a', 'b', 'c'].map(kind => ({ kind }))
      return [{ kind: 'harmless' }, { kind: 'strike' }]
    },
    applyMove: (move, state) => {
      if (state.picked === null) return { ...state, picked: move.kind }
      const winner = move.kind === 'strike' && state.picked !== 'safe' ? 1 : null
      return { ...state, replied: true, winner }
    },
    checkWin: (state) => state.winner,
  }
  const evaluate = () => 0
  return createSimulator(plugin, { playerCount: 2, evaluate })
}

test('a move drawn from the best few is never one that loses', () => {
  let seed = 11
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const ai = createMinimax(toy(), { depth: 2, deterministic: true, nodes: 1000, topN: 4, spread: 1, random })
  const picks = new Set()
  for (let i = 0; i < 100; i++) picks.add(ai.search({ picked: null, replied: false, winner: null }, 0).kind)
  expect([...picks]).toEqual(['safe'])
})
