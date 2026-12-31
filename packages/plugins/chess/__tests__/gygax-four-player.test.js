import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#181. Gygax Chess for four: three stacked 18×18 levels, each a cross
// (a 3×3 block missing from every corner), four armies of 42 laid out on their
// own arms, every seat for itself. Cells are level * 324 + row * 18 + column,
// row 0 at the top (North's edge).

const N = 18
const PLANE = N * N
const at = (level, row, col) => level * PLANE + row * N + col
const AIR = 0, LAND = 1, BELOW = 2
const SEATS = ['gold', 'scarlet', 'white', 'black']
const ADVANCE = [[-1, 0], [1, 0], [0, -1], [0, 1]]
const isVoid = (row, col) => (row < 3 || row >= N - 3) && (col < 3 || col >= N - 3)

describe('Gygax Chess for Four', () => {
  let game
  beforeEach(() => { game = createGameForFamily('chess', { variant: 'gygax-four-player', rngSeed: 1 }) })
  const board = () => game.getState().slice.board
  const seatToMove = (seat, cells = board()) => {
    const state = game.getState()
    game.loadState({ slice: { ...state.slice, board: cells }, players: { currentIndex: seat } })
  }
  const quietTargets = (from) => game.getLegalMoves().filter(m => m.from === from && !m.capture).map(m => m.to).sort((a, b) => a - b)

  test('opens with four armies of 42, laid out as in Gygax Chess: 9 on Air, 24 on Land, 9 below', () => {
    const cells = board()
    for (let seat = 0; seat < 4; seat++) {
      const own = level => cells.slice(level * PLANE, (level + 1) * PLANE).filter(p => p && p.owner === seat).length
      expect([own(AIR), own(LAND), own(BELOW)]).toEqual([9, 24, 9])
    }
    // Each King across the board from another: South and North on file j,
    // East and West on row 8.
    const kings = cells.flatMap((p, i) => p && p.type === 'king' ? [[p.owner, i]] : []).sort()
    expect(kings).toEqual([[0, at(LAND, 17, 9)], [1, at(LAND, 0, 9)], [2, at(LAND, 8, 17)], [3, at(LAND, 8, 0)]])
  })

  test('plays clockwise: South, West, North, East', () => {
    const order = []
    for (let i = 0; i < 5; i++) {
      order.push(game.raw.currentPlayer())
      game.applyMove(game.getLegalMoves()[0])
    }
    expect(order).toEqual(['gold', 'black', 'scarlet', 'white', 'gold'])
  })

  // The Warrior steps forward and the Sylph diagonally forward, each away
  // from its own edge.
  test.each([0, 1, 2, 3])('%s: directional pieces advance away from their own edge', seat => {
    seatToMove(seat)
    const [dr, dc] = ADVANCE[seat]
    const warrior = { 0: [16, 8], 1: [1, 8], 2: [9, 16], 3: [9, 1] }[seat]
    expect(quietTargets(at(LAND, ...warrior))).toEqual([at(LAND, warrior[0] + dr, warrior[1] + dc)])
    const sylph = { 0: [16, 7], 1: [1, 7], 2: [10, 16], 3: [10, 1] }[seat]
    const sides = dr === 0 ? [[-1, dc], [1, dc]] : [[dr, -1], [dr, 1]]
    const expected = sides.map(([r, c]) => at(AIR, sylph[0] + r, sylph[1] + c)).sort((a, b) => a - b)
    expect(quietTargets(at(AIR, ...sylph))).toEqual(expected)
  })

  test('no move reaches the corners, on any level', () => {
    let seed = 3
    for (let ply = 0; ply < 30; ply++) {
      const legal = game.getLegalMoves()
      for (const m of legal) expect(isVoid(((m.to % PLANE) / N) | 0, m.to % N)).toBe(false)
      seed = (seed * 48271) % 2147483647
      game.applyMove(legal[seed % legal.length])
    }
  })

  test("an East Warrior promotes to a Hero on the West edge", () => {
    const cells = new Array(3 * PLANE).fill(null)
    for (const [seat, row, col] of [[0, 17, 9], [1, 0, 9], [2, 8, 17], [3, 14, 0]]) cells[at(LAND, row, col)] = { type: 'king', owner: seat }
    cells[at(LAND, 5, 1)] = { type: 'warrior', owner: 2 }
    seatToMove(2, cells)
    const step = game.getLegalMoves().filter(m => m.from === at(LAND, 5, 1))
    expect(step.map(m => m.to)).toEqual([at(LAND, 5, 0)])
    game.applyMove(step[0])
    expect(board()[at(LAND, 5, 0)]).toEqual(expect.objectContaining({ type: 'hero', owner: 2 }))
  })

  // North's King in its corner at d18, its cells above and below held by its
  // own Sylph and Dwarf. One Mage covers file e; South's other Mage drives up
  // file d for mate. West moves, then North's turn comes with no move.
  test('a checkmated army leaves the board and play goes on', () => {
    const cells = new Array(3 * PLANE).fill(null)
    cells[at(LAND, 0, 3)] = { type: 'king', owner: 1 }
    cells[at(AIR, 0, 3)] = { type: 'sylph', owner: 1 }
    cells[at(BELOW, 0, 3)] = { type: 'dwarf', owner: 1 }
    cells[at(LAND, 17, 9)] = { type: 'king', owner: 0 }
    cells[at(LAND, 6, 4)] = { type: 'mage', owner: 0 }
    cells[at(LAND, 5, 6)] = { type: 'mage', owner: 0 }
    cells[at(LAND, 9, 17)] = { type: 'king', owner: 2 }
    cells[at(LAND, 12, 0)] = { type: 'king', owner: 3 }
    seatToMove(0, cells)
    game.applyMove(game.getLegalMoves().find(m => m.from === at(LAND, 5, 6) && m.to === at(LAND, 5, 3)))
    expect(game.raw.currentPlayer()).toBe('black')
    game.applyMove(game.getLegalMoves()[0])
    expect(board().some(p => p && p.owner === 1)).toBe(false)
    expect(game.raw.currentPlayer()).toBe('white')
    expect(game.getLegalMoves().length).toBeGreaterThan(0)
  })

  test('the two-player game is unchanged', () => {
    const two = createGameForFamily('chess', { variant: 'gygax', rngSeed: 1 })
    expect(two.getState().slice.board.length).toBe(3 * 96)
    expect(two.raw.definition.players.names).toEqual(['gold', 'scarlet'])
  })
})
