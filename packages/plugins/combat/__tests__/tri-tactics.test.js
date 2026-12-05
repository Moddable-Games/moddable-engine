// engine#222. Tri-Tactics, played from its frontmatter: the Value Table,
// land and sea, the rivers, the H.Q. and the Lake.
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { findFamilyPlugin } from '../../../play/src/find-plugin.js'

const { plugin, opening } = (() => {
  const game = createGameForFamily('lattaque', { variant: 'tri-tactics', rngSeed: 1 })
  return { plugin: findFamilyPlugin(game.raw.registry.getPlugins(), 'lattaque'), opening: game.getState().slice }
})()

const BLUE = 0, RED = 1
const at = (r, c) => r * 12 + c
const position = (pieces) => {
  const board = {}
  for (const [r, c, type, owner, more] of pieces) board[at(r, c)] = { type, owner, ...(more || {}) }
  // Each side keeps a Battalion far away, so that losing a piece does not end
  // the game for want of moves.
  board[at(11, 0)] ||= { type: 'battalion', owner: BLUE }
  board[at(0, 0)] ||= { type: 'battalion', owner: RED }
  return { board, phase: 'play', ready: [true, true], toMove: BLUE, winner: null, captured: [[], []], lastCombat: null, pending: null }
}
const apply = (slice, move) => plugin.applyMove(move, slice).state
// Blue moves from `from` to `to`, then attacks `target`.
const attack = (slice, from, to, target) => apply(apply(slice, { from, to }), { from: to, to: target, attack: true })
const typeAt = (slice, r, c) => slice.board[at(r, c)]?.type ?? null

