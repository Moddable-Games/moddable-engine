import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#213: the komi each variant's prose states is the komi it plays.
// 13x13 said "Komi: 5.5 points for White" and played 6.5.
describe('komi as each Go variant states it', () => {
  it.each([
    ['9x9', 5.5],
    ['13x13', 5.5],
    ['standard', 6.5],
  ])('%s', (variant, komi) => {
    expect(createGameForFamily('go', { variant, rngSeed: 1 }).getState().slice.komi).toBe(komi)
  })
})
