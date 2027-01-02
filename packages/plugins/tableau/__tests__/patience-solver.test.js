import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { createAI } from '../../../play/src/sdk.js'

// FreeCell deals every card face up, so the AI can solve a deal whole and
// replay the line. Looking one move ahead it lost every deal: there is rarely
// a card to put home at the start, so every move was a shuffle and the free
// cells filled until the layout jammed (engine#285).
function solves(seed) {
  const game = createGameForFamily('standard-52', { variant: 'freecell', rngSeed: seed })
  const ai = createAI('standard-52', 'freecell', { difficulty: 'easy', definition: game.raw.definition, rngSeed: seed })
  for (let ply = 0; ply < 400; ply++) {
    const state = game.getState()
    if (state.slice.finished !== null) return state.slice.finished === 0
    game.applyMove(ai.pickMove(state.slice, 0, state.players))
  }
  return false
}

test('the AI solves FreeCell deals', () => {
  expect([3, 7, 9].filter(solves)).toEqual([3, 7, 9])
})
