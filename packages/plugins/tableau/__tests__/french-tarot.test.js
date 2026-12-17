import { createTableauPluginFor } from '../index.js'
import { playable, scoreDeal } from '../src/mechanics/taker.js'
import { createGameForFamily, createAI } from '../../../play/index.js'
import '../../../play/src/bootstrap-plugins.js'
import '../../../play/test-helpers/setup-rules-reader.js'

// French Tarot (engine#239), held to its rules page: four contracts and the
// dog, the discard, trumping and overtrumping, the Excuse, targets set by the
// oudlers captured, petit au bout, and scores that always total zero.

const turn = (i) => ({ __players: { currentIndex: i } })
const TAROT = {
  game: 'taker', packet: 3, dog: 6,
  contracts: [
    { name: 'Petite', multiplier: 1, dog: 'exchange' },
    { name: 'Garde', multiplier: 2, dog: 'exchange' },
    { name: 'Garde sans le chien', multiplier: 4, dog: 'taker' },
    { name: 'Garde contre le chien', multiplier: 6, dog: 'defence' },
  ],
  oudlers: ['trumps_1', 'trumps_21', 'excuse'],
  targets: { 3: 36, 2: 41, 1: 51, 0: 56 },
  cardPoints: { oudler: 4.5, K: 4.5, Q: 3.5, C: 2.5, J: 1.5, other: 0.5 },
  base: 25, petitAuBout: 10,
  handfuls: { 10: 20, 13: 30, 15: 40 },
  slam: { announced: 400, failed: -200, unannounced: 200 },
  petitSec: true, deals: 4,
}
const plugin = createTableauPluginFor('tarot-78')(TAROT, {
  definition: { players: ['a', 'b', 'c', 'd'], components: { deck: { type: 'tarot-78' } } },
})
const ctx = { card: (id) => plugin.cardOf(id) }
const start = (seed) => createGameForFamily('tarot-78', { variant: 'french-tarot', rngSeed: seed }).getState().slice
const bidAll = (slice, bids) => bids.reduce((s, b) => plugin.applyMove(b === null ? { action: 'pass' } : { action: 'bid', value: TAROT.contracts[b].name, contract: b }, s, turn(s.next)), slice)

