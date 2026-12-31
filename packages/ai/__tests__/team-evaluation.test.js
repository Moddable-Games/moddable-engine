import { createSimulator } from '../src/simulator.js'
import { createMinimax } from '../src/minimax.js'

// engine#271. The family evaluators score a seat as "mine less everyone
// else's", so in a game of partners a seat's score rose when its partner lost
// a piece. Scored by team, own team less the others, it does not.
//
// A toy game of four seats, partners opposite: [[0, 2], [1, 3]]. The state is
// each seat's material; the evaluator is the families' shape.
const mineLessOthers = (state, seat) =>
  state.material.reduce((score, value, q) => score + (q === seat ? value : -value), 0)

function toyPlugin(moves) {
  return {
    sliceName: 'toy',
    getLegalMoves: () => moves,
    applyMove(move, state) {
      const material = state.material.slice()
      for (const [seat, change] of move.changes) material[seat] += change
      return { ...state, material }
    },
    checkWin: () => null,
  }
}

describe('a game of partners is scored by team (engine#271)', () => {
  const teams = [[0, 2], [1, 3]]

  test("a partner losing material lowers the seat's score", () => {
    const sim = createSimulator(toyPlugin([]), { playerCount: 4, evaluate: mineLessOthers, teams })
    const before = { material: [10, 10, 10, 10] }
    const partnerLost = { material: [10, 10, 1, 10] }
    expect(sim.evaluatePosition(partnerLost, 0)).toBeLessThan(sim.evaluatePosition(before, 0))
  })

  test("the search does not let an opponent promote", () => {
    // 'allow' lets seat 3, an opponent, make a Queen; 'stop' prevents it.
    // Scored seat against the rest and negated from the next seat's side,
    // the search valued every piece on the board, the opponent's new Queen
    // included, and let it happen.
    const moves = [
      { from: 'allow', to: 'allow', changes: [[3, 9]] },
      { from: 'stop', to: 'stop', changes: [] },
    ]
    const sim = createSimulator(toyPlugin(moves), { playerCount: 4, evaluate: mineLessOthers, teams })
    const ai = createMinimax(sim, { depth: 1, deterministic: true, nodes: 1000, topN: 1, spread: 0 })
    expect(ai.search({ material: [10, 10, 10, 10] }, 0).from).toBe('stop')
  })

  test("a game without teams keeps the seat's own score", () => {
    const sim = createSimulator(toyPlugin([]), { playerCount: 4, evaluate: mineLessOthers })
    expect(sim.evaluatePosition({ material: [10, 10, 1, 10] }, 0)).toBe(mineLessOthers({ material: [10, 10, 1, 10] }, 0))
  })
})
