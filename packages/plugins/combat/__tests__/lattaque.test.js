// engine#222. L'Attaque Standard, played from its frontmatter: each rule
// below is the rules page's own, or a reading recorded in its `disputed`.
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { findFamilyPlugin } from '../../../play/src/find-plugin.js'
import { unknownConfigKeys } from '../../../core/index.js'
import { CONFIG_KEYS } from '../index.js'

function newGame(seed = 1) {
  const game = createGameForFamily('lattaque', { variant: 'standard', rngSeed: seed })
  const plugin = findFamilyPlugin(game.raw.registry.getPlugins(), 'lattaque')
  return { game, plugin, slice: game.getState().slice }
}

const BLUE = 0, RED = 1
const at = (r, c) => r * 9 + c

// A position in play with only the pieces named: [row, col, type, owner].
function position(pieces, extra = {}) {
  const board = {}
  for (const [r, c, type, owner, more] of pieces) board[at(r, c)] = { type, owner, ...(more || {}) }
  return { board, phase: 'play', ready: [true, true], toMove: BLUE, winner: null, captured: [[], []], lastCombat: null, ...extra }
}

// Blue's piece at (r1,c1) attacks Red's at (r2,c2); what is left.
function fight(plugin, attacker, defender) {
  const slice = position([[6, 0, attacker, BLUE], [5, 0, defender, RED], [9, 8, 'sergeant', BLUE], [0, 8, 'sergeant', RED]])
  const after = plugin.applyMove({ from: at(6, 0), to: at(5, 0), attack: true }, slice).state
  return { attacker: after.board[at(6, 0)]?.type || null, defender: after.board[at(5, 0)]?.type || null, after }
}

