import '../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../play/src/play.js'
import { createAI } from '../../play/src/sdk.js'
import { createSimulatorForFamily } from '../../play/src/simulator-helper.js'
import { createMinimax } from '../index.js'

// engine#267. On a very large board the AI's time went on building move lists
// rather than searching: at easy (400 ms) Taikyoku Shogi's AI could not score
// every move it had even once, and played whichever came fourth in the list.
// The floor is far below what a laptop reaches (depth 2, about 1,400
// positions), so a slow shared runner still clears it.

describe('search on the largest boards (engine#267)', () => {
  test('Taikyoku at easy scores every move and chooses by search', () => {
    const game = createGameForFamily('shogi', { variant: 'taikyoku-shogi', rngSeed: 1 })
    const ai = createAI('shogi', 'taikyoku-shogi', { difficulty: 'easy', rngSeed: 1 })
    for (let ply = 0; ply < 2; ply++) {
      const move = ai.pickMove(game.getState().slice, ply % 2)
      const stats = ai.stats()
      expect(stats.chosenBy).toBe('search')
      expect(stats.depthCompleted).toBeGreaterThanOrEqual(1)
      game.applyMove(move)
    }
  })
})

// In a Taikyoku middlegame, testing every move for leaving the King attacked
// cost 100 ms per move list, and the search asked for a tested list at every
// position it visited: it scored three positions a move, and a full game
// shuffled for 6,000 plies without a capture. Below the root the search now
// takes the moves untested, and only the root's list is tested.
describe('the largest shogi boards search untested moves below the root', () => {
  function testedListsPerSearch(variant) {
    const simulator = createSimulatorForFamily('shogi', null, { variant })
    const plugin = simulator.plugin
    const tested = plugin.getLegalMoves
    let calls = 0
    plugin.getLegalMoves = (...args) => { calls++; return tested.apply(plugin, args) }
    const search = createMinimax(simulator, { difficulty: 'easy', deterministic: true, nodes: 300 })
    const start = createGameForFamily('shogi', { variant, rngSeed: 1 }).getState().slice
    const move = search.search(start, 0)
    const legal = tested.call(plugin, start, { __players: { currentIndex: 0, count: 2 } })
    return { calls, legal: legal.some(m => m.from === move.from && m.to === move.to) }
  }

  test('Taikyoku: tested move lists are asked for at the root only, and the move chosen is legal', () => {
    const { calls, legal } = testedListsPerSearch('taikyoku-shogi')
    expect(legal).toBe(true)
    expect(calls).toBeLessThanOrEqual(2)
  })

  test('standard shogi still tests the moves it searches', () => {
    const { calls, legal } = testedListsPerSearch('standard')
    expect(legal).toBe(true)
    expect(calls).toBeGreaterThan(10)
  })
})

// Where the move is drawn from the best few, only a move that could still be
// drawn needs its true score. Searched wide regardless, Taikyoku's opening
// moves, nearly all level, were each searched in full: depth 2 took about
// 8,000 positions where it takes under 1,000, and on CI's runners easy's
// 400 ms no longer finished depth 1. Counted in positions, not time.
test('a drawn-from search reads Taikyoku\'s opening two plies deep in 2,000 positions', () => {
  const simulator = createSimulatorForFamily('shogi', null, { variant: 'taikyoku-shogi' })
  const start = createGameForFamily('shogi', { variant: 'taikyoku-shogi', rngSeed: 1 }).getState().slice
  let seed = 1
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const search = createMinimax(simulator, { difficulty: 'easy', deterministic: true, nodes: 2000, random })
  search.search(start, 0)
  expect(search.getStats().depthCompleted).toBeGreaterThanOrEqual(2)
})
