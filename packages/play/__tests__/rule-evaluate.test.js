import '../src/bootstrap-plugins.js'
import '../test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../src/play.js'
import { createSimulatorForFamily } from '../src/simulator-helper.js'

// A rule that ends the game also tells the AI how close each seat is to that
// ending, so a variant gets a search that chases its ending without writing an
// evaluator (engine#88). Read here through the simulator every AI is built on,
// the path createAI takes, from the variant's page alone.

// How the AI scores a position for `seat`: a board, and any slice keys.
function score(variant, board, seat, extra = {}) {
  const game = createGameForFamily('chess', { variant })
  const plugin = game.raw.registry.getPlugins().find(p => p.sliceName === 'chess')
  const state = game.getState()
  const slice = { ...state.slice, board: game.topology.parsePosition(board, plugin.vocabulary), castlingRights: {}, ...extra }
  const sim = createSimulatorForFamily('chess', { ...state, slice }, { variant })
  return sim.evaluatePosition(sim.cloneState(slice), seat)
}

describe('the AI reads a variant\'s ending from its rules', () => {
  it('win.threshold: each check given counts toward the threshold (Three-check)', () => {
    const board = '4k3/8/8/8/8/8/8/4K3'
    const ahead = score('threeCheck', board, 0, { checkCount: { 0: 2, 1: 0 } })
    const level = score('threeCheck', board, 0, { checkCount: { 0: 0, 1: 0 } })
    expect(ahead - level).toBe(800)
  })

  it('win.no-pieces with outcome wins: fewer pieces of one\'s own is better (Giveaway)', () => {
    // White with one Pawn against three, and the reverse.
    const shed = '4k3/ppp5/8/8/8/8/P7/4K3'
    const kept = '4k3/p7/8/8/8/8/PPP5/4K3'
    expect(score('giveaway', shed, 0)).toBeGreaterThan(score('giveaway', kept, 0))
    // In ordinary chess the material count says the opposite.
    expect(score('standard', shed, 0)).toBeLessThan(score('standard', kept, 0))
  })

  // What the rule adds: the same two boards scored in ordinary chess, which
  // has no zone, are subtracted.
  const added = (variant, a, b, seat = 0) => (score(variant, a, seat) - score(variant, b, seat)) - (score('standard', a, seat) - score('standard', b, seat))

  it('win.zone: each step nearer the hill is worth 300 (King of the Hill)', () => {
    // Steps are counted over the board's neighbours, orthogonal on a grid:
    // d3 is one from the hill, a1 six.
    expect(added('kingOfTheHill', '7k/8/8/8/8/3K4/8/8', '7k/8/8/8/8/8/8/K7')).toBe(1500)
  })

  it('win.zone: a King further up the board is better, and one there is winning (Racing Kings)', () => {
    // h5 is four ranks nearer the last rank than h1.
    expect(added('racingKings', '8/8/8/7K/8/8/k7/8', '8/8/8/8/8/8/k7/7K')).toBe(1200)
    expect(score('racingKings', '7K/8/8/8/8/8/k7/8', 0)).toBeGreaterThan(50000)
  })
})
