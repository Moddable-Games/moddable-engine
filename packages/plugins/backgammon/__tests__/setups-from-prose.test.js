import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#213: starting positions as the sources give them, in each player's
// own numbering (24 = the farthest point from home).
function ownPoints(variant, owner) {
  const board = createGameForFamily('backgammon', { variant, rngSeed: 1 }).getState().slice.board
  const out = {}
  for (const [key, p] of Object.entries(board)) {
    if (!p || p.owner !== owner || !key.startsWith('point-')) continue
    const n = Number(key.slice(6))
    out[owner === 0 ? 25 - n : n] = p.count
  }
  return out
}

describe('starting positions', () => {
  // bkgm.com/variants/Nackgammon.html: "two checkers on the opponent's
  // one-point, two on the opponent's two-point, four on the opponent's twelve
  // point, three on the eight-point, and four on the six point."
  it.each([0, 1])('nackgammon, player %i', (owner) => {
    expect(ownPoints('nackgammon', owner)).toEqual({ 24: 2, 23: 2, 13: 4, 8: 3, 6: 4 })
  })

  it.each([0, 1])('standard, player %i', (owner) => {
    expect(ownPoints('standard', owner)).toEqual({ 24: 2, 13: 5, 8: 3, 6: 5 })
  })
})
