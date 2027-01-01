import { readFileSync } from 'fs'
import { join } from 'path'
import { createTableauPluginFor } from '../index.js'
import { countCards, scoreDeal } from '../src/mechanics/calling.js'
import { createGameForFamily, createAI } from '../../../play/index.js'
import { parseFrontmatter } from '../../../schema/src/parse-frontmatter.js'
import '../../../play/src/bootstrap-plugins.js'
import '../../../play/test-helpers/setup-rules-reader.js'

// Königrufen (engine#239), held to its rules page: the bidding and forehand's
// "Mein Spiel", calling a King, the talon in halves, the duties of the play,
// the negative and colour contracts, Trischaken, bonuses, Kontra and the
// settlement between the sides. The config is the game's own frontmatter.

const RULES_ROOT = process.env.MODDABLE_RULES_DIR || join(process.cwd(), '..', 'moddable-rules', 'games')
const source = readFileSync(join(RULES_ROOT, 'tarot-78', 'content', 'games', 'konigrufen', 'standard.md'), 'utf8')
const parsed = parseFrontmatter(source)
const CONFIG = (parsed.meta || parsed).engine.plugins['tarot-78']
const DECK = { type: 'tarot-78', pips: { red: [1, 2, 3, 4], black: [7, 8, 9, 10] } }

const plugin = createTableauPluginFor('tarot-78')(CONFIG, {
  definition: { players: ['a', 'b', 'c', 'd'], components: { deck: DECK } },
})
const turn = (i) => ({ __players: { currentIndex: i } })
const contract = (name) => CONFIG.contracts.findIndex(k => k.name === name)
const start = (seed) => createGameForFamily('tarot-78', { variant: 'konigrufen', rngSeed: seed }).getState().slice
const moves = (slice, seat = slice.next) => plugin.getLegalMoves(slice, turn(seat))
const act = (slice, move, seat = slice.next) => plugin.applyMove(move, slice, turn(seat))
const CTX = { config: CONFIG, seats: 4, card: plugin.cardOf, deck: [] }

// All the cards a slice holds, wherever they are.
const everyCard = (s) => [
  ...s.hands.flat(), ...s.talon, ...s.discarded, ...s.toDefence,
  ...s.trick.map(p => p.card), ...s.tricks.flatMap(t => [...t.plays.map(p => p.card), ...t.extra]),
]

// A slice in the play of `name`, with the hands given (forehand is seat 0).
function inPlay(name, hands, extra = {}) {
  const base = start(1)
  return {
    ...base, dealer: 3, forehand: 0, hands, talon: [], phase: 'play', declarer: 0, partner: -1,
    contract: contract(name), called: null, kingWhere: 'none', trick: [], tricks: [], trickNo: 0, next: 0,
    announcements: [], gameLevel: 0, ...extra,
  }
}

