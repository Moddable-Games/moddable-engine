// engine#186. The Landlord's Game under the Economic Game Company rules of
// 1906, and the two variants played under them, from their frontmatter.
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily, resolveFromDisk } from '../../../play/src/play.js'
import { definitionFromResolved } from '../../../play/src/variant-definition.js'
import { findFamilyPlugin } from '../../../play/src/find-plugin.js'
import { renderStateAsSvg } from '../../../play/src/render-helper.js'
import { boardToSetup } from '../../../play/src/serialise.js'
import { readFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

const load = (variant, rngSeed = 1) => {
  const game = createGameForFamily('landlords-game', { variant, rngSeed })
  return { game, plugin: findFamilyPlugin(game.raw.registry.getPlugins(), 'landlords-game'), opening: game.getState().slice }
}
const commercial = load('1906-commercial')
const singleTax = load('single-tax')
const { plugin } = commercial

const A = 0, B = 1
// Spaces of the 1906 board, numbered as Rule 2 numbers them.
const HOGG = 4, ROYAL_RUSHER = 5, PIKE = 6, FARM = 7, SPECULATION = 8, RUBBVILLE = 9, JAIL = 10
const SOAKUM = 13, SHOOTING_STAR = 15, CHANCE = 22, GEE_WHIZ = 25, SLAMBANG = 27, BLUEBLOOD = 30
const MADISON = 33, PDQ = 35, WALL_STREET = 38, LUXURY = 39, MOTHER_EARTH = 40
const LONELY_LANE = 3

// A game in play: both checkers on MOTHER EARTH, A to move, nothing owned
// unless `owners` says so.
function playing({ from = commercial, owners = {}, houses = {}, positions = [MOTHER_EARTH, MOTHER_EARTH], cash = [600, 600], ...rest } = {}) {
  const s = JSON.parse(JSON.stringify(from.opening))
  const green = [...s.pack, ...s.dealt.flat(), ...Object.keys(s.owners).map(Number)]
  return {
    ...s, phase: 'play', dealt: s.dealt.map(() => []), owners, houses, positions, cash,
    pack: green.filter(p => owners[p] === undefined).sort((a, b) => a - b),
    toMove: A, turnOf: A, ...rest,
  }
}
const apply = (slice, move, p = plugin) => {
  const legal = p.getLegalMoves(slice).map(m => m.action)
  if (!legal.includes(move.action)) throw new Error(`illegal: ${move.action} (legal: ${legal.join(', ')})`)
  return p.applyMove(move, slice)
}
const actions = (slice, p = plugin) => p.getLegalMoves(slice).map(m => m.action)
const money = (s) => s.cash.reduce((a, b) => a + b, 0) + s.treasury - s.bank.out + s.bank.in

describe('1906 Commercial: setting up', () => {
  it('gives two players $600 each, deals 24 green cards round, and leaves the rest of the pack on the board', () => {
    const s = commercial.opening
    expect(s.cash).toEqual([600, 600])
    expect(s.dealt.map(d => d.length)).toEqual([12, 12])
    // 22 lots, 6 franchises and the Broker's License: 29 cards.
    expect(s.pack).toHaveLength(5)
  })

  it('a player buys his dealt cards at the sale price into the Treasury, and returns the rest to the pack', () => {
    let s = commercial.opening
    const seat = s.toMove
    const card = s.dealt[seat][0]
    s = apply(s, { action: actions(s).find(a => a.startsWith('buy')) })
    expect(s.owners[card]).toBe(seat)
    expect(s.treasury).toBeGreaterThan(0)
    s = apply(s, { action: 'done buying' })
    expect(s.pack).toHaveLength(5 + 11)
  })
})

describe('1906 Commercial: lots and auctions (Rule 7)', () => {
  it('the lander has the first option at the highest price bid', () => {
    let s = playing({ positions: [1, MOTHER_EARTH] })
    s = apply(s, { action: 'throw', dice: [1, 1] })
    // Lonely Lane is for sale at $25; B bids $30, and A may take it at $30.
    expect(s.toMove).toBe(B)
    s = apply(s, { action: 'bid 30' })
    expect(s.toMove).toBe(A)
    expect(actions(s)).toEqual(['buy for $30', 'decline'])
    const bought = apply(s, { action: 'buy for $30' })
    expect(bought.owners[LONELY_LANE]).toBe(A)
    expect(bought.cash[A]).toBe(570)
  })

  it('if the lander declines, the highest bidder must take it, and the lander pays him the land rent', () => {
    let s = playing({ positions: [1, MOTHER_EARTH] })
    s = apply(apply(s, { action: 'throw', dice: [1, 1] }), { action: 'bid 30' })
    s = apply(s, { action: 'decline' })
    expect(s.owners[LONELY_LANE]).toBe(B)
    expect(s.cash).toEqual([598, 572])
    expect(s.toMove).toBe(B)
  })

  it('if nobody buys, the lander pays the land rent into the Treasury', () => {
    let s = playing({ positions: [1, MOTHER_EARTH] })
    s = apply(apply(apply(s, { action: 'throw', dice: [1, 1] }), { action: 'no bid' }), { action: 'decline' })
    expect(s.owners[LONELY_LANE]).toBeUndefined()
    expect(s.cash[A]).toBe(598)
    expect(s.treasury).toBe(2)
  })

  it('land rent doubles once every lot of a section has a house, and each house adds $10', () => {
    const owners = { [PIKE]: B, [FARM]: B, [RUBBVILLE]: B }
    const houses = { [PIKE]: { owner: B, count: 1 }, [FARM]: { owner: B, count: 1 }, [RUBBVILLE]: { owner: B, count: 1 } }
    const s = apply(playing({ owners, houses }), { action: 'throw', dice: [4, 2] })
    // The Pike's land rent of $4, doubled, and one house.
    expect(s.cash).toEqual([582, 618])
    const partial = apply(playing({ owners, houses: { [PIKE]: { owner: B, count: 1 } } }), { action: 'throw', dice: [4, 2] })
    expect(partial.cash[B]).toBe(614)
  })

  it('a player builds on his own lots, three to a lot at most', () => {
    let s = playing({ owners: { [PIKE]: A } })
    for (let i = 0; i < 3; i++) s = apply(s, { action: 'build on The Pike' })
    expect(s.houses[PIKE]).toEqual({ owner: A, count: 3 })
    expect(s.cash[A]).toBe(300)
    expect(actions(s)).not.toContain('build on The Pike')
  })

  it('taxes on the Absolute Necessities double once ten houses are on the board', () => {
    const houses = Object.fromEntries([11, 12, 14, 16, 18].map(p => [p, { owner: B, count: 2 }]))
    const s = apply(playing({ houses }), { action: 'throw', dice: [1, 1] })
    // FUEL, the second space: $20 instead of $10, and the throw passes no wages.
    expect(s.cash[A]).toBe(580)
  })
})

describe('1906 Commercial: franchises (Rule 9)', () => {
  it('a railroad monopoly charges by how many railroads one player owns', () => {
    const two = apply(playing({ owners: { [ROYAL_RUSHER]: B, [SHOOTING_STAR]: B } }), { action: 'throw', dice: [3, 2] })
    expect(two.cash[B]).toBe(610)
    const four = apply(playing({ owners: { [ROYAL_RUSHER]: B, [SHOOTING_STAR]: B, [GEE_WHIZ]: B, [PDQ]: B } }), { action: 'throw', dice: [3, 2] })
    expect(four.cash[B]).toBe(650)
  })

  it('a player holding both utilities has the Municipal Cinch, $25', () => {
    const s = apply(playing({ positions: [11, MOTHER_EARTH], owners: { [SOAKUM]: B, [SLAMBANG]: B } }), { action: 'throw', dice: [1, 1] })
    expect(s.cash[B]).toBe(625)
  })
})

describe('1906 Commercial: moving (Rules 2, 6, 17)', () => {
  it('between the Chances a player may move either way', () => {
    const s = apply(playing({ positions: [30, MOTHER_EARTH] }), { action: 'throw', dice: [2, 1] })
    expect(actions(s)).toEqual(['move to 33 Madison Square', 'move back to 27 Slambang Trolley'])
  })

  it('a double may use the official pass, jumping the nine spaces between the next two corners', () => {
    const s = apply(playing({ positions: [WALL_STREET, MOTHER_EARTH] }), { action: 'throw', dice: [3, 3] })
    // Two to MOTHER EARTH, the jump to JAIL, and three more.
    expect(actions(s)).toContain('use the pass to 13 Soakum Lighting System')
    const passed = apply(s, { action: 'use the pass to 13 Soakum Lighting System' })
    expect(passed.positions[A]).toBe(SOAKUM)
    expect(passed.wagesTimes[A]).toBe(1)
  })

  it('a trespasser goes to Jail, and comes out on a double, counting from SHELTER', () => {
    let s = apply(playing({ positions: [2, MOTHER_EARTH] }), { action: 'throw', dice: [1, 1] })
    expect(s.positions[A]).toBe(JAIL)
    expect(s.jail[A]).toBe(0)
    // B's turn: to FUEL.
    s = apply(s, { action: 'throw', dice: [1, 1] })
    s = apply(s, { action: 'throw for a double', dice: [2, 2] })
    // SHELTER is the first space counted: four spaces end on Beggarman's Court.
    expect(s.positions[A]).toBe(13)
    expect(s.jail[A]).toBeUndefined()
  })

  it('a player cannot miss more than three turns in Jail', () => {
    const s = playing({ positions: [JAIL, MOTHER_EARTH], jail: { [A]: 3 } })
    expect(actions(s)).toEqual(['pay the $50 fine'])
  })

  it('one who cannot pay goes to the Poor House, and leaves only for a move he can afford', () => {
    let s = apply(playing({ owners: { [PIKE]: B }, cash: [3, 600] }), { action: 'throw', dice: [4, 2] })
    expect(s.poor[A]).toBe(true)
    expect(s.positions[A]).toBe(20)
    // B's turn: to FUEL.
    s = apply(s, { action: 'throw', dice: [1, 1] })
    s = apply(s, { action: 'throw', dice: [1, 2] })
    // GEORGE STREET's rent is $14 and he has nothing: he stays.
    expect(s.positions[A]).toBe(20)
    expect(s.poor[A]).toBe(true)
  })
})

describe('1906 Commercial: Speculation, Luxury, Chance (Rules 8, 11, 13)', () => {
  const brokered = () => playing({ owners: { [SPECULATION]: B }, positions: [2, MOTHER_EARTH] })

  it('a player whose throw would bring him to Speculation may refuse to move', () => {
    const s = apply(brokered(), { action: 'throw', dice: [4, 2] })
    expect(actions(s)).toEqual(['speculate (move to 8 Speculation)', 'refuse to move'])
    expect(apply(s, { action: 'refuse to move' }).positions[A]).toBe(2)
  })

  it('a speculator pays the ante to the Broker, wins by the table and pays him a tenth', () => {
    const s = apply(apply(brokered(), { action: 'throw', dice: [4, 2] }), { action: 'speculate (move to 8 Speculation)', throws: [[6, 2]] })
    // Ante $10, an 8 wins $60, and $6 to the Broker.
    expect(s.cash).toEqual([600 - 10 + 60 - 6, 616])
  })

  it('a Broker who speculates pays his ante and share to himself', () => {
    const own = playing({ owners: { [SPECULATION]: A }, positions: [2, MOTHER_EARTH] })
    const s = apply(apply(own, { action: 'throw', dice: [4, 2] }), { action: 'speculate (move to 8 Speculation)', throws: [[6, 2]] })
    expect(s.cash[A]).toBe(660)
  })

  it('with nobody buying the License, the speculator plays and the ante goes to the bank', () => {
    let s = apply(playing({ positions: [2, MOTHER_EARTH] }), { action: 'throw', dice: [4, 2] })
    s = apply(apply(s, { action: 'speculate (move to 8 Speculation)' }), { action: 'no bid' })
    s = apply(s, { action: 'decline', throws: [[6, 2]] })
    expect(s.owners[SPECULATION]).toBeUndefined()
    expect(s.cash[A]).toBe(600 - 10 + 60 - 6)
    expect(s.toMove).toBe(B)
  })

  it('a 3 or 4 is a skin game: the Broker goes to Jail and the License to the pack', () => {
    const s = apply(apply(brokered(), { action: 'throw', dice: [4, 2] }), { action: 'speculate (move to 8 Speculation)', throws: [[1, 3]] })
    expect(s.positions[B]).toBe(JAIL)
    expect(s.owners[SPECULATION]).toBeUndefined()
    expect(s.pack).toContain(SPECULATION)
  })

  it('a player who does not buy the Luxury moves backward from where he stood', () => {
    const s = apply(playing({ positions: [MADISON, MOTHER_EARTH] }), { action: 'throw', dice: [4, 2] })
    expect(actions(s)).toContain('buy a luxury (move to 39 Luxury)')
    const back = apply(s, { action: 'decline the luxury: back to 27 Slambang Trolley' })
    expect(back.positions[A]).toBe(SLAMBANG)
    const bought = apply(s, { action: 'buy a luxury (move to 39 Luxury)' })
    expect(bought.positions[A]).toBe(LUXURY)
    expect(bought.luxuries[A]).toBe(1)
    expect(bought.cash[A]).toBe(525)
  })

  it('a Chance card is followed: sent to Wall Street free, or another throw backward', () => {
    const start = playing({ positions: [17, MOTHER_EARTH], owners: { [WALL_STREET]: B } })
    const senate = apply(start, { action: 'throw', dice: [3, 2], card: 3 })
    expect(senate.positions[A]).toBe(WALL_STREET)
    expect(senate.cash).toEqual([600, 600])
    const fly = apply(start, { action: 'throw', dice: [3, 2], card: 4, throws: [[2, 1]] })
    expect(fly.positions[A]).toBe(19)
  })
})

describe('1906 Commercial: the end (Rule 19)', () => {
  it('ends when one player has received his wages five times; every card and house counts 100', () => {
    const s = apply(playing({ positions: [38, MOTHER_EARTH], wagesTimes: [4, 0], owners: { [PIKE]: A }, houses: { [PIKE]: { owner: A, count: 1 } } }), { action: 'throw', dice: [1, 1] })
    expect(s.wagesTimes[A]).toBe(5)
    // A: $700 + a card + a house; B: $600.
    expect(plugin.checkWin(s)).toBe(A)
    expect(plugin.checkWin({ ...s, cash: [100, 1200] })).toBe(B)
  })

  it('plays to the end with no money made or lost, in every variant, AI against AI', () => {
    for (const variant of ['1906-commercial', 'monarch-of-the-world', 'single-tax']) {
      for (const seed of [1, 2, 3]) {
        const { game, plugin: p } = load(variant, seed)
        const opening = money(game.getState().slice)
        let plies = 0
        for (; plies < 2000 && game.checkWin() === null; plies++) {
          const s = game.getState().slice
          game.applyMove(p.policy(s, s.toMove, game.getLegalMoves(), { random: () => 0.5 }))
          expect(money(game.getState().slice)).toBe(opening)
        }
        expect(game.checkWin()).not.toBeNull()
      }
    }
  })
})

describe('The Monarch of the World', () => {
  const { opening } = load('monarch-of-the-world')
  it('gives the landlord every lot and the others every other card, $100 each, and the landlord no wages', () => {
    const held = (seat) => Object.values(opening.owners).filter(o => o === seat).length
    expect(held(0)).toBe(22)
    expect(held(1)).toBe(7)
    expect(opening.cash).toEqual([100, 100])
    expect(opening.phase).toBe('play')
    const { plugin: p } = load('monarch-of-the-world')
    const s = apply({ ...opening, toMove: 0, turnOf: 0, positions: [38, 38] }, { action: 'throw', dice: [1, 2] }, p)
    expect(s.wagesTimes[0]).toBe(0)
    expect(s.cash[0]).toBe(100)
  })
})

describe('The Single Tax', () => {
  const { plugin: p } = singleTax
  const voted = (more = {}) => {
    let s = playing({ from: singleTax, treasury: 300, ...more })
    s = apply(s, { action: 'vote for the Single Tax' }, p)
    expect(s.single).toBeNull()
    return apply({ ...s, toMove: B, turnOf: B }, { action: 'vote for the Single Tax' }, p)
  }

  it('starts on a vote of two players, with an empty Treasury', () => {
    const s = voted()
    expect(s.single).not.toBeNull()
    expect(s.treasury).toBe(0)
  })

  it('takes no tax on the Absolute Necessities, and pays land rent into the Treasury', () => {
    const fuel = apply({ ...voted(), toMove: A }, { action: 'throw', dice: [1, 1] }, p)
    expect(fuel.cash[A]).toBe(600)
    const pike = apply({ ...voted({ owners: { [PIKE]: B } }), toMove: A }, { action: 'throw', dice: [4, 2] }, p)
    expect(pike.cash[B]).toBe(600)
    expect(pike.treasury).toBe(4)
    expect(actions(pike, p)).toEqual(['build here', 'end turn'])
  })

  it('each $50 of rents and fines buys the next franchise, paying its holder, then the colleges, then wages', () => {
    let s = { ...voted({ owners: { [SOAKUM]: B } }), toMove: A, positions: [JAIL, MOTHER_EARTH], jail: { [A]: 0 } }
    s = apply(s, { action: 'pay the $50 fine' }, p)
    expect(s.single.public).toEqual([SOAKUM])
    expect(s.cash[B]).toBe(650)
    expect(s.owners[SOAKUM]).toBeUndefined()
    // The rest of the sequence, then two rises in wages.
    // Out of Jail (counting from SHELTER) to BOOMTOWN, whose rent tops the fund up.
    s = { ...s, single: { ...s.single, fund: 445 }, treasury: 445 }
    s = apply(apply(s, { action: 'throw', dice: [1, 1] }, p), { action: 'move to 11 Boomtown' }, p)
    expect(s.single.public).toEqual([SOAKUM, SLAMBANG, PDQ, GEE_WHIZ, SHOOTING_STAR, ROYAL_RUSHER])
    expect(s.single.colleges).toEqual([BLUEBLOOD, HOGG])
    expect(s.wages).toBe(120)
  })

  it('only rents, fines and bids count towards the purchases: a card sold does not', () => {
    let s = { ...voted(), toMove: A, positions: [11, MOTHER_EARTH] }
    s = apply(apply(apply(s, { action: 'throw', dice: [1, 1] }, p), { action: 'no bid' }, p), { action: 'buy for $50' }, p)
    expect(s.owners[SOAKUM]).toBe(A)
    expect(s.treasury).toBe(50)
    expect(s.single.public).toEqual([])
  })

  it('a bid against a builder is for something: it starts above nothing', () => {
    let s = { ...voted(), toMove: A }
    s = apply(s, { action: 'build on The Pike' }, p)
    expect(s.toMove).toBe(B)
    expect(actions(s, p)).toEqual(['bid 5', 'bid 10', 'bid 25', 'bid 50', 'no bid'])
    s = apply(apply(s, { action: 'no bid' }, p), { action: 'build for $0' }, p)
    expect(s.houses[PIKE]).toEqual({ owner: A, count: 1 })
    expect(s.toMove).toBe(A)
  })

  it('a college annuls the Jail penalty; four Education cards make a Professor', () => {
    let s = { ...voted(), toMove: A, positions: [28, MOTHER_EARTH], education: [3, 0] }
    s.single = { ...s.single, colleges: [BLUEBLOOD] }
    s = apply(apply(s, { action: 'throw', dice: [1, 1] }, p), { action: 'move to 30 No Trespassing' }, p)
    expect(s.positions[A]).toBe(BLUEBLOOD)
    expect(s.jail[A]).toBeUndefined()
    expect(s.professors[A]).toBe(1)
    expect(s.education[A]).toBe(0)
  })

  it('a player who cannot afford his move goes to a Natural Opportunity, collects its wages and moves out from its corner', () => {
    let s = { ...voted({ owners: {}, cash: [0, 600] }), toMove: A, positions: [1, MOTHER_EARTH] }
    s.houses = { [3]: { owner: B, count: 1 } }
    s = apply(s, { action: 'throw', dice: [1, 1] }, p)
    expect(actions(s, p)).toEqual(['go to Timberland', 'go to Farmlands', 'go to Coal Mines', 'go to Oil Fields'])
    s = apply(s, { action: 'go to Coal Mines' }, p)
    s = { ...s, toMove: A, turnOf: A }
    s = apply(s, { action: 'throw', dice: [1, 2] }, p)
    // $80 wages, $50 rent, and three spaces on from CENTRAL PARK.
    expect(s.positions[A]).toBe(23)
    expect(s.cash[A]).toBe(80 - 50 - 14)
  })
})

describe('Houses on the board', () => {
  const gallery = JSON.parse(readFileSync(join(ROOT, 'pieces', 'gallery-index.json'), 'utf8'))
  const content = JSON.parse(readFileSync(join(ROOT, 'data', 'landlords-game-boards.json'), 'utf8'))
  const houses = { [PIKE]: { owner: B, count: 2 }, [FARM]: { owner: A, count: 1 } }

  it('are written with the position and read back from it', () => {
    const setup = boardToSetup({ ...playing({ houses }), board: [] }, { type: 'track' }, {}, { plugin })
    expect(setup).toBe('pos-40:p0,pos-40:p1,pos-6:h1x2,pos-7:h0x1')
    const resolved = resolveFromDisk('landlords-game', '1906-commercial')
    const game = createGameForFamily('landlords-game', {
      variant: '1906-commercial', rngSeed: 1,
      definition: definitionFromResolved('landlords-game', '1906-commercial', { ...resolved, setup }, {}, { position: setup }),
    })
    expect(game.getState().slice.positions).toEqual([MOTHER_EARTH, MOTHER_EARTH])
    expect(plugin.trackHoldings(game.getState().slice)).toEqual(expect.arrayContaining([{ pos: PIKE, seat: B, count: 2 }, { pos: FARM, seat: A, count: 1 }]))
  })

  it('are drawn on their lots in their owner\'s colour', () => {
    const game = createGameForFamily('landlords-game', { variant: '1906-commercial', rngSeed: 1 })
    const state = game.getState()
    const svg = renderStateAsSvg('landlords-game', { ...state, slice: { ...playing({ houses }) } }, { variant: '1906-commercial', gallery, content })
    expect(svg.match(/mce-player-tokens\/h1\.svg/g)).toHaveLength(2)
    expect(svg.match(/mce-player-tokens\/h0\.svg/g)).toHaveLength(1)
  })
})
