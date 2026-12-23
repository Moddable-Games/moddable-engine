import { orientSpec } from '../index.js'
import { createChessPlugin } from '../../plugins/chess/index.js'
import { createGameFromDefinition } from '../../game/index.js'
import { createGridTopology } from '../../topologies/grid/index.js'

// One helper turns a directional piece to face the way its seat advances. The
// chess, xiangqi and shogi plugins each had their own, and none covered a seat
// advancing sideways AND a spec with positional cases and a level component,
// which a four-player Gygax Chess needs (engine#181).

// A turn writes -0 where a component was 0. It moves the same; JSON reads it as 0.
const plain = (value) => JSON.parse(JSON.stringify(value))

const UP = [-1, 0]
const DOWN = [1, 0]
const EAST = [0, 1]
const WEST = [0, -1]

describe('orientSpec', () => {
  const forward = { type: 'leaper', offsets: [[-1, 0], [-1, 1]] }

  test('the first seat, advancing up the board, reads the spec as written', () => {
    expect(orientSpec(forward, UP)).toBe(forward)
  })

  test('the seat opposite: rotate turns the piece round, reflect mirrors it', () => {
    // Forward-right becomes back-left when turned, back-right when mirrored.
    expect(plain(orientSpec(forward, DOWN, 'rotate').offsets)).toEqual([[1, 0], [1, -1]])
    expect(plain(orientSpec(forward, DOWN, 'reflect').offsets)).toEqual([[1, 0], [1, 1]])
  })

  test('a seat on a side is a quarter turn, whichever way the board is read', () => {
    // Forward for a seat advancing east is +1 column; its right is +1 row.
    for (const mode of ['rotate', 'reflect']) {
      expect(plain(orientSpec(forward, EAST, mode).offsets)).toEqual([[0, 1], [1, 1]])
      expect(plain(orientSpec(forward, WEST, mode).offsets)).toEqual([[0, -1], [-1, -1]])
    }
  })

  test('a level step is up or down for every seat', () => {
    const dive = { type: 'leaper', offsets: [[-1, 0, 1], [0, 0, -1]] }
    expect(plain(orientSpec(dive, DOWN, 'reflect').offsets)).toEqual([[1, 0, 1], [0, 0, -1]])
    expect(plain(orientSpec(dive, EAST).offsets)).toEqual([[0, 1, 1], [0, 0, -1]])
  })

  test('every place a spec holds movement is turned', () => {
    const spec = {
      type: 'positional',
      cases: [
        { in: 'air', move: { divergent: { move: { type: 'leaper', offsets: [[-1, -1]] }, capture: { type: 'leaper', offsets: [[-1, 0]] } } } },
        { move: { type: 'compose', parts: [{ type: 'rider', dirs: [[-1, 0]] }, { type: 'leaper', offsets: [[0, 1]] }] } },
      ],
      firstMove: { type: 'leaper', offsets: [[-2, 0]] },
    }
    const east = orientSpec(spec, EAST)
    expect(east.cases[0].in).toBe('air')
    expect(plain(east.cases[0].move.divergent.move.offsets)).toEqual([[-1, 1]])
    expect(plain(east.cases[0].move.divergent.capture.offsets)).toEqual([[0, 1]])
    expect(plain(east.cases[1].move.parts[0].dirs)).toEqual([[0, 1]])
    expect(plain(east.cases[1].move.parts[1].offsets)).toEqual([[1, 0]])
    expect(plain(east.firstMove.offsets)).toEqual([[0, 2]])
  })

  test('a list of legs is turned leg by leg, and a named direction set is left alone', () => {
    expect(plain(orientSpec([forward, { type: 'rider', dirs: 'orthogonal' }], DOWN))).toEqual([
      { type: 'leaper', offsets: [[1, 0], [1, -1]] },
      { type: 'rider', dirs: 'orthogonal' },
    ])
  })

  test('an axial hex vector takes the half turn', () => {
    expect(plain(orientSpec({ type: 'leaper', offsets: [{ q: 0, r: -1 }] }, DOWN).offsets)).toEqual([{ q: 0, r: 1 }])
  })

  test('the spec given is never changed', () => {
    const before = JSON.stringify(forward)
    orientSpec(forward, EAST)
    expect(JSON.stringify(forward)).toBe(before)
  })
})

// The chess plugin used to turn a directional piece for seat 1 only, by
// mirroring its rows. Right for two players facing each other; for four seats
// it sent seat 1's pieces down the board instead of across it, and seats 2 and
// 3 moved theirs up as if they were seat 0.
describe('chess: each of four seats moves a directional piece its own way', () => {
  // A 7x7 board, a scout in the middle of each seat's edge, facing inward.
  // Seats in turn order: south (up), west (east), north (down), east (west).
  const ADVANCE = { 0: UP, 1: EAST, 2: DOWN, 3: WEST }
  const START = { 0: [5, 3], 1: [3, 1], 2: [1, 3], 3: [3, 5] }
  // Each seat's right hand. Chess mirrors the seat opposite rather than
  // turning it, so north's right is the same file direction as south's.
  const RIGHT = { 0: [0, 1], 1: [1, 0], 2: [0, 1], 3: [-1, 0] }

  function game() {
    return createGameFromDefinition(
      {
        topology: { type: 'grid', rows: 7, cols: 7 },
        players: { names: ['south', 'west', 'north', 'east'], count: 4 },
        plugins: { chess: {} },
      },
      {
        topologies: { grid: (config) => createGridTopology(config) },
        pluginFactories: {
          chess: (cfg, ctx) => createChessPlugin({
            ...cfg,
            rows: 7,
            cols: 7,
            playerCount: 4,
            advancement: ADVANCE,
            noCheck: true,
            castling: false,
            enPassant: false,
            vocabulary: {
              scout: { symbols: { 0: 'sS', 1: 'wS', 2: 'nS', 3: 'eS' } },
              king: { symbols: { 0: 'sK', 1: 'wK', 2: 'nK', 3: 'eK' } },
            },
            // Each King sits in a corner of its own, out of every scout's way.
            setup: 'wK,5,nK/3,nS,3/7/1,wS,3,eS,1/7/3,sS,3/sK,5,eK',
            pieces: {
              // One step forward, or one diagonally forward-right.
              scout: { directional: true, type: 'leaper', offsets: [[-1, 0], [-1, 1]] },
            },
          }, ctx),
        },
      }
    )
  }

  test('forward and forward-right are each seat\'s own', () => {
    const g = game()
    const at = ([r, c]) => r * 7 + c
    for (const seat of [0, 1, 2, 3]) {
      const from = at(START[seat])
      const targets = g.getLegalMoves().filter(m => m.from === from).map(m => m.to).sort((a, b) => a - b)
      const [ar, ac] = ADVANCE[seat]
      const [rr, rc] = RIGHT[seat]
      const [r, c] = START[seat]
      const want = [at([r + ar, c + ac]), at([r + ar + rr, c + ac + rc])].sort((a, b) => a - b)
      expect({ seat, targets }).toEqual({ seat, targets: want })
      const forwardMove = g.getLegalMoves().find(m => m.from === from && m.to === at([r + ar, c + ac]))
      expect(g.execute(forwardMove).ok).toBe(true)
    }
  })
})
