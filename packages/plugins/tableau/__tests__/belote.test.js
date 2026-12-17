import { createTableauPluginFor } from '../index.js'
import { declarationsOf, scoreDeal, playable } from '../src/mechanics/trump-points.js'
import { createGameForFamily, createAI } from '../../../play/index.js'
import '../../../play/src/bootstrap-plugins.js'
import '../../../play/test-helpers/setup-rules-reader.js'

// Belote (engine#239), held to its rules page: the turned card taken for
// trumps or another suit named, the rest dealt after the bidding, ranks and
// values that change in trumps, trumping and overtrumping, declarations, and
// the taker's side needing at least as many points as the other.

const turn = (i) => ({ __players: { currentIndex: i } })
const BELOTE = {
  game: 'trump-points',
  rankOrder: [7, 8, 9, 'J', 'Q', 'K', 10, 'A'],
  trumpOrder: [7, 8, 'Q', 'K', 10, 'A', 9, 'J'],
  values: { A: 11, 10: 10, K: 4, Q: 3, J: 2 },
  trumpValues: { J: 20, 9: 14, A: 11, 10: 10, K: 4, Q: 3 },
  lastTrick: 10, capot: 100, dealBefore: [3, 2], dealAfter: { taker: 2, others: 3 },
  partnerships: [[0, 2], [1, 3]],
  declarations: {
    sequenceOrder: [7, 8, 9, 10, 'J', 'Q', 'K', 'A'],
    sequences: { 3: 20, 4: 50, 5: 100 },
    squares: { J: 200, 9: 150, A: 100, 10: 100, K: 100, Q: 100 },
    royal: 20,
  },
  target: 1000,
}
const definition = { players: ['a', 'b', 'c', 'd'], components: { deck: { type: 'standard-52', subset: [7, 8, 9, 10, 'J', 'Q', 'K', 'A'] } } }
const plugin = createTableauPluginFor('french-32')(BELOTE, { definition })
const ctx = { config: BELOTE, names: definition.players, seats: 4, card: (id) => plugin.cardOf(id) }
const S = {
  plain: new Map(BELOTE.rankOrder.map((r, i) => [String(r), i])),
  trumpOrder: new Map(BELOTE.trumpOrder.map((r, i) => [String(r), i])),
  values: new Map(Object.entries(BELOTE.values)),
  trumpValues: new Map(Object.entries(BELOTE.trumpValues)),
  lastTrick: 10, capot: 100,
  teams: [[0, 2], [1, 3]],
  sideOf: (seat) => seat % 2,
  declarations: {
    sequenceOrder: new Map(BELOTE.declarations.sequenceOrder.map((r, i) => [String(r), i])),
    sequences: [[5, 100], [4, 50], [3, 20]],
    squares: new Map(Object.entries(BELOTE.declarations.squares)),
    royal: 20,
  },
}
const ALL = ['hearts', 'clubs', 'spades', 'diamonds'].flatMap(suit => [7, 8, 9, 10, 'J', 'Q', 'K', 'A'].map(r => `${suit}_${r}`))
const cards = (moves) => moves.map(m => m.cards[0]).sort()

