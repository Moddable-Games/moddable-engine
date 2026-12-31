import { createMinimax } from '../src/minimax.js'

// A move that leaves the same seat to move - Monster Chess's second move, a
// chain of draughts captures, a mill's removal, Kalah's extra sow - is still
// that seat's. The search negated it as if the other side were moving, and
// played the rest of its own turn for the opponent: Monster Chess's White,
// moving twice, lost its army to a random mover.
//
// A toy game: a turn opens with 'pair' (move again) or 'single' (worth 10,
// turn over). After 'pair' the seat chooses 'gain' (worth 100) or 'loss'
// (worth -100). The right opening is 'pair', then 'gain'.
function pairGame() {
  return {
    playerCount: 2,
    hasMakeUnmake: false,
    getLegalMoves: (state) => (state.pending
      ? [{ from: 'gain', to: 'gain' }, { from: 'loss', to: 'loss' }]
      : [{ from: 'single', to: 'single' }, { from: 'pair', to: 'pair' }]),
    applyMove(state, move, player) {
      const totals = state.totals.slice()
      if (move.from === 'pair') return { state: { totals, pending: true }, continueTurn: true }
      totals[player] += move.from === 'single' ? 10 : move.from === 'gain' ? 100 : -100
      return { state: { totals, pending: false }, continueTurn: false }
    },
    nextPlayer: (player, continueTurn) => (continueTurn ? player : 1 - player),
    evaluatePosition: (state, player) => state.totals[player] - state.totals[1 - player],
    positionKey: (state, player) => `${state.totals.join(',')}:${state.pending}:${player}`,
  }
}

describe('a turn of more than one move is searched as one seat\'s', () => {
  test('the seat opens with the move that lets it gain on its second', () => {
    const ai = createMinimax(pairGame(), { depth: 2, deterministic: true, nodes: 100000, topN: 1, spread: 0 })
    expect(ai.search({ totals: [0, 0], pending: false }, 0).from).toBe('pair')
  })

  test('and then plays the gain, not the loss', () => {
    const ai = createMinimax(pairGame(), { depth: 2, deterministic: true, nodes: 100000, topN: 1, spread: 0 })
    expect(ai.search({ totals: [0, 0], pending: true }, 0).from).toBe('gain')
  })
})
