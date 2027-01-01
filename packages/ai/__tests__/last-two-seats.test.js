import '../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../play/src/play.js'
import { createSimulatorForFamily } from '../../play/src/simulator-helper.js'

// Once two seats are left standing at a table of more than two, the game is a
// game of two, and a seat left with nothing but its King can only be mated.
// The search herds a bare King there as it does between two players: squares
// the bare King can still move to count against the seat hunting it. Without
// it, four AIs at Gygax Chess for Four took three of the last army's pieces
// and then shuffled until the game was drawn.
describe('the last two seats of a table of four', () => {
  const PLANE = 18 * 18
  const land = (r, c) => PLANE + r * 18 + c

  function scoreWithOliphantAt(cell) {
    const game = createGameForFamily('chess', { variant: 'gygax-four-player', rngSeed: 1 })
    const slice = game.getState().slice
    const sim = createSimulatorForFamily('chess', game.getState(), { variant: 'gygax-four-player' })
    const board = new Array(slice.board.length).fill(null)
    board[land(17, 9)] = { type: 'king', owner: 0 }
    board[land(8, 8)] = { type: 'king', owner: 2 }
    board[cell] = { type: 'oliphant', owner: 0 }
    return sim.evaluatePosition({ ...slice, board }, 0)
  }

  test('a stalemate the last move caused is a draw to the search, not a seat that passes', () => {
    // A seat far ahead took its rival's last piece but the King, left the King
    // no move, and drew a game it had won.
    const game = createGameForFamily('chess', { variant: 'gygax-four-player', rngSeed: 1 })
    const sim = createSimulatorForFamily('chess', game.getState(), { variant: 'gygax-four-player' })
    const slice = game.getState().slice
    expect(sim.outcomeAfter({ ...slice, _stalemate: null }, 2)).toBe(null)
    expect(sim.outcomeAfter({ ...slice, _stalemate: 0 }, 2)).toBe('draw')
  })

  test('an Oliphant cutting off the bare King scores above one the same distance away that does not', () => {
    // Both six steps from the bare King: one holds the row beside it, the
    // other a row it cannot reach in one move.
    expect(scoreWithOliphantAt(land(7, 3))).toBeGreaterThan(scoreWithOliphantAt(land(10, 4)))
  })
})
