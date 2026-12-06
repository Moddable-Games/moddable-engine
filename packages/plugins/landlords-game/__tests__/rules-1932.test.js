// The Landlord's Game and Prosperity, Adgame Co., 1932, from its frontmatter.
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { findFamilyPlugin } from '../../../play/src/find-plugin.js'

const load = (rngSeed = 1) => {
  const game = createGameForFamily('landlords-game', { variant: 'prosperity', rngSeed })
  return { game, plugin: findFamilyPlugin(game.raw.registry.getPlugins(), 'landlords-game'), opening: game.getState().slice }
}
const { plugin, opening } = load()

const A = 0, B = 1, C = 2, D = 3
const WAGES = 1, JAIL = 2, WAYBACK = 3, TAXES = 7, OFFICE = 8, BOOMTOWN = 9, LICKETY = 10, POVERTY = 11
const SLAMBANG = 13, LAND_TAXES = 15, GEE_WHIZ = 19, SOAKUM = 22, IMPROVEMENT_TAXES = 24, PDQ = 28
const BROADWAY = 29, BLUEBLOOD = 30, FIFTH = 31, TING = 32, LOOP = 33, HOTEL = 34, LAKE_SHORE = 35, EASY = 36

// A game in play: everyone on the Wages corner with $350, A to move, and only
// what `owners` gives held by anybody.
function playing({ owners = {}, idle = {}, improved = [], cash = [350, 350, 350, 350], positions = [WAGES, WAGES, WAGES, WAGES], ...rest } = {}) {
  return {
    ...JSON.parse(JSON.stringify(opening)),
    phase: 'play', owners, idle, improved, cash, positions, toMove: A, turnOf: A, ...rest,
  }
}
const apply = (slice, move) => {
  const legal = plugin.getLegalMoves(slice).map(m => m.action)
  if (!legal.includes(move.action)) throw new Error(`illegal: ${move.action} (legal: ${legal.join(', ')})`)
  return plugin.applyMove(move, slice)
}
const actions = (slice) => plugin.getLegalMoves(slice).map(m => m.action)
const money = (s) => s.cash.reduce((a, b) => a + b, 0) + s.general + s.fund
const prosperous = (more = {}) => playing({ ruleset: 'prosperity', ...more })

describe('Prosperity (1932): setting up', () => {
  it('deals seven cards to each of four players, leaves six in the Land Office, and gives $350 each', () => {
    const held = Object.keys(opening.owners).length + Object.keys(opening.idle).length
    expect(held).toBe(28)
    expect(opening.cash).toEqual([350, 350, 350, 350])
    expect(money(opening)).toBe(8215)
  })

  it('each player places his Improvement Sign on a green space he holds, then Red throws first', () => {
    let s = opening
    while (s.phase === 'setup') {
      const seat = s.toMove
      const [first] = plugin.getLegalMoves(s)
      expect(s.owners[first.pos]).toBe(seat)
      s = plugin.applyMove(first, s)
    }
    expect(s.improved.length).toBe(new Set(Object.entries(opening.owners).filter(([p]) => opening.owners[p] !== undefined && [3, 4, 5, 6, 9, 11, 12, 14, 16, 18, 20, 21, 23, 25, 27, 29, 31, 33, 35, 36].includes(Number(p))).map(([, o]) => o)).size)
    expect(s.toMove).toBe(A)
  })
})

