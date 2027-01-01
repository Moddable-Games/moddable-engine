/**
 * A game of more than two seats, every seat for itself (engine#266). The
 * search had flipped the score's sign every ply, as if two were playing: a
 * position was scored from whichever seat was next, negated, and a seat two
 * turns away counted as an ally.
 */
import '../../play/test-helpers/setup-rules-reader.js'
import { createMinimax } from '../src/minimax.js'
import { createSimulator } from '../src/simulator.js'
import { createSimulatorForFamily } from '../../play/src/simulator-helper.js'
import { createGameForFamily } from '../../play/src/play.js'
import { createAI } from '../../play/src/sdk.js'

// Three seats, each with a stock of points. Seat 0's moves take points from
// another seat: `take` says from whom and how many. Every seat is worth its
// own points less everyone else's.
function toyGame(moves) {
  const plugin = {
    sliceName: 'toy',
    pureApplyMove: true,
    getLegalMoves: () => moves,
    applyMove: (move, state) => {
      const points = state.points.slice()
      points[move.from] -= move.take
      return { points }
    },
    checkWin: () => null,
  }
  const evaluate = (state, seat) => state.points.reduce((sum, p, s) => sum + (s === seat ? p : -p), 0)
  return createSimulator(plugin, { playerCount: 3, evaluate })
}