describe('Tri-Tactics', () => {
  it('deals 56 pieces a side into five rows, never on the H.Q. or the Lake', () => {
    for (const seat of [BLUE, RED]) {
      expect(Object.values(opening.board).filter(p => p.owner === seat)).toHaveLength(56)
    }
    for (const cell of [at(11, 5), at(10, 8), at(0, 5), at(1, 8)]) expect(opening.board[cell]).toBeUndefined()
  })

  it('deals every ship onto sea or a river, and every land piece onto land', () => {
    const sea = new Set()
    for (const c of [0, 1, 2, 3, 4, 5]) { sea.add(at(3, c)); sea.add(at(8, c)) }
    for (const r of [4, 5, 6, 7]) for (let c = 0; c < 8; c++) sea.add(at(r, c))
    // A river is sea under a ship and land under anything else.
    const river = new Set([5, 6, 7, 8].flatMap(c => [at(2, c), at(9, c)]))
    const ships = new Set(['destroyer', 'cruiser', 'battleship', 'aircraft-carrier', 'submarine'])
    const land = new Set(['battalion', 'brigade', 'division', 'army-corps', 'army', 'aa-gun', 'field-artillery', 'heavy-artillery'])
    for (const seed of [1, 2, 3]) {
      const { board } = createGameForFamily('lattaque', { variant: 'tri-tactics', rngSeed: seed }).getState().slice
      for (const [cell, piece] of Object.entries(board)) {
        if (ships.has(piece.type)) expect([piece.type, sea.has(Number(cell)) || river.has(Number(cell))]).toEqual([piece.type, true])
        if (land.has(piece.type)) expect([piece.type, sea.has(Number(cell))]).toEqual([piece.type, false])
      }
    }
  })

  it('a piece moves, then its player attacks a piece back to back with it or says "no attack"', () => {
    const slice = position([[7, 2, 'army', BLUE], [5, 2, 'battalion', RED]])
    const moved = apply(slice, { from: at(7, 2), to: at(6, 2) })
    expect(moved.toMove).toBe(BLUE)
    expect(plugin.getLegalMoves(moved)).toEqual(expect.arrayContaining([{ action: 'no attack' }, { from: at(6, 2), to: at(5, 2), attack: true }]))
    const declined = apply(moved, { action: 'no attack' })
    expect(declined.toMove).toBe(RED)
    // The attacker stays on the square it moved to.
    const fought = apply(moved, { from: at(6, 2), to: at(5, 2), attack: true })
    expect(typeAt(fought, 6, 2)).toBe('army')
    expect(typeAt(fought, 5, 2)).toBeNull()
  })

  it('reads the Value Table: a Destroyer brings down a Flying Boat, a Battalion beats a Searchlight', () => {
    // (4,3) and (5,3) are sea.
    expect(typeAt(attack(position([[6, 3, 'destroyer', BLUE], [4, 3, 'flying-boat', RED]]), at(6, 3), at(5, 3), at(4, 3)), 4, 3)).toBeNull()
    expect(typeAt(attack(position([[6, 9, 'searchlight', BLUE], [4, 9, 'battalion', RED]]), at(6, 9), at(5, 9), at(4, 9)), 5, 9)).toBeNull()
  })

  it('a land piece caught at sea is forfeit to a ship', () => {
    const slice = position([[6, 3, 'cruiser', BLUE], [4, 3, 'army', RED]])
    expect(typeAt(attack(slice, at(6, 3), at(5, 3), at(4, 3)), 4, 3)).toBeNull()
  })

  it('a ship attacking a land piece across the coast is lost; Heavy Artillery sinks a ship across it', () => {
    // (4,7) is sea, (4,8) land.
    const shipAttacks = attack(position([[5, 7, 'battleship', BLUE], [4, 8, 'battalion', RED]]), at(5, 7), at(4, 7), at(4, 8))
    expect(typeAt(shipAttacks, 4, 7)).toBeNull()
    expect(typeAt(shipAttacks, 4, 8)).toBe('battalion')
    const gunAttacks = attack(position([[5, 8, 'heavy-artillery', BLUE], [4, 7, 'battleship', RED]]), at(5, 8), at(4, 8), at(4, 7))
    expect(typeAt(gunAttacks, 4, 7)).toBeNull()
  })

  it('a Bomber destroys Infantry across the coast, and nothing happens away from it', () => {
    const across = attack(position([[5, 7, 'bomber', BLUE], [4, 8, 'brigade', RED]]), at(5, 7), at(4, 7), at(4, 8))
    expect(typeAt(across, 4, 8)).toBeNull()
    const inland = attack(position([[6, 10, 'bomber', BLUE], [4, 10, 'brigade', RED]]), at(6, 10), at(5, 10), at(4, 10))
    expect(typeAt(inland, 4, 10)).toBe('brigade')
    expect(typeAt(inland, 5, 10)).toBe('bomber')
  })

  it('a ship on a river beats any land piece but Heavy Artillery', () => {
    const onRiver = position([[3, 5, 'destroyer', BLUE], [1, 5, 'army', RED], [1, 7, 'heavy-artillery', RED]])
    const takesArmy = attack(onRiver, at(3, 5), at(2, 5), at(1, 5))
    expect(typeAt(takesArmy, 1, 5)).toBeNull()
    const meetsGun = attack(position([[3, 7, 'destroyer', BLUE], [1, 7, 'heavy-artillery', RED]]), at(3, 7), at(2, 7), at(1, 7))
    expect(typeAt(meetsGun, 2, 7)).toBeNull()
  })

  it('a Searchlight runs down a clear line only to attack', () => {
    const slice = position([[9, 10, 'searchlight', BLUE], [4, 10, 'battalion', RED]])
    const runs = plugin.getLegalMoves(slice).filter(m => m.from === at(9, 10) && Math.floor(m.to / 12) < 8)
    expect(runs.map(m => m.to)).toEqual([at(5, 10)])
  })

  it('Infantry on the enemy H.Q. wins; Artillery there does not, and is forfeit if it stays', () => {
    expect(apply(position([[1, 5, 'battalion', BLUE]]), { from: at(1, 5), to: at(0, 5) }).winner).toBe(BLUE)
    const gun = apply(position([[1, 5, 'field-artillery', BLUE]]), { from: at(1, 5), to: at(0, 5) })
    expect(gun.winner).toBeNull()
    const red = apply(gun, { from: at(0, 0), to: at(1, 0) })
    const stays = apply(red, { from: at(11, 0), to: at(10, 0) })
    expect(typeAt(stays, 0, 5)).toBeNull()
  })

  it('a ship takes the enemy Lake only by coming up the river from the sea', () => {
    let slice = position([[3, 5, 'cruiser', BLUE]])
    let red = [at(0, 0), at(0, 1)]
    const step = (s, from, to) => { const next = apply(apply(s, { from, to }), { from: red[0], to: red[1] }); red = [red[1], red[0]]; return next }
    for (const [from, to] of [[at(3, 5), at(2, 5)], [at(2, 5), at(2, 6)], [at(2, 6), at(2, 7)], [at(2, 7), at(2, 8)]]) slice = step(slice, from, to)
    expect(apply(slice, { from: at(2, 8), to: at(1, 8) }).winner).toBe(BLUE)
    const overland = position([[1, 9, 'cruiser', BLUE]])
    expect(apply(overland, { from: at(1, 9), to: at(1, 8) }).winner).toBeNull()
  })
})