describe("The Landlord's Game (1932)", () => {
  it('pays land rent to the landlord, and $100 more for an Improvement', () => {
    const s = apply(playing({ owners: { [WAYBACK]: B }, improved: [WAYBACK] }), { action: 'throw', throws: [[1, 1]] })
    expect(s.cash).toEqual([225, 475, 350, 350])
  })

  it('doubles the land rent of a side with four Improvements on it', () => {
    const owners = { [WAYBACK]: B, 4: B, 5: B, 6: B }
    const s = apply(playing({ owners, improved: [4, 5, 6, BOOMTOWN] }), { action: 'throw', throws: [[1, 1]] })
    expect(s.cash[B]).toBe(400)
  })

  it('auctions a lot for sale to every player, and the buyer collects the rent', () => {
    let s = apply(playing(), { action: 'throw', throws: [[1, 1]] })
    expect(s.toMove).toBe(A)
    s = apply(s, { action: 'bid 10', amount: 10 })
    s = apply(s, { action: 'bid 20', amount: 20 })
    s = apply(apply(apply(s, { action: 'no bid' }), { action: 'no bid' }), { action: 'no bid' })
    expect(s.owners[WAYBACK]).toBe(B)
    expect(s.cash).toEqual([325, 355, 350, 350])
    expect(s.general).toBe(opening.general + 20)
  })

  it('with nobody buying, the lander pays the rent to the General Fund', () => {
    let s = apply(playing(), { action: 'throw', throws: [[1, 1]] })
    for (let i = 0; i < 4; i++) s = apply(s, { action: 'no bid' })
    expect(s.owners[WAYBACK]).toBeUndefined()
    expect(s.cash[A]).toBe(325)
    expect(s.toMove).toBe(B)
  })

  it('sends a trespasser on a No Trespassing Sign to Jail, fined $50, until he throws six or more', () => {
    let s = apply(playing({ owners: { [WAYBACK]: B }, toMove: B, turnOf: B }), { action: 'post No Trespassing on Wayback', pos: WAYBACK, kind: 'sign' })
    s = { ...s, toMove: A, turnOf: A }
    s = apply(s, { action: 'throw', throws: [[1, 1]] })
    expect(s.positions[A]).toBe(JAIL)
    expect(s.cash[A]).toBe(300)
    s = apply({ ...s, toMove: A, turnOf: A }, { action: 'throw to leave Jail', throws: [[2, 3]] })
    expect(s.positions[A]).toBe(JAIL)
    s = apply({ ...s, toMove: A, turnOf: A }, { action: 'throw to leave Jail', throws: [[3, 3]] })
    expect(s.positions[A]).toBe(8)
  })

  it('pays a utility its fare, doubled for a monopoly, and its holder collects dividends', () => {
    const one = apply(playing({ positions: [POVERTY, 1, 1, 1], owners: { [SLAMBANG]: B } }), { action: 'throw', throws: [[1, 1]] })
    expect(one.cash).toEqual([300, 400, 350, 350])
    const all = apply(playing({ positions: [POVERTY, 1, 1, 1], owners: { [SLAMBANG]: B, [SOAKUM]: B, [TING]: B } }), { action: 'throw', throws: [[1, 1]] })
    expect(all.cash[B]).toBe(450)
    const own = apply(playing({ positions: [POVERTY, 1, 1, 1], owners: { [SLAMBANG]: A } }), { action: 'throw', throws: [[1, 1]] })
    expect(own.cash[A]).toBe(400)
  })

  it('after a railroad fare, rides up to eight spaces either way, or stays', () => {
    let s = apply(playing({ positions: [BOOMTOWN - 2, 1, 1, 1], owners: { [LICKETY]: B } }), { action: 'throw', throws: [[1, 2]] })
    expect(s.cash[B]).toBe(450)
    const rides = actions(s)
    expect(rides).toContain('stay')
    expect(rides).toContain('ride to 18 The Bowery')
    expect(rides).toContain('ride to 2 Jail')
    expect(rides).not.toContain('ride to 19 Gee Whiz R.R.')
    s = apply(s, { action: 'ride to 8 Real Estate' })
    expect(s.step.kind).toBe('office')
  })

  it('pays wages by the throw that reaches the corner, and wastes the surplus', () => {
    const at = (dice) => apply(playing({ positions: [EASY - (dice[0] + dice[1]) + 1, 1, 1, 1] }), { action: 'throw', throws: [dice] })
    expect(at([6, 6]).cash[A]).toBe(350 + 800)
    expect(at([5, 5]).cash[A]).toBe(350 + 700)
    expect(at([2, 2]).cash[A]).toBe(350 + 600)
    expect(at([2, 5]).cash[A]).toBe(350 + 500)
    const over = apply(playing({ positions: [EASY, 1, 1, 1] }), { action: 'throw', throws: [[3, 4]] })
    expect(over.cash[A]).toBe(350 + 400)
    expect(over.positions[A]).toBe(WAGES)
  })

  it('at a Real Estate Office, buys Idle Land at $100 or sells it at $300 (the Gold Mine $500), not both', () => {
    let s = apply(playing({ positions: [3, 1, 1, 1], idle: { 0: A, 7: A } }), { action: 'throw', throws: [[2, 3]] })
    s = apply(s, { action: 'sell an Idle Land card for $300', kind: 'sell-idle' })
    s = apply(s, { action: 'sell the Gold Mine for $500', kind: 'sell-gold' })
    expect(s.cash[A]).toBe(1150)
    expect(actions(s)).not.toContain('buy an Idle Land card for $100')
    const buyer = apply(apply(playing({ positions: [3, 1, 1, 1] }), { action: 'throw', throws: [[2, 3]] }), { action: 'buy an Idle Land card for $100', kind: 'buy-idle' })
    expect(Object.values(buyer.idle)).toEqual([A])
    expect(buyer.cash[A]).toBe(250)
  })

  it('charges the three taxes by their own measures', () => {
    const personal = apply(playing({ positions: [5, 1, 1, 1], cash: [399, 350, 350, 350] }), { action: 'throw', throws: [[1, 1]] })
    expect(personal.cash[A]).toBe(379)
    const land = apply(playing({ positions: [13, 1, 1, 1], owners: { [WAYBACK]: A, [FIFTH]: A, [SLAMBANG]: B }, idle: { 2: A } }), { action: 'throw', throws: [[1, 1]] })
    expect(land.cash[A]).toBe(350 - 25)
    const improvement = apply(playing({ positions: [22, 1, 1, 1], owners: { [WAYBACK]: A, [LICKETY]: A }, improved: [WAYBACK] }), { action: 'throw', throws: [[1, 1]] })
    expect(improvement.cash[A]).toBe(300)
  })

  it('at La Swelle Hotel, a player with $1,000 pays $25; one with less throws again and goes back', () => {
    const rich = apply(playing({ positions: [32, 1, 1, 1], cash: [1000, 350, 350, 350] }), { action: 'throw', throws: [[1, 1]] })
    expect(rich.cash[A]).toBe(975)
    const poor = apply(playing({ positions: [32, 1, 1, 1] }), { action: 'throw', throws: [[1, 1], [1, 2]] })
    expect(poor.positions[A]).toBe(BROADWAY + 2)
  })

  it('makes a player with $2,000 the Big Landlord, unless the other three establish Prosperity', () => {
    let s = apply(playing({ positions: [EASY, 1, 1, 1], cash: [1990, 350, 350, 350] }), { action: 'throw', throws: [[1, 2]] })
    expect(s.step.kind).toBe('big')
    expect(s.toMove).toBe(B)
    const conceded = apply(s, { action: 'let player 1 be the Big Landlord' })
    expect(plugin.checkWin(conceded)).toBe(A)
    s = apply(apply(apply(s, { action: 'establish Prosperity' }), { action: 'establish Prosperity' }), { action: 'establish Prosperity' })
    expect(s.ruleset).toBe('prosperity')
    expect(plugin.checkWin(s)).toBeNull()
    expect(s.toMove).toBe(B)
  })

  it('establishes Prosperity once three players vote for it', () => {
    let s = playing()
    for (const seat of [A, B, C]) s = apply({ ...s, toMove: seat, turnOf: seat }, { action: 'vote for Prosperity' })
    expect(s.ruleset).toBe('prosperity')
  })
})

