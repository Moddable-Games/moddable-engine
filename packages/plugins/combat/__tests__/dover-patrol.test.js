// engine#222. Dover Patrol, played from its frontmatter: mines, the
// auxiliaries, the Harbour Wall and the Flags.
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { findFamilyPlugin } from '../../../play/src/find-plugin.js'

const { plugin, opening } = (() => {
  const game = createGameForFamily('lattaque', { variant: 'dover-patrol', rngSeed: 1 })
  return { plugin: findFamilyPlugin(game.raw.registry.getPlugins(), 'lattaque'), opening: game.getState().slice }
})()

const BLUE = 0, RED = 1
const at = (r, c) => r * 8 + c
const BLUE_BASE = at(11, 2), RED_BASE = at(0, 5)
const home = () => [{ cell: BLUE_BASE, state: 'base', mined: false }, { cell: RED_BASE, state: 'base', mined: false }]
const position = (pieces, flags = home()) => {
  const board = {}
  for (const [r, c, type, owner, more] of pieces) board[at(r, c)] = { type, owner, ...(more || {}) }
  board[at(6, 7)] ||= { type: 'patrol-vessel', owner: BLUE }
  board[at(5, 0)] ||= { type: 'patrol-vessel', owner: RED }
  return { board, phase: 'play', ready: [true, true], toMove: BLUE, winner: null, captured: [[], []], lastCombat: null, pending: null, flags }
}
const apply = (slice, move) => {
  const next = plugin.applyMove(move, slice).state
  if (!next) throw new Error(`illegal: ${JSON.stringify(move)}`)
  return next
}
const finish = (slice) => (slice.pending ? apply(slice, { action: 'no attack' }) : slice)
const typeAt = (slice, r, c) => slice.board[at(r, c)]?.type ?? null
const redPass = (slice) => finish(apply(slice, { from: at(5, 0), to: slice.board[at(4, 0)] ? at(6, 0) : at(4, 0) }))

