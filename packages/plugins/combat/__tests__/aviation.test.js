// engine#222. Aviation, played from its frontmatter: Troop Carriers and the
// Aerodromes, anti-aircraft guns, Searchlights and Observation Balloons.
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { findFamilyPlugin } from '../../../play/src/find-plugin.js'

const { plugin, opening } = (() => {
  const game = createGameForFamily('lattaque', { variant: 'aviation', rngSeed: 1 })
  return { plugin: findFamilyPlugin(game.raw.registry.getPlugins(), 'lattaque'), opening: game.getState().slice }
})()

const BLUE = 0, RED = 1
const at = (r, c) => r * 8 + c
const position = (pieces, toMove = BLUE) => {
  const board = {}
  for (const [r, c, type, owner, more] of pieces) board[at(r, c)] = { type, owner, ...(more || {}) }
  // Each side keeps its Troop Carriers at home unless a test moves them.
  board[at(10, 3)] ||= { type: 'troop-carrier', owner: BLUE }
  board[at(0, 4)] ||= { type: 'troop-carrier', owner: RED }
  board[at(9, 7)] ||= { type: 'reconnaissance', owner: BLUE }
  board[at(1, 0)] ||= { type: 'reconnaissance', owner: RED }
  return { board, phase: 'play', ready: [true, true], toMove, winner: null, captured: [[], []], lastCombat: null, pending: null }
}
const apply = (slice, move) => {
  const next = plugin.applyMove(move, slice).state
  if (!next) throw new Error(`illegal: ${JSON.stringify(move)}`)
  return next
}
const typeAt = (slice, r, c) => slice.board[at(r, c)]?.type ?? null
const movesFrom = (slice, cell) => plugin.getLegalMoves(slice).filter(m => m.from === cell).map(m => m.to)

