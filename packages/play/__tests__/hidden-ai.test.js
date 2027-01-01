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

// A try the referee can allow only as a capture costs nothing when refused,
// so the AI makes it first. Ranked by its belief, which rarely puts a piece
// on the square, a Pawn's capture of an unseen piece came last, and
// Kriegspiel's AI drew 25 games in 30 against a random mover (engine#279).
describe('tries that can only capture go first', () => {
  it("a Kriegspiel Pawn's capture onto an unseen square is tried before any quiet move", () => {
    const game = createGameForFamily('chess', { variant: 'kriegspiel', rngSeed: 3 })
    const sq = (name) => (8 - Number(name[1])) * 8 + (name.charCodeAt(0) - 97)
    // 1. e4 Nf6 2. Nc3 Nd5: the Black Knight stands on d5, where White's
    // belief (the opening army on its opening squares) has nothing.
    for (const [from, to] of [['e2', 'e4'], ['g8', 'f6'], ['b1', 'c3'], ['f6', 'd5']]) {
      const move = game.getLegalMoves().find(m => m.from === sq(from) && m.to === sq(to))
      game.applyMove(move)
    }
    const slice = game.getState().slice
    const ai = aiFor('chess', 'kriegspiel')
    const tries = ai.triesFor(slice, 0)
    const pawnTakes = (t) => t.from === sq('e4') && (t.to === sq('d5') || t.to === sq('f5'))
    expect(pawnTakes(tries[0])).toBe(true)
    expect(ai.pickMove(slice, 0)).toMatchObject({ from: sq('e4'), to: sq('d5') })
  })
})

// Kriegspiel's referee announces every check with its direction, and both
// players hear it. The AI drew won games stalemating a King it could not
// find, its belief rebuilt from the opening army each move (engine#279).
describe('an announced check narrows down where the unseen King stands', () => {
  it("after 1.e4 e5 2.d4 Ke7 3.Bg5+, White's belief puts Black's King on the Bishop's diagonal, not on e8", () => {
    const game = createGameForFamily('chess', { variant: 'kriegspiel', rngSeed: 3 })
    const sq = (name) => (8 - Number(name[1])) * 8 + (name.charCodeAt(0) - 97)
    for (const [from, to] of [['e2', 'e4'], ['e7', 'e5'], ['d2', 'd4'], ['e8', 'e7'], ['c1', 'g5']]) {
      const move = game.getLegalMoves().find(m => m.from === sq(from) && m.to === sq(to))
      game.applyMove(move)
    }
    const plugin = findFamilyPlugin(game.raw.registry.getPlugins(), 'chess')
    const slice = game.getState().slice
    expect(slice._checkAxes).toEqual({ 1: [expect.any(String)] })
    const view = plugin.projectForSeat(slice, 0)
    // Black has moved twice, so its King is within two steps of e8: of those
    // squares only the ones the Bishop checks along its diagonal remain.
    expect([...view._kingSquares[0][1]].sort((a, b) => a - b)).toEqual([sq('d8'), sq('e7'), sq('f6')])
    const belief = plugin.beliefForSeat(slice, 0)
    const kingAt = belief.board.findIndex(c => c && c.owner === 1 && c.type === 'king')
    expect([sq('d8'), sq('e7'), sq('f6')]).toContain(kingAt)
    expect(belief._kingSquares).toBeNull()
  })

  it("a seat's view carries only its own track", () => {
    const game = played('chess', 'kriegspiel', 6)
    const plugin = findFamilyPlugin(game.raw.registry.getPlugins(), 'chess')
    const view = plugin.projectForSeat(game.getState().slice, 1)
    expect(Object.keys(view._kingSquares)).toEqual(['1'])
  })
})

// Phantom Go's AI searched a board without the opponent's stones, where a
// pass looks safe, and lost most games to a random mover whose stones filled
// what it took for its own territory (engine#282). Every point it might still
// play, its own eyes aside, is tried before it passes: a refused try costs
// nothing.
describe('a Phantom Go seat tries every open point before it passes', () => {
  it('the pass comes after every point not its own eye', () => {
    const game = played('go', 'phantom-go', 40)
    const slice = game.getState().slice
    const seat = game.getState().players.currentIndex
    const tries = aiFor('go', 'phantom-go').triesFor(slice, seat)
    const passAt = tries.findIndex(t => t.action === 'pass')
    const plugin = findFamilyPlugin(game.raw.registry.getPlugins(), 'go')
    const open = plugin.probesForSeat(slice, seat)
    expect(open.length).toBeGreaterThan(0)
    for (const point of open) expect(tries.findIndex(t => t.coord === point.coord)).toBeLessThan(passAt)
  })
})
