import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// A seat whose army has left the board is out: the game passes over it, and
// the search asks the plugin so that it does too.
const pluginOf = (game) => game.raw.registry.getPlugins().find(p => p.sliceName === 'chess')

test('a four-player army gone from the board is out; a seat with pieces is not', () => {
  const game = createGameForFamily('chess', { variant: 'los-alamos-vierschach', rngSeed: 1 })
  const slice = game.getState().slice
  const board = Array.isArray(slice.board)
    ? slice.board.map(p => (p && p.owner === 3 ? null : p))
    : Object.fromEntries(Object.entries(slice.board).map(([k, p]) => [k, p && p.owner === 3 ? null : p]))
  const plugin = pluginOf(game)
  expect(plugin.seatOut({ ...slice, board }, 3)).toBe(true)
  expect(plugin.seatOut({ ...slice, board }, 0)).toBe(false)
})

test('in a game of two, no seat is ever out by this test', () => {
  const game = createGameForFamily('chess', { variant: 'standard', rngSeed: 1 })
  const slice = game.getState().slice
  const empty = Array.isArray(slice.board) ? slice.board.map(() => null) : {}
  expect(pluginOf(game).seatOut({ ...slice, board: empty }, 1)).toBe(false)
})