describe('Aviation', () => {
  it('starts each side\'s Troop Carriers on its Aerodrome and deals two pieces onto the middle row', () => {
    for (const cell of [at(10, 3), at(10, 4), at(0, 3), at(0, 4)]) expect(opening.board[cell].type).toBe('troop-carrier')
    const middle = Object.keys(opening.board).map(Number).filter(c => Math.floor(c / 8) === 5)
    expect(middle.filter(c => opening.board[c].owner === BLUE)).toHaveLength(2)
    expect(middle.filter(c => opening.board[c].owner === RED)).toHaveLength(2)
  })

  it('a Troop Carrier moves diagonally as well as straight; nothing else enters an Aerodrome', () => {
    const slice = position([[5, 3, 'troop-carrier', BLUE], [1, 3, 'tsf-squadron', BLUE]])
    expect(movesFrom(slice, at(5, 3))).toEqual(expect.arrayContaining([at(4, 2), at(4, 4), at(6, 2), at(4, 3)]))
    expect(movesFrom(slice, at(1, 3))).not.toContain(at(0, 3))
  })

  it('a Troop Carrier landing on the enemy Aerodrome wins', () => {
    const slice = position([[1, 3, 'troop-carrier', BLUE]])
    const landed = apply(slice, { from: at(1, 3), to: at(0, 3) })
    expect(landed.winner).toBe(BLUE)
  })

  it('a Troop Carrier beats a piece of 4 or under and is driven home by a higher one', () => {
    const low = position([[5, 3, 'troop-carrier', BLUE], [3, 3, 'two-seater', RED]])
    const won = apply(apply(low, { from: at(5, 3), to: at(4, 3) }), { from: at(4, 3), to: at(3, 3), attack: true })
    expect(typeAt(won, 3, 3)).toBeNull()
    const high = position([[5, 3, 'troop-carrier', BLUE], [3, 3, 'airship', RED]])
    const repelled = apply(apply(high, { from: at(5, 3), to: at(4, 3) }), { from: at(4, 3), to: at(3, 3), attack: true })
    expect(typeAt(repelled, 4, 3)).toBeNull()
    expect(typeAt(repelled, 3, 3)).toBe('airship')
    // Back to the free square of its own Aerodrome.
    expect(typeAt(repelled, 10, 4)).toBe('troop-carrier')
  })

  it('a gun stays in its own half and never attacks', () => {
    const slice = position([[6, 2, 'aa-gun-3', BLUE], [4, 2, 'bomber', RED]], BLUE)
    expect(movesFrom(slice, at(6, 2))).not.toContain(at(5, 2))
    const red = apply({ ...slice, toMove: RED }, { from: at(4, 2), to: at(5, 2) })
    expect(plugin.getLegalMoves(red).some(m => m.attack && m.from === at(6, 2))).toBe(false)
  })

  it('a piece moving beside an enemy gun is brought down, a Bomber is not and can destroy it', () => {
    const fighter = position([[3, 2, 'ssf-flight', RED], [5, 2, 'aa-gun-4', BLUE]], RED)
    expect(typeAt(apply(fighter, { from: at(3, 2), to: at(4, 2) }), 4, 2)).toBeNull()
    const bomber = position([[3, 2, 'bomber', RED], [5, 2, 'aa-gun-4', BLUE]], RED)
    const beside = apply(bomber, { from: at(3, 2), to: at(4, 2) })
    expect(typeAt(beside, 4, 2)).toBe('bomber')
    expect(typeAt(apply(beside, { from: at(4, 2), to: at(5, 2), attack: true }), 5, 2)).toBeNull()
  })

  it('a Searchlight shows the piece it attacks, and a gun within range through empty squares shoots it down', () => {
    // The 3-mile gun reaches (3,4) through (5,4) and past the Searchlight on (4,4): three squares.
    const near = position([[5, 4, 'searchlight', BLUE], [3, 4, 'airship', RED], [6, 4, 'aa-gun-3', BLUE]])
    const down = apply(apply(near, { from: at(5, 4), to: at(4, 4) }), { from: at(4, 4), to: at(3, 4), attack: true })
    expect(typeAt(down, 3, 4)).toBeNull()
    expect(typeAt(down, 4, 4)).toBe('searchlight')
    // One square further back it is out of range: the Airship is shown and nothing else happens.
    const far = position([[5, 4, 'searchlight', BLUE], [3, 4, 'airship', RED], [7, 4, 'aa-gun-3', BLUE]])
    const seen = apply(apply(far, { from: at(5, 4), to: at(4, 4) }), { from: at(4, 4), to: at(3, 4), attack: true })
    expect(typeAt(seen, 3, 4)).toBe('airship')
    expect(seen.board[at(3, 4)].revealed).toBe(true)
  })

  it('a Searchlight meeting a Scout is put out of action', () => {
    const slice = position([[5, 4, 'searchlight', BLUE], [3, 4, 'reconnaissance', RED], [6, 4, 'aa-gun-3', BLUE]])
    const out = apply(apply(slice, { from: at(5, 4), to: at(4, 4) }), { from: at(4, 4), to: at(3, 4), attack: true })
    expect(typeAt(out, 4, 4)).toBeNull()
    expect(typeAt(out, 3, 4)).toBe('reconnaissance')
  })

  it('a Balloon brings down a piece moving beside it when a gun is in range, but not a Scout', () => {
    // The 5-mile gun reaches (5,2) in four steps along row 5.
    const guarded = position([[6, 2, 'balloon', BLUE], [6, 5, 'aa-gun-5', BLUE], [4, 2, 'ssf-flight', RED], [4, 1, 'reconnaissance', RED]], RED)
    expect(typeAt(apply(guarded, { from: at(4, 2), to: at(5, 2) }), 5, 2)).toBeNull()
    expect(typeAt(apply(guarded, { from: at(4, 1), to: at(5, 1) }), 5, 1)).toBe('reconnaissance')
    // The 3-mile gun cannot reach, so the Balloon cannot fire.
    const alone = position([[6, 2, 'balloon', BLUE], [6, 5, 'aa-gun-3', BLUE], [4, 2, 'ssf-flight', RED]], RED)
    expect(typeAt(apply(alone, { from: at(4, 2), to: at(5, 2) }), 5, 2)).toBe('ssf-flight')
  })
})