describe("L'Attaque Standard", () => {
  const { plugin, slice } = newGame()

  it('deals each side its 36 pieces into its own four rows, unseen by the other', () => {
    const blue = Object.entries(slice.board).filter(([, p]) => p.owner === BLUE)
    const red = Object.entries(slice.board).filter(([, p]) => p.owner === RED)
    expect(blue).toHaveLength(36)
    expect(red).toHaveLength(36)
    expect(blue.every(([cell]) => Math.floor(cell / 9) >= 6)).toBe(true)
    expect(red.every(([cell]) => Math.floor(cell / 9) <= 3)).toBe(true)
    expect(slice.phase).toBe('deploy')

    const blueView = plugin.projectForSeat(slice, BLUE)
    expect(Object.values(blueView.board).filter(p => p.owner === RED).every(p => p.type === 'hidden')).toBe(true)
    expect(Object.values(blueView.board).filter(p => p.owner === BLUE).some(p => p.type === 'flag')).toBe(true)
  })

  it('each side rearranges its own pieces, then declares itself ready; Blue then moves first', () => {
    const moves = plugin.getLegalMoves(slice)
    expect(moves.some(m => m.action === 'ready')).toBe(true)
    expect(moves.filter(m => m.swap).every(m => slice.board[m.from].owner === BLUE && slice.board[m.to].owner === BLUE)).toBe(true)
    const swap = moves.find(m => m.swap)
    const swapped = plugin.applyMove(swap, slice).state
    expect(swapped.board[swap.from].type).toBe(slice.board[swap.to].type)
    const blueReady = plugin.applyMove({ action: 'ready' }, swapped).state
    expect(blueReady.toMove).toBe(RED)
    const bothReady = plugin.applyMove({ action: 'ready' }, blueReady).state
    expect(bothReady.phase).toBe('play')
    expect(bothReady.toMove).toBe(BLUE)
  })

  it('higher rank takes lower, equal ranks both fall, and the survivor is shown', () => {
    expect(fight(plugin, 'colonel', 'captain')).toMatchObject({ attacker: 'colonel', defender: null })
    expect(fight(plugin, 'captain', 'colonel')).toMatchObject({ attacker: null, defender: 'colonel' })
    expect(fight(plugin, 'captain', 'captain')).toMatchObject({ attacker: null, defender: null })
    const { after } = fight(plugin, 'colonel', 'captain')
    expect(after.board[at(6, 0)].revealed).toBe(true)
    expect(plugin.projectForSeat(after, RED).board[at(6, 0)].type).toBe('colonel')
  })

  it('the Spy takes the Commander-in-chief only when the Spy attacks', () => {
    expect(fight(plugin, 'spy', 'commander')).toMatchObject({ attacker: 'spy', defender: null })
    expect(fight(plugin, 'commander', 'spy')).toMatchObject({ attacker: 'commander', defender: null })
    expect(fight(plugin, 'spy', 'sergeant')).toMatchObject({ attacker: null, defender: 'sergeant' })
  })

  it('a Mine removes any attacker but a Sapper, which takes it', () => {
    expect(fight(plugin, 'commander', 'mine')).toMatchObject({ attacker: null, defender: 'mine' })
    expect(fight(plugin, 'sapper', 'mine')).toMatchObject({ attacker: 'sapper', defender: null })
  })

  it('a Scout cannot capture another Scout', () => {
    expect(fight(plugin, 'scout', 'scout')).toMatchObject({ attacker: 'scout', defender: 'scout' })
  })

  it('taking the Flag wins at once', () => {
    const { after } = fight(plugin, 'spy', 'flag')
    expect(after.winner).toBe(BLUE)
  })

  it('pieces step one square and never into a lake; Mines and the Flag never move', () => {
    const slice = position([[6, 2, 'sergeant', BLUE], [6, 3, 'mine', BLUE], [7, 3, 'flag', BLUE], [0, 0, 'sergeant', RED]])
    const moves = plugin.getLegalMoves(slice)
    const from = (r, c) => moves.filter(m => m.from === at(r, c)).map(m => m.to).sort((a, b) => a - b)
    // (5,2) is a lake.
    expect(from(6, 2)).toEqual([at(6, 1), at(7, 2)])
    expect(from(6, 3)).toEqual([])
    expect(from(7, 3)).toEqual([])
  })

  it('a Scout runs any distance down a clear line and attacks the first piece it meets, staying where it stood', () => {
    const slice = position([[9, 0, 'scout', BLUE], [3, 0, 'spy', RED], [2, 0, 'colonel', RED], [0, 8, 'flag', RED]])
    const moves = plugin.getLegalMoves(slice).filter(m => m.from === at(9, 0))
    const up = moves.filter(m => m.to % 9 === 0).map(m => [Math.floor(m.to / 9), !!m.attack])
    expect(up).toEqual(expect.arrayContaining([[8, false], [4, false], [3, true]]))
    expect(up.some(([r]) => r === 2)).toBe(false)
    const after = plugin.applyMove({ from: at(9, 0), to: at(3, 0), attack: true }, slice).state
    expect(after.board[at(9, 0)]?.type).toBe('scout')
    expect(after.board[at(3, 0)]).toBeUndefined()
  })

  it('a piece other than a Scout attacks only the piece facing it', () => {
    const slice = position([[9, 0, 'colonel', BLUE], [7, 0, 'sergeant', RED], [0, 8, 'flag', RED]])
    expect(plugin.getLegalMoves(slice).filter(m => m.attack)).toEqual([])
  })

  it('a side left with nothing that can move or attack has lost', () => {
    const slice = position([[9, 0, 'sergeant', BLUE], [8, 0, 'sergeant', RED], [0, 8, 'flag', RED], [0, 7, 'mine', RED]])
    const after = plugin.applyMove({ from: at(9, 0), to: at(8, 0), attack: true }, slice).state
    expect(after.winner).toBe(BLUE)
  })

  it('a covered piece shows only that it has moved; the AI cannot tell two hidden armies apart', () => {
    const a = position([[6, 0, 'colonel', BLUE], [5, 0, 'mine', RED], [0, 8, 'flag', RED], [9, 8, 'flag', BLUE]])
    const b = position([[6, 0, 'colonel', BLUE], [5, 0, 'spy', RED], [0, 8, 'flag', RED], [9, 8, 'flag', BLUE]])
    expect(plugin.projectForSeat(a, BLUE)).toEqual(plugin.projectForSeat(b, BLUE))
    const pick = (s) => plugin.policy(s, BLUE, plugin.getLegalMoves(s), { random: () => 0.5 })
    expect(pick(a)).toEqual(pick(b))
    const moved = plugin.applyMove({ from: at(6, 0), to: at(6, 1) }, a).state
    expect(plugin.projectForSeat(moved, RED).board[at(6, 1)]).toEqual({ type: 'hidden', owner: BLUE, moved: true })
  })

  it('its frontmatter names no key the plugin does not read', () => {
    expect(unknownConfigKeys(plugin.config, CONFIG_KEYS)).toEqual([])
  })

  it('two AIs play a whole game to a result', () => {
    const { game, plugin } = newGame(3)
    let plies = 0
    while (game.getState().slice.winner === null && plies < 3000) {
      const s = game.getState().slice
      game.applyMove(plugin.policy(s, s.toMove, game.getLegalMoves(), { random: () => 0.37 }))
      plies++
    }
    expect(game.getState().slice.winner).not.toBeNull()
  })
})