describe('Belote', () => {
  test('five cards each, then a card turned; the taker picks it up and everyone ends with eight', () => {
    const game = createGameForFamily('french-32', { variant: 'belote', rngSeed: 2 })
    const slice = game.getState().slice
    expect(slice.hands.map(h => h.length)).toEqual([5, 5, 5, 5])
    expect(slice.drawPile).toHaveLength(11)
    // The player on the dealer's right bids first.
    expect(game.getState().players.currentIndex).toBe((slice.dealer + 1) % 4)
    const taker = slice.next
    const after = plugin.applyMove({ action: 'take' }, slice, turn(taker))
    expect(after.hands.map(h => h.length)).toEqual([8, 8, 8, 8])
    expect(after.hands[taker]).toContain(slice.upcard)
    expect(after.trump).toBe(plugin.cardOf(slice.upcard).suit)
  })

  test('the second round names another suit; both rounds passed, the next player deals', () => {
    let s = createGameForFamily('french-32', { variant: 'belote', rngSeed: 2 }).getState().slice
    const turned = plugin.cardOf(s.upcard).suit
    for (let k = 0; k < 4; k++) s = plugin.applyMove({ action: 'pass' }, s, turn(s.next))
    expect(s.round).toBe(2)
    const calls = plugin.getLegalMoves(s, turn(s.next)).filter(m => m.action === 'call').map(m => m.value)
    expect(calls).toHaveLength(3)
    expect(calls).not.toContain(turned)
    const dealer = s.dealer
    for (let k = 0; k < 4; k++) s = plugin.applyMove({ action: 'pass' }, s, turn(s.next))
    expect(s.dealer).toBe((dealer + 1) % 4)
    expect(s.round).toBe(1)
  })

  test('on a trump lead a higher trump must be played if held', () => {
    const trick = [{ seat: 0, card: 'hearts_A' }]
    expect(playable(ctx, S, ['hearts_9', 'hearts_K', 'clubs_A'], trick, 1, 'hearts').sort()).toEqual(['hearts_9'])
    expect(playable(ctx, S, ['hearts_K', 'hearts_Q', 'clubs_A'], trick, 1, 'hearts').sort()).toEqual(['hearts_K', 'hearts_Q'])
  })

  test('unable to follow with an opponent winning: trump, overtrumping if able, else a lower trump', () => {
    const led = [{ seat: 0, card: 'clubs_A' }]
    expect(playable(ctx, S, ['hearts_7', 'spades_A'], led, 1, 'hearts')).toEqual(['hearts_7'])
    const trumped = [{ seat: 0, card: 'clubs_7' }, { seat: 1, card: 'hearts_9' }]
    // Seat 2 is seat 0's partner, and seat 0 is not winning: an opponent's 9 of trumps is.
    expect(playable(ctx, S, ['hearts_J', 'hearts_A', 'spades_7'], trumped, 2, 'hearts')).toEqual(['hearts_J'])
    expect(playable(ctx, S, ['hearts_A', 'hearts_K', 'spades_7'], trumped, 2, 'hearts').sort()).toEqual(['hearts_A', 'hearts_K'])
  })

  test('with a partner winning, any card may be played', () => {
    const trick = [{ seat: 0, card: 'clubs_A' }, { seat: 1, card: 'clubs_7' }]
    expect(playable(ctx, S, ['hearts_7', 'spades_A'], trick, 2, 'hearts').sort()).toEqual(['hearts_7', 'spades_A'])
  })

  test('in trumps the Jack and 9 rank highest', () => {
    const s = { ...createGameForFamily('french-32', { variant: 'belote', rngSeed: 2 }).getState().slice }
    const legal = plugin.getLegalMoves({ ...s, phase: 'play', trump: 'hearts', trick: [{ seat: 0, card: 'hearts_A' }], hands: [[], ['hearts_9', 'hearts_10'], [], []] }, turn(1))
    expect(cards(legal)).toEqual(['hearts_9'])
  })

  test('declarations: squares, then runs in what is left; a longer run counts as five', () => {
    const decl = declarationsOf(ctx, S, ['clubs_J', 'hearts_J', 'spades_J', 'diamonds_J', 'clubs_Q', 'clubs_K', 'diamonds_7', 'diamonds_8'], 'hearts')
    expect(decl.map(d => [d.kind, d.value])).toEqual([['square', 200]])
    const run = declarationsOf(ctx, S, ['spades_7', 'spades_8', 'spades_9', 'spades_10', 'spades_J', 'spades_Q', 'clubs_A', 'hearts_K'], 'hearts')
    expect(run.map(d => [d.kind, d.value])).toEqual([['sequence', 100]])
    // Four 8s score nothing.
    expect(declarationsOf(ctx, S, ['clubs_8', 'hearts_8', 'spades_8', 'diamonds_8'], 'hearts')).toEqual([])
  })

  test('a hand holding the King and Queen of trumps scores Belote-Rebelote', () => {
    const s = createGameForFamily('french-32', { variant: 'belote', rngSeed: 2 }).getState().slice
    const rest = ALL.filter(id => !['hearts_K', 'hearts_Q', 'hearts_7'].includes(id))
    const bidding = { ...s, hands: [['hearts_K', 'hearts_Q', ...rest.slice(0, 3)], rest.slice(3, 8), rest.slice(8, 13), rest.slice(13, 18)], upcard: 'hearts_7', drawPile: rest.slice(18), dealer: 3, next: 0 }
    expect(plugin.applyMove({ action: 'take' }, bidding, turn(0)).royal).toBe(0)
    // In clubs it is seat 2 who holds the King and Queen of trumps.
    const clubs = plugin.applyMove({ action: 'call', value: 'clubs' }, { ...bidding, round: 2 }, turn(0))
    expect(clubs.hands[2]).toEqual(expect.arrayContaining(['clubs_K', 'clubs_Q']))
    expect(clubs.royal).toBe(2)
  })

  // A deal of eight tricks in which seat `winner` takes the cards listed.
  const deal = (tricks, patch = {}) => ({
    taken: tricks.map(([winner, ids]) => ({ winner, cards: ids })),
    tricksWon: [0, 1].map(side => tricks.filter(([w]) => w % 2 === side).length),
    trump: 'hearts', taker: 0, dealer: 3, declared: [[], [], [], []], royal: null, ...patch,
  })
  const split = (ids) => Array.from({ length: 8 }, (_, k) => ids.slice(k * 4, k * 4 + 4))

  test('the deal is worth 162; the taker making at least as much as the other side scores its own', () => {
    // Seat 0 (taker) takes the first five tricks; seat 1 the last three.
    const tricks = split(ALL).map((ids, k) => [k < 5 ? 0 : 1, ids])
    const score = scoreDeal(deal(tricks), ctx, S)
    expect(score.cards[0] + score.cards[1]).toBe(162)
    expect(score.made).toBe(score.cards[0] >= score.cards[1])
  })

  test('dedans: a taker with fewer points gives the other side 162 and every declaration', () => {
    const tricks = split(ALL).map((ids, k) => [k < 1 ? 0 : 1, ids])
    const score = scoreDeal(deal(tricks, { royal: 0 }), ctx, S)
    expect(score.made).toBe(false)
    expect(score.delta).toEqual([0, 162 + 20])
  })

  test('capot: every trick to one side scores 252, and the other side loses its declarations but Belote', () => {
    const tricks = split(ALL).map(ids => [1, ids])
    const square = { kind: 'square', value: 100, top: 7, trump: false, cards: [] }
    const score = scoreDeal(deal(tricks, { taker: 1, declared: [[square], [], [], []], royal: 0 }), ctx, S)
    expect(score.cards[1]).toBe(252)
    expect(score.decl).toEqual([0, 0])
    expect(score.royal).toEqual([20, 0])
  })

  test('only the side with the best declaration scores declarations', () => {
    const tricks = split(ALL).map((ids, k) => [k % 2 === 0 ? 0 : 1, ids])
    const tierce = { kind: 'sequence', value: 20, top: 5, trump: false, cards: [] }
    const fifty = { kind: 'sequence', value: 50, top: 4, trump: false, cards: [] }
    const score = scoreDeal(deal(tricks, { declared: [[tierce], [fifty], [tierce], []] }), ctx, S)
    expect(score.decl).toEqual([0, 50])
  })

  test('four policy seats play to 1,000 with every card accounted for in each deal', () => {
    const game = createGameForFamily('french-32', { variant: 'belote', rngSeed: 4 })
    const ai = createAI('french-32', 'belote', { difficulty: 'medium' })
    let result = null
    for (let ply = 0; ply < 20000 && (result?.winner === undefined || result?.winner === null); ply++) {
      result = game.applyMove(ai.pickMove(game.getState().slice, game.getState().players.currentIndex))
      expect(result.ok).toBe(true)
      const slice = game.getState().slice
      if (slice.phase === 'play') expect(slice.hands.flat().length + slice.taken.length * 4 + slice.trick.length).toBe(32)
    }
    expect(Math.max(...game.getState().slice.scores)).toBeGreaterThanOrEqual(1000)
  })
})