describe('Königrufen', () => {
  test('twelve cards each and six to the talon from a 54-card pack worth 70 points', () => {
    const slice = start(3)
    expect(slice.hands.map(h => h.length)).toEqual([12, 12, 12, 12])
    expect(slice.talon).toHaveLength(6)
    expect(new Set(everyCard(slice)).size).toBe(54)
    // "The pack holds 70 points", counted in threes less two.
    const s = { value: (id) => (['excuse', 'trumps_21', 'trumps_1'].includes(id) ? 5 : ({ K: 5, Q: 4, C: 3, J: 2 })[plugin.cardOf(id).rank] || 1) }
    expect(countCards(everyCard(slice), s)).toBe(70)
    // Two cards left over count one less than their total.
    expect(countCards(['spades_K', 'hearts_Q'], s)).toBe(8)
  })

  test('forehand speaks first and may say Mein Spiel; the forehand-only contracts are never bid', () => {
    const slice = start(5)
    expect(slice.next).toBe(slice.forehand)
    const offered = moves(slice)
    expect(offered.some(m => m.action === 'mein')).toBe(true)
    expect(offered.some(m => m.action === 'pass')).toBe(false)
    const names = offered.filter(m => m.action === 'bid').map(m => m.value)
    expect(names).not.toContain('Rufer')
    expect(names).not.toContain('Trischaken')
    expect(names).not.toContain('Sechserdreier')
    expect(names).toContain('Solodreier')
  })

  test('a seat with priority may hold the contract standing; a later seat must bid higher', () => {
    let slice = start(5)
    const f = slice.forehand
    slice = act(slice, { action: 'mein', value: 'Mein Spiel' })
    slice = act(slice, { action: 'bid', value: 'Solo', contract: contract('Solo') })
    // The seat after the Solo bidder has less priority: Solo is not offered.
    expect(moves(slice).filter(m => m.action === 'bid').map(m => m.value)).not.toContain('Solo')
    slice = act(slice, { action: 'pass' })
    slice = act(slice, { action: 'pass' })
    expect(slice.next).toBe(f)
    // Forehand has priority over everyone, so may hold Solo.
    expect(moves(slice).filter(m => m.action === 'bid').map(m => m.value)).toContain('Solo')
  })

  test('Mein Spiel and three passes: forehand names any contract, the forehand-only ones included', () => {
    let slice = start(5)
    const f = slice.forehand
    slice = act(slice, { action: 'mein', value: 'Mein Spiel' })
    for (let i = 0; i < 3; i++) slice = act(slice, { action: 'pass' })
    expect(slice.phase).toBe('name')
    expect(slice.next).toBe(f)
    const named = moves(slice).map(m => m.value)
    expect(named).toEqual(expect.arrayContaining(['Rufer', 'Trischaken', 'Sechserdreier', 'Solodreier']))
  })

  test('Rufer: the called King\'s holder is a partner nobody else knows of; the talon is shown in two halves', () => {
    let slice = start(5)
    slice = act(slice, { action: 'mein', value: 'Mein Spiel' })
    for (let i = 0; i < 3; i++) slice = act(slice, { action: 'pass' })
    slice = act(slice, moves(slice).find(m => m.value === 'Rufer'))
    expect(slice.phase).toBe('call')
    const declarer = slice.declarer
    const suit = ['spades', 'hearts', 'diamonds', 'clubs'].find(x => slice.hands.some((h, i) => i !== declarer && h.includes(`${x}_K`)))
    const holder = slice.hands.findIndex(h => h.includes(`${suit}_K`))
    slice = act(slice, { action: 'call', suit })
    expect(slice.partner).toBe(holder)
    const outsider = [0, 1, 2, 3].find(i => i !== declarer && i !== holder)
    expect(plugin.projectForSeat(slice, outsider).partner).toBeNull()
    expect(plugin.projectForSeat(slice, holder).partner).toBe(holder)
    expect(slice.phase).toBe('talon')
    expect(slice.halves.map(h => h.length)).toEqual([3, 3])
    const [first, second] = slice.halves
    slice = act(slice, { action: 'half', value: 1, cards: first })
    expect(slice.hands[declarer]).toEqual(expect.arrayContaining(first))
    expect(slice.toDefence).toEqual(second)
    // Three laid away: never a King or a Trull card.
    expect(slice.phase).toBe('discard')
    const may = moves(slice).map(m => m.cards[0])
    expect(may.some(id => id.endsWith('_K') || ['excuse', 'trumps_21', 'trumps_1'].includes(id))).toBe(false)
    for (let i = 0; i < 3; i++) slice = act(slice, moves(slice)[0])
    expect(slice.discarded).toHaveLength(3)
    expect(slice.hands[declarer]).toHaveLength(12)
    expect(slice.phase).toBe('announce')
    expect(new Set(everyCard(slice)).size).toBe(54)
  })

  test('the play: follow suit, else play a tarock; the Sküs is the highest tarock', () => {
    const slice = inPlay('Solodreier', [
      ['hearts_K', 'trumps_5'],
      ['hearts_A', 'trumps_6'],
      ['spades_7', 'trumps_20'],
      ['clubs_8', 'excuse'],
    ])
    let s = act(slice, { action: 'play', cards: ['hearts_K'] }, 0)
    expect(moves(s, 1).map(m => m.cards[0])).toEqual(['hearts_A'])
    s = act(s, { action: 'play', cards: ['hearts_A'] }, 1)
    expect(moves(s, 2).map(m => m.cards[0])).toEqual(['trumps_20'])
    s = act(s, { action: 'play', cards: ['trumps_20'] }, 2)
    s = act(s, { action: 'play', cards: ['excuse'] }, 3)
    expect(s.tricks[0].winner).toBe(3)
  })

  test('colour contracts: tarocks win only a tarock lead, and are not led while anything else is held', () => {
    const slice = inPlay('Farbensolo', [
      ['hearts_Q', 'trumps_5'],
      ['hearts_A', 'trumps_6'],
      ['spades_7', 'trumps_20'],
      ['clubs_8', 'trumps_9'],
    ])
    expect(moves(slice, 0).map(m => m.cards[0])).toEqual(['hearts_Q'])
    let s = act(slice, { action: 'play', cards: ['hearts_Q'] }, 0)
    s = act(s, { action: 'play', cards: ['hearts_A'] }, 1)
    s = act(s, { action: 'play', cards: ['trumps_20'] }, 2)
    s = act(s, { action: 'play', cards: ['trumps_9'] }, 3)
    expect(s.tricks[0].winner).toBe(0)
  })

  test('negative contracts: beat the trick if able, and the Pagat only as the last tarock', () => {
    const slice = inPlay('Bettel', [
      ['hearts_3', 'trumps_8'],
      ['hearts_4', 'hearts_K'],
      ['trumps_1', 'trumps_7', 'spades_7'],
      ['clubs_8', 'excuse'],
    ])
    let s = act(slice, { action: 'play', cards: ['hearts_3'] }, 0)
    // The 4 does not beat the 3 (red pips run 1 high to 4 low); the King does.
    expect(moves(s, 1).map(m => m.cards[0])).toEqual(['hearts_K'])
    s = act(s, { action: 'play', cards: ['hearts_K'] }, 1)
    // Out of hearts: a tarock, and not the Pagat while another is held.
    expect(moves(s, 2).map(m => m.cards[0])).toEqual(['trumps_7'])
  })

  test('an announced bird is kept for its trick and played there', () => {
    const hands = [
      ['trumps_1', 'trumps_9', 'hearts_K'],
      ['hearts_A', 'trumps_2', 'spades_7'],
      ['hearts_2', 'trumps_3', 'spades_8'],
      ['hearts_3', 'trumps_4', 'spades_9'],
    ]
    const pagat = CONFIG.bonuses.findIndex(b => b.name === 'Pagat ultimo')
    const slice = inPlay('Solodreier', hands, { announcements: [{ bonus: pagat, seat: 0, declarers: true, level: 0 }] })
    expect(moves(slice, 0).map(m => m.cards[0])).not.toContain('trumps_1')
    const last = inPlay('Solodreier', hands.map(h => h.slice(0, 1)), {
      announcements: [{ bonus: pagat, seat: 0, declarers: true, level: 0 }],
      tricks: [{ plays: [], winner: 0, extra: [] }, { plays: [], winner: 0, extra: [] }], trickNo: 2,
      hands: [['trumps_1', 'hearts_K'], ['hearts_A', 'spades_7'], ['hearts_2', 'spades_8'], ['hearts_3', 'spades_9']],
    })
    // Two cards left, so the next trick is the second-last: still kept.
    expect(moves(last, 0).map(m => m.cards[0])).toEqual(['hearts_K'])
  })

  test('the open contracts show the declarer\'s hand to every seat during the play', () => {
    const hands = [['hearts_3', 'trumps_8'], ['hearts_2', 'hearts_K'], ['trumps_1', 'spades_7'], ['clubs_8', 'excuse']]
    const open = inPlay('Bettel ouvert', hands)
    const closed = inPlay('Bettel', hands)
    expect(plugin.projectForSeat(open, 2).hands[0]).toEqual(hands[0])
    expect(plugin.projectForSeat(closed, 2).hands[0]).toEqual([null, null])
  })

  test('Trischaken: the talon joins the first six tricks one card at a time', () => {
    let slice = start(9)
    slice = act(slice, { action: 'mein', value: 'Mein Spiel' })
    for (let i = 0; i < 3; i++) slice = act(slice, { action: 'pass' })
    slice = act(slice, moves(slice).find(m => m.value === 'Trischaken'))
    expect(slice.phase).toBe('play')
    expect(slice.next).toBe(slice.forehand)
    const talon = [...slice.talon]
    while (slice.trickNo < 7) slice = act(slice, moves(slice)[0])
    expect(slice.tricks.slice(0, 6).map(t => t.extra[0])).toEqual(talon)
    expect(slice.tricks[6].extra).toEqual([])
  })

  test('Solo: the talon lies unseen where it is, and counts for the declarer only when the called King is in it', () => {
    let slice = start(4)
    const f = slice.forehand
    slice = act(slice, { action: 'bid', value: 'Solo', contract: contract('Solo') })
    for (let i = 0; i < 3; i++) slice = act(slice, { action: 'pass' })
    expect(slice.declarer).toBe(f)
    const inTalon = ['spades', 'hearts', 'diamonds', 'clubs'].find(x => slice.talon.includes(`${x}_K`))
    const away = ['spades', 'hearts', 'diamonds', 'clubs'].find(x => slice.hands.some((h, i) => i !== f && h.includes(`${x}_K`)))
    expect(inTalon && away).toBeTruthy()
    const alone = act(slice, { action: 'call', suit: inTalon })
    const paired = act(slice, { action: 'call', suit: away })
    expect(alone.kingWhere).toBe('talon')
    expect(paired.kingWhere).toBe('partner')
    // What a defender sees is the same either way: six cards face down.
    const outsider = [0, 1, 2, 3].find(i => i !== f && i !== paired.partner)
    const seen = (s) => { const v = plugin.projectForSeat(s, outsider); return [v.talon, v.toDefence, v.partner, v.kingWhere] }
    expect(seen(alone)).toEqual(seen(paired))
    expect(seen(alone)[0]).toEqual(Array(6).fill(null))
    // At the count the talon's points go to the declarer only when the King was in it.
    // One trick to each side, so that neither makes a Valat.
    const trick = (n, winner) => ({ plays: [0, 1, 2, 3].map(seat => ({ seat, card: alone.hands[seat][n] })), winner, extra: [] })
    const tricks = [trick(0, f), trick(1, (f + 1) % 4)]
    const worth = (s) => scoreDeal({ ...s, partner: -1, tricks }, CTX).points
    const value = { value: (id) => (['excuse', 'trumps_21', 'trumps_1'].includes(id) ? 5 : ({ K: 5, Q: 4, C: 3, J: 2 })[plugin.cardOf(id).rank] || 1) }
    const mine = tricks[0].plays.map(p => p.card)
    expect(worth(alone)).toBe(countCards([...mine, ...alone.talon], value))
    expect(worth(paired)).toBe(countCards(mine, value))
  })

  test('settlement: two against two pays one each; one against three pays three times; Kontra doubles', () => {
    const k = contract('Solodreier')
    const s = { ...inPlay('Solodreier', [[], [], [], []]), declarer: 1, partner: -1 }
    // The declarer takes every trick: 70 points, a Valat.
    const tricks = []
    const pack = start(2)
    const cards = everyCard(pack)
    for (let t = 0; t < 12; t++) tricks.push({ plays: cards.slice(t * 4, t * 4 + 4).map((card, i) => ({ seat: i, card })), winner: 1, extra: [] })
    const scored = scoreDeal({ ...s, tricks, toDefence: cards.slice(48) }, CTX)
    expect(scored.won).toBe(true)
    expect(scored.points).toBe(70)
    // One against three: the game's value from each of three.
    const game = CONFIG.contracts[k].value
    expect(scored.scores.reduce((a, b) => a + b, 0)).toBe(0)
    const valat = scored.bonuses.find(b => b.name === 'Valat')
    expect(valat.amount).toBe(4 * game * 2)
    const doubled = scoreDeal({ ...s, tricks, toDefence: cards.slice(48), gameLevel: 1 }, CTX)
    expect(doubled.amount).toBe(2 * scored.amount)
    // Two against two: each pays one.
    const pair = scoreDeal({ ...s, partner: 3, tricks, toDefence: cards.slice(48) }, CTX)
    expect(pair.scores[0]).toBe(-pair.scores[1])
    expect(pair.scores[1]).toBe(pair.scores[3])
    expect(scored.scores[1]).toBe(-3 * scored.scores[0])
  })

  test('four policy seats play four deals; 54 cards always, and the scores total zero', () => {
    const game = createGameForFamily('tarot-78', { variant: 'konigrufen', rngSeed: 7 })
    const ai = createAI('tarot-78', 'konigrufen', { difficulty: 'medium' })
    let result = null
    for (let ply = 0; ply < 5000 && (result?.winner === undefined || result?.winner === null); ply++) {
      result = game.applyMove(ai.pickMove(game.getState().slice, game.getState().players.currentIndex))
      expect(result.ok).toBe(true)
      const slice = game.getState().slice
      if (slice.phase !== 'over') expect(new Set(everyCard(slice)).size).toBe(54)
    }
    const slice = game.getState().slice
    expect(slice.played).toBe(4)
    expect(slice.scores.reduce((a, b) => a + b, 0)).toBe(0)
  })
})

describe('Königrufen: the policy bids a strong hand', () => {
  // Seven tarocks with the Sküs, a King and a Queen: worth 21 by the policy's
  // own count. It had bid alone only on a hand worth 48, ten tarocks with the
  // whole trull, so it all but never declared and could at best share the top
  // score with the defenders beside it.
  test('a seat after forehand holding seven tarocks bids a contract alone', () => {
    let slice = start(5)
    slice = act(slice, { action: 'mein', value: 'Mein Spiel' })
    const seat = slice.next
    const hand = ['excuse', 'trumps_21', 'trumps_18', 'trumps_12', 'trumps_9', 'trumps_6', 'trumps_3', 'hearts_K', 'spades_Q', 'clubs_7', 'clubs_8', 'diamonds_A']
    slice = { ...slice, hands: slice.hands.map((h, i) => (i === seat ? hand : h)) }
    const chosen = plugin.policy(plugin.projectForSeat(slice, seat), seat, moves(slice, seat), { difficulty: 'easy' })
    expect(chosen.action).toBe('bid')
  })
})