describe('Dover Patrol', () => {
  it('deals 40 pieces a side, one of them on the sixth row, and leaves each Base to its Flag', () => {
    for (const [seat, spare] of [[BLUE, 6], [RED, 5]]) {
      const cells = Object.keys(opening.board).map(Number).filter(c => opening.board[c].owner === seat)
      expect(cells).toHaveLength(40)
      expect(cells.filter(c => Math.floor(c / 8) === spare)).toHaveLength(1)
    }
    expect(opening.board[BLUE_BASE]).toBeUndefined()
    expect(opening.flags.map(f => f.state)).toEqual(['base', 'base'])
  })

  it('the AI never leaves its own mine in the mouth of its harbour when it sets up', () => {
    const slice = { ...position([[9, 0, 'mine', BLUE], [7, 5, 'battleship', BLUE], [2, 3, 'battleship', RED]]), phase: 'deploy', ready: [false, false] }
    const move = plugin.policy(slice, BLUE, plugin.getLegalMoves(slice), { random: () => 0 })
    expect(move.swap).toBe(true)
    expect([move.from, move.to]).toContain(at(9, 0))
  })

  it('a ship moving beside an enemy mine is blown up; a Mine Sweeper is not, and destroys it', () => {
    const ship = position([[4, 4, 'flagship', BLUE], [2, 4, 'mine', RED]])
    const blown = apply(ship, { from: at(4, 4), to: at(3, 4) })
    expect(typeAt(blown, 3, 4)).toBeNull()
    expect(blown.board[at(2, 4)].revealed).toBe(true)
    const sweeper = position([[3, 3, 'mine-sweeper', BLUE], [2, 4, 'mine', RED]])
    const beside = apply(sweeper, { from: at(3, 3), to: at(2, 3) })
    expect(typeAt(beside, 2, 3)).toBe('mine-sweeper')
    expect(typeAt(apply(beside, { from: at(2, 3), to: at(2, 4), attack: true }), 2, 4)).toBeNull()
  })

  it('only a Destroyer may close on a Mine Layer, and it sinks it', () => {
    const slice = position([[4, 3, 'flagship', BLUE], [4, 5, 'destroyer', BLUE], [3, 4, 'mine-layer', RED]])
    expect(typeAt(apply(slice, { from: at(4, 3), to: at(4, 4) }), 4, 4)).toBeNull()
    const closes = apply(slice, { from: at(4, 5), to: at(4, 4) })
    expect(typeAt(closes, 4, 4)).toBe('destroyer')
    expect(typeAt(apply(closes, { from: at(4, 4), to: at(3, 4), attack: true }), 3, 4)).toBeNull()
  })

  it('Submarines sink ships, Motor Torpedo Boats sink Submarines', () => {
    const subs = position([[5, 3, 'submarine', BLUE], [3, 3, 'flagship', RED], [5, 5, 'motor-torpedo-boat', BLUE], [3, 5, 'submarine', RED]])
    const first = apply(apply(subs, { from: at(5, 3), to: at(4, 3) }), { from: at(4, 3), to: at(3, 3), attack: true })
    expect(typeAt(first, 3, 3)).toBeNull()
    const torpedo = apply(apply(subs, { from: at(5, 5), to: at(4, 5) }), { from: at(4, 5), to: at(3, 5), attack: true })
    expect(typeAt(torpedo, 3, 5)).toBeNull()
  })

  it('the Harbour Wall stops a ship; the Flying Boat steps one square or flies two, over the wall or a mine', () => {
    // Blue's harbour is rows 9-11, columns 0-2, walled above columns 1-2 and to the right.
    const slice = position([[8, 1, 'flagship', BLUE], [9, 3, 'flying-boat', RED], [3, 3, 'flying-boat', BLUE], [2, 3, 'mine', RED]])
    expect(plugin.getLegalMoves(slice).some(m => m.from === at(8, 1) && m.to === at(9, 1))).toBe(false)
    const boat = plugin.getLegalMoves(slice).filter(m => m.from === at(3, 3)).map(m => m.to).sort((a, b) => a - b)
    expect(boat).toEqual(expect.arrayContaining([at(4, 3), at(5, 3), at(1, 3)]))
    const red = { ...slice, toMove: RED }
    expect(plugin.getLegalMoves(red).filter(m => m.from === at(9, 3)).map(m => m.to)).toEqual(expect.arrayContaining([at(9, 1)]))
    expect(plugin.getLegalMoves(red).some(m => m.from === at(9, 3) && m.to === at(9, 2))).toBe(false)
  })

  it('the way into a Harbour is the open square at the board edge', () => {
    const slice = position([[8, 0, 'flagship', BLUE]])
    expect(plugin.getLegalMoves(slice).some(m => m.from === at(8, 0) && m.to === at(9, 0))).toBe(true)
  })

  it('a ship takes the Flag from the enemy Base, must leave at once, and brings it home', () => {
    let slice = position([[1, 5, 'battleship', BLUE]])
    slice = finish(apply(slice, { from: at(1, 5), to: RED_BASE }))
    expect(slice.flags[RED]).toEqual({ cell: RED_BASE, state: 'carried', mined: false })
    slice = redPass(slice)
    // Only the piece on the Base may move.
    expect(new Set(plugin.getLegalMoves(slice).map(m => m.from))).toEqual(new Set([RED_BASE]))
    // The wall stands between the Base and the open sea to its left.
    expect(plugin.getLegalMoves(slice).some(m => m.to === at(0, 4))).toBe(false)
    slice = finish(apply(slice, { from: RED_BASE, to: at(0, 6) }))
    expect(slice.flags[RED].cell).toBe(at(0, 6))
  })

  it('wins with both Flags on its own Base, and only while holding its own', () => {
    const carrying = position([[10, 2, 'battleship', BLUE]], [{ cell: BLUE_BASE, state: 'base', mined: false }, { cell: at(10, 2), state: 'carried', mined: false }])
    expect(finish(apply(carrying, { from: at(10, 2), to: BLUE_BASE })).winner).toBe(BLUE)
    const ownTaken = position([[10, 2, 'battleship', BLUE], [3, 3, 'cruiser', RED]], [{ cell: at(3, 3), state: 'carried', mined: false }, { cell: at(10, 2), state: 'carried', mined: false }])
    expect(plugin.getLegalMoves(ownTaken).some(m => m.from === at(10, 2) && m.to === BLUE_BASE)).toBe(false)
  })

  it('a carrier hands its Flag on to a ship beside it, never to a mine', () => {
    const flags = [{ cell: BLUE_BASE, state: 'base', mined: false }, { cell: at(4, 4), state: 'carried', mined: false }]
    // The carrier has just moved up from (4,5), beside a Destroyer and a mine.
    const slice = { ...position([[4, 4, 'battleship', BLUE], [4, 3, 'mine', BLUE], [5, 4, 'destroyer', BLUE]], flags), lastBySeat: { 0: { from: at(4, 5), to: at(4, 4) } } }
    const handOns = plugin.getLegalMoves(slice).filter(m => m.transfer).map(m => m.to)
    expect(handOns).toEqual([at(5, 4)])
  })

  it('a carrier that is sunk hands the Flag to the ship that sank it; one blown up leaves it for a Mine Sweeper', () => {
    const flags = [{ cell: BLUE_BASE, state: 'base', mined: false }, { cell: at(4, 4), state: 'carried', mined: false }]
    const slice = position([[4, 4, 'patrol-vessel', BLUE], [2, 4, 'flagship', RED]], flags)
    const red = finish(apply({ ...slice, toMove: RED }, { from: at(2, 4), to: at(3, 4) }))
    expect(red.board[at(3, 4)].type).toBe('flagship')
    const sunk = apply(apply({ ...slice, toMove: RED }, { from: at(2, 4), to: at(3, 4) }), { from: at(3, 4), to: at(4, 4), attack: true })
    expect(sunk.flags[RED]).toEqual({ cell: at(3, 4), state: 'carried', mined: false })
    const mined = position([[4, 4, 'patrol-vessel', BLUE], [2, 4, 'mine', RED]], [flags[0], { cell: at(4, 4), state: 'carried', mined: false }])
    const blown = apply(mined, { from: at(4, 4), to: at(3, 4) })
    expect(blown.flags[RED]).toEqual({ cell: at(3, 4), state: 'loose', mined: true })
  })

  // Each side's Mine Layer holds the other's Flag. Only a Destroyer sinks a
  // Mine Layer; anything else closing on it is blown up, and a Flag left by a
  // ship blown up can be lifted only by a Mine Sweeper. Neither side has
  // either, so neither can get its own Flag back, and neither can win.
  const standoff = (extra = []) => {
    const flags = [{ cell: at(2, 6), state: 'carried', mined: false }, { cell: at(8, 6), state: 'carried', mined: false }]
    return { ...position([
      [8, 6, 'mine-layer', BLUE], [8, 3, 'flagship', BLUE], [10, 5, 'mine', BLUE],
      [2, 6, 'mine-layer', RED], [1, 1, 'mine', RED], [5, 0, 'mine', RED], ...extra,
    ], flags) }
  }

  it('a position neither side can ever win is drawn', () => {
    const next = apply(standoff(), { from: at(8, 3), to: at(7, 3) })
    expect(next.winner).toBe('draw')
    expect(plugin.describeMove({ from: at(8, 3), to: at(7, 3) }, standoff(), next)).toMatch(/neither side can get its own Flag back - drawn/)
  })

  it('the same position plays on while a Destroyer is left to sink the Mine Layer', () => {
    expect(apply(standoff([[11, 7, 'destroyer', BLUE]]), { from: at(8, 3), to: at(7, 3) }).winner).toBeNull()
  })

  it('plays on while a side still has a Mine Sweeper to lift a Flag', () => {
    const slice = standoff([[11, 7, 'mine-sweeper', BLUE]])
    expect(apply(slice, { from: at(8, 3), to: at(7, 3) }).winner).toBeNull()
  })
})