describe('Prosperity Rules', () => {
  it('sends land rent to the Prosperity Land Rent Fund, landlord and tenant alike; the landlord keeps the Improvement rent', () => {
    const tenant = apply(prosperous({ owners: { [WAYBACK]: B }, improved: [WAYBACK] }), { action: 'throw', throws: [[1, 1]] })
    expect(tenant.cash).toEqual([225, 450, 350, 350])
    expect(tenant.fund).toBe(25)
    const landlord = apply(prosperous({ owners: { [WAYBACK]: A } }), { action: 'throw', throws: [[1, 1]] })
    expect(landlord.cash[A]).toBe(325)
    expect(landlord.fund).toBe(25)
  })

  it('condemns the utilities in order as the fund fills, paying their holders, and lowers their rates', () => {
    const owners = { [SOAKUM]: B, [SLAMBANG]: C, [TING]: D, [LICKETY]: B, [GEE_WHIZ]: C, [PDQ]: D, [BROADWAY]: A }
    let s = apply(prosperous({ owners, fund: 180, positions: [PDQ - 1, 1, 1, 1] }), { action: 'throw', throws: [[1, 1]] })
    expect(s.public).toEqual([SOAKUM])
    expect(s.owners[SOAKUM]).toBeUndefined()
    expect(s.cash[B]).toBe(550)
    s = apply({ ...prosperous({ owners: { ...owners, [SOAKUM]: undefined }, public: [SOAKUM], fund: 0 }), positions: [20, 1, 1, 1] }, { action: 'throw', throws: [[1, 1]] })
    expect(s.cash[A]).toBe(350 - 25)
    expect(s.general).toBe(opening.general + 25)
  })

  it('pays land rent into the General Fund once every utility is public', () => {
    const all = [SOAKUM, SLAMBANG, TING, LICKETY, GEE_WHIZ, PDQ]
    const s = apply(prosperous({ public: all }), { action: 'throw', throws: [[1, 1]] })
    expect(s.fund).toBe(0)
    expect(s.general).toBe(opening.general + 25)
  })

  it('turns a tenant away from a No Trespassing Sign, and the owner pays its land rent to the fund', () => {
    const s = apply(prosperous({ owners: { [WAYBACK]: B, [BOOMTOWN]: A }, signs: [WAYBACK] }), { action: 'throw', throws: [[1, 1]] })
    expect(s.cash[B]).toBe(325)
    expect(actions(s)).toEqual(['go on to my own Boomtown', 'go on to the Real Estate Office at 8'])
    const home = apply(s, { action: 'go on to my own Boomtown' })
    expect(home.positions[A]).toBe(BOOMTOWN)
    expect(home.cash[A]).toBe(325)
  })

  it('abolishes the taxes for rent on Idle Land and franchises; the Estate is a park and the Jail is unused', () => {
    const tax = apply(prosperous({ positions: [5, 1, 1, 1], owners: { [LICKETY]: A }, idle: { 1: A } }), { action: 'throw', throws: [[1, 1]] })
    expect(tax.cash[A]).toBe(320)
    const park = apply(prosperous({ positions: [BLUEBLOOD - 2, 1, 1, 1] }), { action: 'throw', throws: [[1, 1]] })
    expect(park.positions[A]).toBe(BLUEBLOOD)
    expect(park.jail[A]).toBeUndefined()
  })

  it('is won by everybody once the poorest player holds $7,000', () => {
    expect(plugin.checkWin(prosperous({ cash: [7000, 9000, 7100, 7000] }))).toEqual({ team: [A, B, C, D] })
    expect(plugin.checkWin(prosperous({ cash: [6990, 9000, 7100, 7000] }))).toBeNull()
  })
})

describe('Prosperity (1932): a whole game', () => {
  it('plays to Prosperity with no money made or lost, AI against AI', () => {
    for (const seed of [1, 2]) {
      const { game, plugin: p } = load(seed)
      let plies = 0
      for (; plies < 6000 && game.checkWin() === null; plies++) {
        const s = game.getState().slice
        game.applyMove(p.policy(s, s.toMove, game.getLegalMoves(), { random: () => 0.5 }))
        expect(money(game.getState().slice)).toBe(8215)
      }
      expect(game.checkWin()).toEqual({ team: [A, B, C, D] })
    }
  })

  it('draws each Improvement in the colour of the card holder', () => {
    expect(plugin.trackHoldings(playing({ owners: { [LOOP]: C }, improved: [LOOP, LAKE_SHORE] }))).toEqual([{ pos: LOOP, seat: C, count: 1 }])
  })
})