describe('French Tarot', () => {
  test('eighteen cards each and six to the dog; the player on the dealer\'s right bids first', () => {
    const slice = start(3)
    expect(slice.hands.map(h => h.length)).toEqual([18, 18, 18, 18])
    expect(slice.dog).toHaveLength(6)
    expect(slice.next).toBe((slice.dealer + 1) % 4)
  })

  test('each bid must be higher than any before it; four passes, and the next player deals', () => {
    const slice = start(3)
    const after = plugin.applyMove({ action: 'bid', value: 'Garde', contract: 1 }, slice, turn(slice.next))
    expect(plugin.getLegalMoves(after, turn(after.next)).filter(m => m.action === 'bid').map(m => m.value)).toEqual(['Garde sans le chien', 'Garde contre le chien'])
    const passed = bidAll(slice, [null, null, null, null])
    expect(passed.dealer).toBe((slice.dealer + 1) % 4)
    expect(passed.phase).toBe('bid')
  })

  test('Petite and Garde: the dog is shown and taken, and six cards discarded, never a King, trump or the Excuse while others remain', () => {
    const slice = bidAll(start(3), [0, null, null, null])
    const taker = slice.taker
    expect(slice.phase).toBe('discard')
    expect(slice.hands[taker]).toHaveLength(24)
    expect(slice.dogShown).toHaveLength(6)
    const allowed = plugin.getLegalMoves(slice, turn(taker)).map(m => m.cards[0])
    for (const id of allowed) expect(id === 'excuse' || id.startsWith('trumps_') || id.endsWith('_K')).toBe(false)
    let s = slice
    for (let k = 0; k < 6; k++) s = plugin.applyMove(plugin.getLegalMoves(s, turn(taker))[0], s, turn(taker))
    expect(s.piles[0]).toHaveLength(6)
    expect(s.hands[taker]).toHaveLength(18)
    expect(s.phase).toBe('announce')
  })

  test('Garde sans: the dog goes unseen to the taker\'s tricks; Garde contre: to the defence\'s', () => {
    const sans = bidAll(start(3), [2, null, null, null])
    expect(sans.piles[0]).toHaveLength(6)
    expect(sans.dogShown).toEqual([])
    const contre = bidAll(start(3), [3, null, null, null])
    expect(contre.piles[1]).toHaveLength(6)
  })

  test('follow suit; unable to, trump; overtrump if able, else play a lower trump', () => {
    const led = [{ seat: 0, card: 'hearts_5' }]
    expect(playable(ctx, ['hearts_K', 'trumps_3', 'clubs_2'], led).sort()).toEqual(['hearts_K'])
    expect(playable(ctx, ['trumps_3', 'clubs_2'], led)).toEqual(['trumps_3'])
    const trumped = [{ seat: 0, card: 'hearts_5' }, { seat: 1, card: 'trumps_10' }]
    expect(playable(ctx, ['trumps_3', 'trumps_12', 'clubs_2'], trumped)).toEqual(['trumps_12'])
    expect(playable(ctx, ['trumps_3', 'trumps_4', 'clubs_2'], trumped).sort()).toEqual(['trumps_3', 'trumps_4'])
    // Neither the suit led nor a trump: any card.
    expect(playable(ctx, ['clubs_2', 'spades_K'], trumped).sort()).toEqual(['clubs_2', 'spades_K'])
  })

  test('the Excuse may always be played; led, the next card sets the suit', () => {
    expect(playable(ctx, ['hearts_K', 'excuse'], [{ seat: 0, card: 'hearts_5' }]).sort()).toEqual(['excuse', 'hearts_K'])
    const excuseLed = [{ seat: 0, card: 'excuse' }, { seat: 1, card: 'clubs_4' }]
    expect(playable(ctx, ['clubs_9', 'hearts_K'], excuseLed)).toEqual(['clubs_9'])
  })

  test('the Excuse stays with its side, owing a half-point card; played to the last trick it changes sides', () => {
    const base = { ...start(3), phase: 'play', taker: 0, contract: 1, piles: [[], []], tricksWon: [0, 0], trickNo: 3, excuse: null, handfulShown: [true, true, true, true] }
    const trick = [{ seat: 0, card: 'hearts_K' }, { seat: 1, card: 'excuse' }, { seat: 2, card: 'hearts_2' }]
    const mid = plugin.applyMove({ action: 'play', cards: ['hearts_3'] }, { ...base, trick, hands: [['clubs_2'], ['clubs_3'], ['clubs_4'], ['hearts_3', 'clubs_5']] }, turn(3))
    expect(mid.lastTrick.winner).toBe(0)
    expect(mid.piles[1]).toContain('excuse')
    expect(mid.piles[0]).not.toContain('excuse')
    expect(mid.excuse).toEqual({ owner: 1, to: 0 })
    // The last trick: the defence plays it, and it goes to the taker.
    const end = plugin.applyMove({ action: 'play', cards: ['hearts_3'] }, { ...base, trickNo: 17, trick, hands: [[], [], [], ['hearts_3']] }, turn(3))
    // The deal is scored at once: the Excuse is the taker's one oudler.
    expect(end.lastDeal.oudlers).toBe(1)
  })

  // A deal ready to score: the taker's tricks hold `taken`, the defence the rest.
  const deck = () => {
    const ids = []
    for (const suit of ['spades', 'hearts', 'diamonds', 'clubs']) for (const r of ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'C', 'Q', 'K']) ids.push(`${suit}_${r}`)
    for (let n = 1; n <= 21; n++) ids.push(`trumps_${n}`)
    return [...ids, 'excuse']
  }
  const scored = (taken, patch = {}) => {
    const rest = deck().filter(id => !taken.includes(id))
    return scoreDeal({
      piles: [taken, rest], taker: 0, contract: 1, excuse: null, handfuls: [], slamAnnounced: false,
      tricksWon: [5, 13], trickNo: 18, lastTrick: { plays: [{ seat: 1, card: 'clubs_2' }], winner: 1 }, ...patch,
    }, { card: ctx.card, seats: 4 }, {
      contracts: TAROT.contracts, oudlers: new Set(TAROT.oudlers), targets: new Map([[3, 36], [2, 41], [1, 51], [0, 56]]),
      halves: (id) => (TAROT.oudlers.includes(id) ? 9 : ({ K: 9, Q: 7, C: 5, J: 3 }[plugin.cardOf(id).suit === 'trumps' ? '' : plugin.cardOf(id).rank] || 1)),
      base: 25, petitAuBout: 10, slam: TAROT.slam,
    })
  }

  test('the pack holds 91 points', () => {
    const score = scored([])
    expect(score.points[0] + score.points[1]).toBe(91)
  })

  test("Pagat's example: a Garde with 2 oudlers and 56 points against 41 scores (25 + 15) x 2 = 80", () => {
    const courts = (r) => ['spades', 'hearts', 'diamonds', 'clubs'].map(s => `${s}_${r}`)
    // 2 oudlers (9 + 9), four Kings (36), four Queens (28), four Cavaliers (20),
    // three Jacks (9) and one low card (1): 112 halves, 56 points.
    const taken = ['trumps_21', 'excuse', ...courts('K'), ...courts('Q'), ...courts('C'), ...courts('J').slice(0, 3), 'spades_2']
    const score = scored(taken)
    expect(score.points[0]).toBe(56)
    expect(score.target).toBe(41)
    expect(score.each).toBe(80)
  })

  test('petit au bout: the 1 of trumps in the last trick counts 10 for the side that takes it, multiplied', () => {
    const plain = scored(['trumps_21', 'excuse'])
    const petit = scored(['trumps_21', 'excuse'], { lastTrick: { plays: [{ seat: 0, card: 'trumps_1' }], winner: 2 } })
    // The defence took it: 10 x 2 more against the taker.
    expect(petit.each - plain.each).toBe(-20)
  })

  test('a petit sec throws the hand in', () => {
    let thrownIn = 0
    for (let seed = 1; seed <= 400; seed++) {
      const slice = start(seed)
      thrownIn += slice.thrownIn || 0
      for (const h of slice.hands) {
        const trumps = h.filter(id => id.startsWith('trumps_'))
        expect(trumps.length === 1 && trumps[0] === 'trumps_1' && !h.includes('excuse')).toBe(false)
      }
    }
    // Some of those deals did hold a petit sec, so the rule was exercised.
    expect(thrownIn).toBeGreaterThan(0)
  })

  test('four policy seats play four deals, and the running scores always total zero', () => {
    const game = createGameForFamily('tarot-78', { variant: 'french-tarot', rngSeed: 7 })
    const ai = createAI('tarot-78', 'french-tarot', { difficulty: 'medium' })
    let result = null
    for (let ply = 0; ply < 5000 && (result?.winner === undefined || result?.winner === null); ply++) {
      result = game.applyMove(ai.pickMove(game.getState().slice, game.getState().players.currentIndex))
      expect(result.ok).toBe(true)
      const slice = game.getState().slice
      if (slice.phase === 'play') expect(slice.hands.flat().length + slice.piles.flat().length + slice.trick.length).toBe(78)
    }
    const slice = game.getState().slice
    expect(slice.played).toBe(4)
    expect(slice.scores.reduce((a, b) => a + b, 0)).toBe(0)
  })
})
