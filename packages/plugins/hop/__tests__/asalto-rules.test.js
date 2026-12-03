import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#213. Wikipedia (Asalto): "The rebel player takes the first turn."
// Seat 0 is the officers and seat 1 the soldiers.
const moversOf = (game) => {
  const { slice } = game.getState()
  return new Set(game.getLegalMoves().map(m => slice.board[m.from]?.owner))
}

describe('Asalto: the soldiers move first', () => {
  it.each(['standard', 'royal-garrison'])('%s', (variant) => {
    const game = createGameForFamily('asalto', { variant, rngSeed: 1 })
    expect(game.getState().players.currentIndex).toBe(1)
    expect(moversOf(game)).toEqual(new Set([1]))
  })

  it('and the officers answer', () => {
    const game = createGameForFamily('asalto', { variant: 'standard', rngSeed: 1 })
    game.applyMove(game.getLegalMoves()[0])
    expect(game.getState().players.currentIndex).toBe(0)
    expect(moversOf(game)).toEqual(new Set([0]))
  })
})
