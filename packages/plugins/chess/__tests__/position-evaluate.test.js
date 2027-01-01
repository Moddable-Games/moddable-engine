import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { createSimulatorForFamily } from '../../../play/src/simulator-helper.js'

// What the chess plugin adds to the family's count of material on a board the
// count's position tables were not drawn for.
const PLANE = 18 * 18
const land = (r, c) => PLANE + r * 18 + c

function gygaxScore(pieces, seat = 0) {
  const game = createGameForFamily('chess', { variant: 'gygax-four-player', rngSeed: 1 })
  const slice = game.getState().slice
  const sim = createSimulatorForFamily('chess', game.getState(), { variant: 'gygax-four-player' })
  const board = new Array(slice.board.length).fill(null)
  for (const [cell, type, owner] of pieces) board[cell] = { type, owner }
  return sim.evaluatePosition({ ...slice, board }, seat)
}

const kings = [[land(17, 9), 'king', 0], [land(0, 9), 'king', 1], [land(8, 17), 'king', 2], [land(8, 0), 'king', 3]]

describe('pieces the count has no value for', () => {
  test('a Gygax Mage, which rides as a Queen, is worth more than a Warrior, which steps as a Pawn', () => {
    // The count gave both a Pawn's worth.
    const mage = gygaxScore([...kings, [land(12, 9), 'mage', 0]])
    const warrior = gygaxScore([...kings, [land(12, 9), 'warrior', 0]])
    expect(mage - warrior).toBeGreaterThan(500)
  })
})

describe('where pieces stand, on a board without position tables', () => {
  test('a piece nearer a King it plays against scores above the same piece further off', () => {
    const near = gygaxScore([...kings, [land(3, 9), 'oliphant', 0]])
    const far = gygaxScore([...kings, [land(12, 9), 'oliphant', 0]])
    expect(near).toBeGreaterThan(far)
  })

  test('a piece covering its own King scores above the same piece a step away', () => {
    // Above the South King, on the Air level, against one step aside on Land.
    const covering = gygaxScore([...kings, [17 * 18 + 9, 'dragon', 0]])
    const away = gygaxScore([...kings, [16 * 18 + 7, 'dragon', 0]])
    expect(covering).toBeGreaterThan(away)
  })

  test('the 8x8 board keeps the count as it was', () => {
    const game = createGameForFamily('chess', { variant: 'standard', rngSeed: 1 })
    const sim = createSimulatorForFamily('chess', game.getState(), { variant: 'standard' })
    expect(sim.evaluatePosition(game.getState().slice, 0)).toBe(0)
  })
})
