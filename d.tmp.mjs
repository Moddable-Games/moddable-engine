import './packages/play/src/bootstrap-plugins.js'
import './packages/play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from './packages/play/src/play.js'
import { createAI } from './packages/play/src/sdk.js'
for (const [f, v] of [['chess','kriegspiel'],['chess','dark-chess'],['chess','fog-of-war'],['go','phantom-go']]) {
  const g = createGameForFamily(f, { variant: v, rngSeed: 3 })
  const ais = [createAI(f, v, { difficulty: 'easy', rngSeed: 1 }), createAI(f, v, { difficulty: 'easy', rngSeed: 2 })]
  const t = Date.now(); let plies = 0, res = null
  for (; plies < 120; plies++) {
    res = g.checkWin(); if (res !== null && res !== undefined && res !== 'active') break
    const seat = g.getState().players.currentIndex
    const m = ais[seat].pickMove(g.getState().slice, seat)
    if (!m) { res = 'no move'; break }
    const r = g.applyMove(m); if (r && r.ok === false) { res = 'rejected ' + JSON.stringify(m); break }
  }
  console.log(f, v, 'plies', plies, 'result', JSON.stringify(res), 'ms/ply', ((Date.now() - t) / Math.max(1, plies)).toFixed(0))
}
