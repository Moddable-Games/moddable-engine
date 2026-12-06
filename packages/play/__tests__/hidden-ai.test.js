// The AI in a game of hidden pieces plays from what its seat can see
// (engine#225). It used to search the master board, so it played as an
// opponent that could see through the fog.
//
// The property: two positions the seat cannot tell apart give the same tries
// in the same order. Only the referee's ruling on each try may differ.
import '../src/bootstrap-plugins.js'
import '../test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../src/play.js'
import { findFamilyPlugin } from '../src/find-plugin.js'
import { createAI } from '../src/sdk.js'

// A search to a fixed node budget, choosing its best move, so two searches of
// the same position agree; the default stops on the clock and picks among its
// top few at random.
function seeded(seed) {
  let s = seed >>> 0
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
}
const aiFor = (family, variant) => createAI(family, variant, {
  difficulty: 'easy', rngSeed: 9,
  searchOpts: { deterministic: true, topN: 1, spread: 0, iterations: 40, maxRolloutDepth: 30, random: seeded(9) },
})

function played(family, variant, plies, seed = 4) {
  const game = createGameForFamily(family, { variant, rngSeed: seed })
  for (let i = 0; i < plies; i++) {
    const moves = game.getLegalMoves()
    if (!moves.length || game.checkWin() !== null) break
    game.applyMove(moves[(i * 13 + 1) % moves.length])
  }
  return game
}

// Another master board the seat to move cannot tell from this one: hidden
// squares changed only where the seat's view stays the same.
function indistinguishable(plugin, slice, seat, place) {
  const seen = JSON.stringify(plugin.projectForSeat(slice, seat))
  const other = { ...slice, board: slice.board.slice() }
  let changed = 0
  for (let pos = 0; pos < other.board.length; pos++) {
    const was = other.board[pos]
    if (was && plugin.projectForSeat(other, seat).board[pos] === was) continue
    other.board[pos] = place(was, pos)
    if (JSON.stringify(plugin.projectForSeat(other, seat)) === seen) changed++
    else other.board[pos] = was
  }
  return { other, changed }
}

const CASES = [
  ['chess', 'kriegspiel', (was, pos) => was ? null : (pos % 5 === 0 ? { type: 'knight', owner: 1 } : null)],
  ['chess', 'dark-chess', (was, pos) => was ? null : (pos % 5 === 0 ? { type: 'rook', owner: 1 } : null)],
  ['chess', 'fog-of-war', (was, pos) => was ? null : (pos % 5 === 0 ? { type: 'bishop', owner: 1 } : null)],
  ['go', 'phantom-go', (was, pos) => was ? null : (pos % 4 === 0 ? 'white' : null)],
]

describe.each(CASES)('%s/%s: the AI plays from its own view', (family, variant, place) => {
  const game = played(family, variant, 10)
  const plugin = findFamilyPlugin(game.raw.registry.getPlugins(), family)
  const seat = game.getState().players.currentIndex
  const slice = game.getState().slice

  it('tries its moves in the same order whatever stands where it cannot see', () => {
    const { other, changed } = indistinguishable(plugin, slice, seat, place)
    expect(changed).toBeGreaterThan(3)
    const here = aiFor(family, variant).triesFor(slice, seat)
    const there = aiFor(family, variant).triesFor(other, seat)
    expect(here.length).toBeGreaterThan(0)
    expect(there).toEqual(here)
  })

  it('plays the first of its tries the referee allows', () => {
    const move = aiFor(family, variant).pickMove(slice, seat)
    const legal = game.getLegalMoves()
    const first = aiFor(family, variant).triesFor(slice, seat).find(tried => plugin.matchMove(tried, legal))
    expect(move).toEqual(plugin.matchMove(first, legal))
  })
})

describe('the chess belief holds only what the seat may know', () => {
  const game = played('chess', 'kriegspiel', 12)
  const plugin = findFamilyPlugin(game.raw.registry.getPlugins(), 'chess')
  const seat = game.getState().players.currentIndex
  const belief = plugin.beliefForSeat(game.getState().slice, seat)

  it('keeps the seat\'s own pieces where they are', () => {
    const truth = game.getState().slice.board
    truth.forEach((cell, pos) => { if (cell && cell.owner === seat) expect(belief.board[pos]).toEqual(cell) })
  })

  it('gives the opponent exactly one King', () => {
    expect(belief.board.filter(c => c && c.owner !== seat && c.type === 'king').length).toBe(1)
  })

  it('still has the opponent\'s King somewhere when the seat stands on its opening square', () => {
    const fresh = createGameForFamily('chess', { variant: 'kriegspiel', rngSeed: 1 })
    const p = findFamilyPlugin(fresh.raw.registry.getPlugins(), 'chess')
    const truth = fresh.getState().slice
    const kingAt = truth.board.findIndex(c => c && c.owner === 1 && c.type === 'king')
    const board = truth.board.slice()
    board[kingAt - 1] = board[kingAt]
    board[kingAt] = { type: 'rook', owner: 0 }
    const b = p.beliefForSeat({ ...truth, board }, 0)
    expect(b.board[kingAt]).toEqual({ type: 'rook', owner: 0 })
    expect(b.board.filter(c => c && c.owner === 1 && c.type === 'king').length).toBe(1)
  })
})
