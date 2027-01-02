import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { createSimulatorForFamily } from '../../../play/src/simulator-helper.js'
import { createMinimax } from '../../../ai/src/minimax.js'

// Tenjiku's Fire Demon burns every enemy beside the square it stops on, an
// empty square included. The search's quiescence reads only captures, and
// it judged a capture by the square moved to: a demon stepping beside three
// pieces took nothing by that reading, and the AI walked into it. Its own
// `isCapture` counts the burn (and a capture on the square an area move steps
// through).

const N = 16
const at = (r, c) => r * N + c
const piece = (type, owner) => ({ type, owner })

function tenjiku(cells) {
  const simulator = createSimulatorForFamily('shogi', null, { variant: 'tenjiku-shogi' })
  const start = createGameForFamily('shogi', { variant: 'tenjiku-shogi', rngSeed: 1 }).getState().slice
  const board = new Array(start.board.length).fill(null)
  for (const [i, p] of Object.entries(cells)) board[i] = p
  return { simulator, slice: { ...start, board, hands: [[], []] } }
}

// Kings off the demon's diagonals, so no move is barred by check.
const kings = { [at(0, 1)]: piece('king', 0), [at(15, 0)]: piece('king', 1) }

test('a demon stopping beside an enemy on an empty square captures', () => {
  const { simulator, slice } = tenjiku({ ...kings, [at(12, 12)]: piece('fire_demon', 1), [at(8, 8)]: piece('rook', 0) })
  const capture = simulator.plugin.isCapture
  expect(capture({ from: at(12, 12), to: at(9, 9) }, slice.board)).toBe(true)
  expect(capture({ from: at(12, 12), to: at(11, 13) }, slice.board)).toBe(false)
  expect(capture({ from: at(8, 8), to: at(8, 4) }, slice.board)).toBe(false)
})

test('the AI does not leave its Rook where a demon\'s step would burn it', () => {
  // The Rook may take a Pawn on (8, 10), where the demon's step to (9, 9)
  // burns it; staying on (8, 8) is burned from the same square.
  const { simulator, slice } = tenjiku({
    ...kings,
    [at(8, 8)]: piece('rook', 0),
    [at(8, 10)]: piece('pawn', 1),
    [at(12, 12)]: piece('fire_demon', 1),
  })
  const search = createMinimax(simulator, { depth: 1, deterministic: true, nodes: 200000, topN: 1, spread: 0 })
  const move = search.search(slice, 0)
  const { state: after } = simulator.applyMove(simulator.cloneState ? simulator.cloneState(slice) : slice, move, 0)
  const rookSurvives = (s) => s.board.some(p => p && p.type === 'rook' && p.owner === 0)
  for (const reply of simulator.getLegalMoves(after, 1)) {
    const { state } = simulator.applyMove(simulator.cloneState ? simulator.cloneState(after) : after, reply, 1)
    expect(rookSurvives(state)).toBe(true)
  }
})
