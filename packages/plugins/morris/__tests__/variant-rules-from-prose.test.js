import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#213: what each morris variant says about a side down to three men.
function movesForThreeMen(variant) {
  const game = createGameForFamily('morris', { variant, rngSeed: 1 })
  const s = game.getState().slice
  const nodes = s._nodes
  const board = Object.fromEntries(nodes.map(n => [n, null]))
  // White: three men, not in a line. Black: four.
  for (const i of [0, 2, 5]) board[nodes[i]] = 0
  for (const i of [9, 11, 13, 14]) board[nodes[i]] = 1
  game.loadState({ slice: { ...s, board, placed: [99, 99], removed: [0, 0] }, players: { currentIndex: 0 } })
  // A move that forms a mill is listed once per man it may remove.
  const steps = new Set(game.getLegalMoves().filter(m => m.action === 'move').map(m => `${m.from}>${m.to}`))
  return { moves: [...steps], empty: nodes.filter(n => board[n] === null).length }
}

describe('three men left', () => {
  it('six men\'s morris: "Flying is not permitted"', () => {
    const { moves, empty } = movesForThreeMen('six-mens-morris')
    expect(moves.length).toBeGreaterThan(0)
    expect(moves.length).toBeLessThan(3 * empty)
  })

  it('nine men\'s morris: a side down to three flies', () => {
    const { moves, empty } = movesForThreeMen('nine-mens-morris')
    expect(moves.length).toBe(3 * empty)
  })
})