describe('searching a game of more than two seats (engine#266)', () => {
  test('a rival is a rival whichever seat it is: the larger prize is taken', () => {
    // 3 from seat 2 or 2 from seat 1. Scored from seat 1's side and negated,
    // taking from seat 2 looked like a loss.
    const sim = toyGame([{ from: 2, to: 2, take: 3 }, { from: 1, to: 1, take: 2 }])
    const ai = createMinimax(sim, { depth: 1, deterministic: true, nodes: 1000, topN: 1, spread: 0 })
    const move = ai.search({ points: [10, 10, 10] }, 0)
    expect(move.from).toBe(2)
  })

  test('the next seat is the one the game declares, not the next seat number', () => {
    const sim = createSimulatorForFamily('chess', null, { variant: 'gygax-four-player' })
    // South, West, North, East: seats 0, 3, 1, 2.
    expect([0, 3, 1, 2].map(seat => sim.nextPlayer(seat, false))).toEqual([3, 1, 2, 0])
    expect(sim.previousPlayer(0)).toBe(2)
  })

  test('a seat knocked out is the end of the game only for that seat', () => {
    const plugin = { sliceName: 'toy', checkWin: () => ({ eliminate: 2 }) }
    const sim = createSimulator(plugin, { playerCount: 4 })
    expect(sim.outcomeAfter({}, 0)).toEqual({ eliminate: 2 })
    const named = createSimulator({ sliceName: 'toy', checkWin: () => 'scarlet' }, { playerCount: 4, playerNames: ['gold', 'scarlet', 'white', 'black'] })
    expect(named.outcomeAfter({}, 0)).toBe(1)
  })

  test('a move that lets the seat two turns on knock the searcher out is not played (engine#272)', () => {
    // Seat 0 may grab 5 points, which leaves it open, or wait. Seat 1 can only
    // pass. Seat 2, two turns on, knocks out an open seat 0. A search one ply
    // deep sees only the grab's 5 points.
    const plugin = {
      sliceName: 'toy',
      pureApplyMove: true,
      getLegalMoves: (state, full) => {
        const seat = full.__players.currentIndex
        if (seat === 0) return [{ kind: 'grab' }, { kind: 'wait' }]
        if (seat === 2 && state.open) return [{ kind: 'knock' }, { kind: 'pass' }]
        return [{ kind: 'pass' }]
      },
      applyMove: (move, state) => {
        if (move.kind === 'grab') return { ...state, points: state.points + 5, open: true }
        if (move.kind === 'knock') return { ...state, out: true }
        return state
      },
      checkWin: (state) => (state.out ? { eliminate: 0 } : null),
    }
    const evaluate = (state, seat) => (seat === 0 ? state.points : -state.points)
    const sim = createSimulator(plugin, { playerCount: 3, evaluate })
    const ai = createMinimax(sim, { depth: 1, deterministic: true, nodes: 1000, topN: 1, spread: 0 })
    expect(ai.search({ points: 0, open: false, out: false }, 0).kind).toBe('wait')
  })

  test('a threat already on the board is met, however many better-scoring moves ignore it', () => {
    // Seat 2 will knock out seat 0 unless seat 0 defends. Six grabs score
    // above the defence and none of them defends.
    const grabs = [1, 2, 3, 4, 5, 6].map(points => ({ kind: 'grab', points }))
    const plugin = {
      sliceName: 'toy',
      pureApplyMove: true,
      getLegalMoves: (state, full) => {
        const seat = full.__players.currentIndex
        if (seat === 0) return [...grabs, { kind: 'defend' }]
        if (seat === 2 && !state.defended) return [{ kind: 'knock' }, { kind: 'pass' }]
        return [{ kind: 'pass' }]
      },
      applyMove: (move, state) => {
        if (move.kind === 'grab') return { ...state, points: state.points + move.points }
        if (move.kind === 'defend') return { ...state, defended: true }
        if (move.kind === 'knock') return { ...state, out: true }
        return state
      },
      checkWin: (state) => (state.out ? { eliminate: 0 } : null),
    }
    const evaluate = (state, seat) => (seat === 0 ? state.points : -state.points)
    const sim = createSimulator(plugin, { playerCount: 3, evaluate })
    const ai = createMinimax(sim, { depth: 1, deterministic: true, nodes: 1000, topN: 1, spread: 0 })
    expect(ai.search({ points: 0, defended: false, out: false }, 0).kind).toBe('defend')
  })

  describe('a drawn end is worth a level game, not the position it ends in', () => {
    // Seat 0 may stall, which ends the game drawn, or play on, which changes
    // nothing. Each seat is worth its own points less everyone else's.
    function drawGame(points) {
      const plugin = {
        sliceName: 'toy',
        pureApplyMove: true,
        getLegalMoves: (state, full) => (full.__players.currentIndex === 0 ? [{ kind: 'stall' }, { kind: 'play' }] : [{ kind: 'pass' }]),
        applyMove: (move, state) => (move.kind === 'stall' ? { ...state, drawn: true } : state),
        checkWin: (state) => (state.drawn ? 'draw' : null),
      }
      const evaluate = (state, seat) => state.points.reduce((sum, p, s) => sum + (s === seat ? p : -p), 0)
      const sim = createSimulator(plugin, { playerCount: 3, evaluate })
      const ai = createMinimax(sim, { depth: 1, deterministic: true, nodes: 1000, topN: 1, spread: 0 })
      return ai.search({ points, drawn: false }, 0).kind
    }
    test('a seat ahead of the field plays on', () => {
      expect(drawGame([30, 5, 5])).toBe('play')
    })
    test('a seat behind the field takes the draw', () => {
      expect(drawGame([2, 10, 10])).toBe('stall')
    })
  })

  test("Gygax Chess for Four: no first move of a seat's Dragon, which lets the seat three turns on mate it", () => {
    const game = createGameForFamily('chess', { variant: 'gygax-four-player', rngSeed: 1 })
    const slice = game.getState().slice
    const ai = createAI('chess', 'gygax-four-player', { difficulty: 'easy', rngSeed: 1, searchOpts: { deterministic: true, nodes: 300 } })
    const move = ai.pickMove(slice, 0)
    expect(slice.board[move.from].type).not.toBe('dragon')
  })

  test('Gygax Chess for Four is searched seat against the rest and plays a legal move', () => {
    const game = createGameForFamily('chess', { variant: 'gygax-four-player', rngSeed: 1 })
    // On a small node budget, not the clock: a slow CI runner timed out of
    // the first iteration and fell back on an unscored move.
    const ai = createAI('chess', 'gygax-four-player', { difficulty: 'easy', rngSeed: 1, searchOpts: { deterministic: true, nodes: 300 } })
    const move = ai.pickMove(game.getState().slice, 0)
    const legal = game.getLegalMoves()
    expect(legal.some(m => m.from === move.from && m.to === move.to)).toBe(true)
    expect(['search', 'partial']).toContain(ai.stats().chosenBy)
  })
})
