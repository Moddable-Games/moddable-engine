import { winners } from '../lib/arena-result.mjs'

const names = ['yellow', 'green', 'red', 'blue']

describe('reading who won an arena game', () => {
  test('a seat, a seat name, partners and a draw', () => {
    expect(winners(2, names)).toEqual([2])
    expect(winners('green', names)).toEqual([1])
    expect(winners({ team: [0, 2] }, names)).toEqual([0, 2])
    expect(winners('draw', names)).toEqual([])
  })

  test('a seat that wins for a team wins for its partner too', () => {
    // Chaupar: yellow and red play together; red brings the last piece home.
    expect(winners(2, names, [[0, 2], [3, 1]]).sort()).toEqual([0, 2])
    expect(winners('blue', names, [[0, 2], [3, 1]]).sort()).toEqual([1, 3])
  })
})

describe('the teams a game plays', () => {
  test('from a plugin setting, or from a table shape that plays partnerships', async () => {
    await import('../../packages/play/test-helpers/setup-rules-reader.js')
    const { createGameForFamily } = await import('../../packages/play/src/play.js')
    const { teamsOf } = await import('../lib/arena-result.mjs')
    expect(teamsOf(createGameForFamily('chaupar', { variant: 'standard', rngSeed: 1 }))).toEqual([[0, 2], [3, 1]])
    expect(teamsOf(createGameForFamily('standard-52', { variant: 'whist', rngSeed: 1 }))).toEqual([[0, 2], [1, 3]])
    expect(teamsOf(createGameForFamily('standard-52', { variant: 'crazy-eights', rngSeed: 1 }))).toBeNull()
  })
})

describe('the seats the AI plays', () => {
  test('its own, and its partners where the game has sides', async () => {
    const { seatsOf } = await import('../lib/arena-result.mjs')
    expect(seatsOf(1, null)).toEqual([1])
    expect(seatsOf(3, [[0, 2], [3, 1]]).sort()).toEqual([1, 3])
  })
})

describe('the limits a variant is played under', () => {
  test('its own budget and ply cap from the budgets file, the run defaults otherwise', async () => {
    const { limitsFor } = await import('../lib/arena-result.mjs')
    const fs = await import('fs')
    const defaults = { budgetMs: 90000, maxPlies: 2000 }
    const file = JSON.parse(fs.readFileSync(new URL('../arena-budgets.json', import.meta.url), 'utf8'))
    expect(limitsFor(file.variants, 'shogi/taikyoku-shogi', defaults)).toEqual({ budgetMs: 3600000, maxPlies: 8000 })
    // A budget alone keeps the default ply cap.
    expect(limitsFor(file.variants, 'go/phantom-go', defaults)).toEqual({ budgetMs: 900000, maxPlies: 2000 })
    expect(limitsFor(file.variants, 'chess/standard', defaults)).toEqual(defaults)
    // Every variant the file names is one the manifest plays.
    const playable = new Set(JSON.parse(fs.readFileSync(new URL('../../play/playability-manifest.json', import.meta.url), 'utf8'))
      .filter(e => e.playable).map(e => `${e.family}/${e.variant}`))
    expect(Object.keys(file.variants).filter(key => !playable.has(key))).toEqual([])
  })
})

describe('the random-seat yardstick', () => {
  test('a random-seat run is attached beside the AI result for the variants it measured', async () => {
    const { withRandomSeat } = await import('../lib/arena-result.mjs')
    const variants = { 'standard-52/blackjack': { games: 40, win: 10 }, 'chess/standard': { games: 10, win: 10 } }
    const random = { 'standard-52/blackjack': { games: 40, win: 2, draw: 0, loss: 38, unfinished: 0 }, 'go/standard': { games: 2, win: 1, draw: 0, loss: 1 } }
    const out = withRandomSeat(variants, random)
    expect(out['standard-52/blackjack'].randomSeat).toEqual({ games: 40, win: 2, draw: 0, loss: 38 })
    expect(out['chess/standard'].randomSeat).toBeUndefined()
    expect(out['go/standard']).toBeUndefined()
    expect(variants['standard-52/blackjack'].randomSeat).toBeUndefined()
  })
})

// A seat knocked out of a game that goes on ended the arena's game there, as
// a draw: every Chaturaji game whose first King fell was scored drawn.
describe('what ends an arena game', () => {
  it('a seat knocked out of a game that goes on does not; a winner, a team or a draw does', async () => {
    const { endsGame } = await import('../lib/arena-result.mjs')
    expect(endsGame({ eliminate: 3, controlTo: 1 })).toBe(false)
    expect(endsGame(null)).toBe(false)
    expect(endsGame(2)).toBe(true)
    expect(endsGame('draw')).toBe(true)
    expect(endsGame({ team: [0, 2] })).toBe(true)
  })
})
