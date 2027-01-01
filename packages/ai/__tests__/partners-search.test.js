/**
 * Partners in a search. Negamax flips a score's sign from one seat to the
 * next, which is right while the sides alternate. In Los Alamos Vierschach
 * they stop alternating once an army is gone: the two partners of the other
 * side move one after the other. The search also gave the seat that was out a
 * turn, found it had no move, and scored the position as a draw, so every line
 * the partners could play read as drawn, and the AI drew 7 games in 10 from
 * that side against random movers.
 */
import { createMinimax } from '../src/minimax.js'
import { createSimulator } from '../src/simulator.js'

// Seats 0 and 1 are partners against seat 2, moving 0, 1, 2. Seat 0 takes a
// point, or sets up a win that only its partner can play.
function setupGame({ out = [] } = {}) {
  const plugin = {
    sliceName: 'toy',
    pureApplyMove: true,
    getLegalMoves: (state, full) => {
      const seat = full.__players.currentIndex
      if (state.won) return []
      if (seat === 0) return [{ kind: 'point' }, { kind: 'setup' }]
      if (seat === 1 && state.ready) return [{ kind: 'win' }, { kind: 'wait' }]
      return [{ kind: 'wait' }]
    },
    applyMove: (move, state) => {
      if (move.kind === 'point') return { ...state, points: state.points + 1 }
      if (move.kind === 'setup') return { ...state, ready: true }
      if (move.kind === 'win') return { ...state, won: true }
      return state
    },
    checkWin: (state) => (state.won ? 1 : null),
    seatOut: (state, seat) => out.includes(seat),
  }
  const evaluate = (state, seat) => (seat === 2 ? -state.points : state.points)
  return createSimulator(plugin, { playerCount: 3, evaluate, teams: [[0, 1], [2]] })
}

test('a win its partner plays next is a win for the seat that set it up', () => {
  const sim = setupGame()
  const ai = createMinimax(sim, { depth: 3, deterministic: true, nodes: 2000, topN: 1, spread: 0 })
  expect(ai.search({ points: 0, ready: false, won: false }, 0).kind).toBe('setup')
})

test('a seat that is out has no turn in the search', () => {
  const sim = setupGame({ out: [1] })
  const state = { points: 0 }
  expect(sim.nextPlayer(0, false, state)).toBe(2)
  expect(sim.previousPlayer(2, state)).toBe(0)
  // Without a state to ask, the order is the declared one.
  expect(sim.nextPlayer(0, false)).toBe(1)
})

test('partners are one side; the same seat is its own', () => {
  const sim = setupGame()
  expect(sim.sameSide(0, 1)).toBe(true)
  expect(sim.sameSide(1, 2)).toBe(false)
  expect(sim.sameSide(2, 2)).toBe(true)
})

// Chaturaji's sweep goes to a seat that "still keep[s] your own King, and
// take[s] the other Kings", its ally's among them. Still played as one side,
// allies left alone on the board never took each other's King, and the game
// ran to its move limit.
test('partners are rivals once every other side is out', () => {
  const sim = setupGame({ out: [2] })
  expect(sim.sameSide(0, 1, { points: 0 })).toBe(false)
  const standing = setupGame()
  expect(standing.sameSide(0, 1, { points: 0 })).toBe(true)
  // Without a state to ask, partners are partners.
  expect(sim.sameSide(0, 1)).toBe(true)
  // Where putting the last of them out won the game for the side (Los Alamos
  // Vierschach), the partners share the win: read as rivals, the search
  // scored its own side's win as a loss and drew every game.
  expect(sim.sameSide(0, 1, { points: 0, won: true })).toBe(true)
})

// A seat the game has handed another's army (Chaturaji's throne, Djambi's
// chief) moves those pieces too. The search was told only whose turn it was,
// saw none of them, and with no army of its own found no move: the AI
// returned nothing and the game could not go on.
test('the search moves an army its seat has been given command of', () => {
  const plugin = {
    sliceName: 'toy',
    pureApplyMove: true,
    getLegalMoves: (state, full) => {
      const seat = full.__players.currentIndex
      const commands = Object.entries(full.__players.controlledBy || {}).filter(([, holder]) => Number(holder) === seat).map(([s]) => Number(s))
      return [seat, ...commands].flatMap(s => state.armies[s].map(piece => ({ piece })))
    },
    applyMove: (move, state) => state,
  }
  const sim = createSimulator(plugin, { playerCount: 3 })
  const state = { armies: { 0: [], 1: ['knight'], 2: ['rook'] } }
  expect(sim.getLegalMoves(state, 0)).toEqual([])
  sim.setPlayers({ controlledBy: { 1: 0 }, eliminated: [1] })
  expect(sim.getLegalMoves(state, 0)).toEqual([{ piece: 'knight' }])
  sim.setPlayers(null)
  expect(sim.getLegalMoves(state, 0)).toEqual([])
})
