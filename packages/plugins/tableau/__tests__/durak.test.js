import { createTableauPluginFor } from '../index.js'
import { createGameForFamily, createAI } from '../../../play/index.js'
import '../../../play/src/bootstrap-plugins.js'
import '../../../play/test-helpers/setup-rules-reader.js'

// Durak (engine#239), held to its rules page: bouts of attack and defence,
// throwing in ranks already on the table up to a limit, picking up, refilling
// from the stock with the defender last, and the last player holding cards
// the durak.

const turn = (i) => ({ __players: { currentIndex: i } })
const DURAK = { game: 'bouts', rankOrder: [6, 7, 8, 9, 10, 'J', 'Q', 'K', 'A'], handSize: 6, boutLimit: 6, trumpExchange: true, neighboursFrom: 5 }
const pluginFor = (n) => createTableauPluginFor('russian-36')(DURAK, {
  definition: { players: Array.from({ length: n }, (_, i) => `p${i}`), components: { deck: { type: 'russian-36' } } },
})
const three = pluginFor(3)
// A bout begun by seat 0 against seat 1; trumps are hearts.
const bout = (hands, patch = {}) => ({
  hands, drawPile: ['clubs_9', 'clubs_10', 'hearts_8'], community: [], trump: 'hearts', trumpCard: 'hearts_8', lowestTrump: 'hearts_6',
  sixPicked: false, exchanged: false, out: [], discards: 0, boutNo: 1, lastBout: null, bout: [], phase: 'attack',
  attacker: 0, defender: 1, startSize: hands[1].length, adder: null, next: 0, dealer: 2, seed: 1, finished: null, durak: null, ...patch,
})
const play = (plugin, s, seat, action, cards) => plugin.applyMove(cards ? { action, cards } : { action }, s, turn(seat))
const cardsOf = (moves, action) => moves.filter(m => m.action === action).map(m => m.cards.join('+')).sort()

describe('Durak', () => {
  test('six cards each; the next card is turned for trumps and is the last of the stock', () => {
    const slice = createGameForFamily('russian-36', { variant: 'durak', rngSeed: 5 }).getState().slice
    expect(slice.hands.map(h => h.length)).toEqual([6, 6, 6, 6])
    expect(slice.drawPile).toHaveLength(12)
    expect(slice.drawPile[11]).toBe(slice.trumpCard)
  })

  test('the holder of the lowest trump attacks first', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const slice = createGameForFamily('russian-36', { variant: 'durak', rngSeed: seed }).getState().slice
      const rank = (id) => DURAK.rankOrder.map(String).indexOf(id.split('_')[1])
      const trumps = slice.hands.map(h => h.filter(id => id.startsWith(`${slice.trump}_`)).map(rank))
      const lowest = Math.min(...trumps.flat())
      expect(trumps[slice.attacker]).toContain(lowest)
      expect(slice.defender).toBe((slice.attacker + 1) % 4)
    }
  })

  test('an attack is one card, or several of a single rank', () => {
    const moves = three.getLegalMoves(bout([['clubs_7', 'spades_7', 'clubs_K'], ['clubs_6', 'clubs_8'], ['spades_6']]), turn(0))
    expect(cardsOf(moves, 'attack')).toEqual(['clubs_7', 'clubs_7+spades_7', 'clubs_K', 'spades_7'].sort())
    // Never more attacking cards than the defender holds: one card, no pair.
    const short = three.getLegalMoves(bout([['clubs_7', 'spades_7'], ['clubs_6'], ['spades_6']]), turn(0))
    expect(cardsOf(short, 'attack')).toEqual(['clubs_7', 'spades_7'])
  })

  test('a card is beaten by a higher card of its suit, or by any trump; another suit cannot beat it', () => {
    const s = play(three, bout([['clubs_9'], ['clubs_8', 'clubs_10', 'hearts_6', 'spades_A'], ['diamonds_6']]), 0, 'attack', ['clubs_9'])
    expect(s.next).toBe(1)
    const moves = three.getLegalMoves(s, turn(1))
    expect(cardsOf(moves, 'beat')).toEqual(['clubs_10+clubs_9', 'hearts_6+clubs_9'])
    expect(moves.some(m => m.action === 'take')).toBe(true)
    // A trump is beaten only by a higher trump.
    const t = play(three, bout([['hearts_9'], ['hearts_7', 'hearts_10', 'clubs_A'], ['diamonds_6']]), 0, 'attack', ['hearts_9'])
    expect(cardsOf(three.getLegalMoves(t, turn(1)), 'beat')).toEqual(['hearts_10+hearts_9'])
  })

  test('a card thrown in is of a rank already on the table; the defender beats off and attacks next', () => {
    let s = bout([['clubs_9', 'spades_10', 'diamonds_9', 'spades_K'], ['clubs_10', 'diamonds_J', 'spades_A'], ['hearts_10', 'clubs_Q']])
    s = play(three, s, 0, 'attack', ['clubs_9'])
    s = play(three, s, 1, 'beat', ['clubs_10', 'clubs_9'])
    // Ranks on the table: 9 and 10. The first attacker throws in first.
    expect(s.next).toBe(0)
    expect(cardsOf(three.getLegalMoves(s, turn(0)), 'throw')).toEqual(['diamonds_9', 'spades_10'])
    s = play(three, s, 0, 'done')
    // Seat 2 holds a 10 and may throw it in.
    expect(s.next).toBe(2)
    expect(cardsOf(three.getLegalMoves(s, turn(2)), 'throw')).toEqual(['hearts_10'])
    s = play(three, s, 2, 'done')
    // Beaten off: the cards go aside, hands are refilled, and the defender attacks.
    expect(s.discards).toBe(2)
    expect(s.attacker).toBe(1)
    expect(s.defender).toBe(2)
  })

  test('a defender who takes picks up every card of the bout, and the attack passes over them', () => {
    let s = bout([['clubs_9', 'diamonds_9', 'spades_K'], ['clubs_6', 'diamonds_J'], ['spades_6', 'clubs_Q']], { drawPile: [] })
    s = play(three, s, 0, 'attack', ['clubs_9'])
    s = play(three, s, 1, 'take')
    // Before the defender picks up, the attackers may give cards they could have played.
    expect(cardsOf(three.getLegalMoves(s, turn(0)), 'give')).toEqual(['diamonds_9'])
    s = play(three, s, 0, 'give', ['diamonds_9'])
    expect(s.hands[1].sort()).toEqual(['clubs_6', 'clubs_9', 'diamonds_9', 'diamonds_J'])
    expect(s.attacker).toBe(2)
    expect(s.defender).toBe(0)
  })

  test('a bout holds at most six attacking cards, and never more than the defender held', () => {
    const s = play(three, bout([['clubs_7', 'spades_7', 'diamonds_7'], ['hearts_A', 'hearts_K'], ['diamonds_6']]), 0, 'attack', ['clubs_7'])
    expect(s.startSize).toBe(2)
    const beat = play(three, s, 1, 'beat', ['hearts_K', 'clubs_7'])
    expect(cardsOf(three.getLegalMoves(beat, turn(0)), 'throw')).toEqual(['diamonds_7', 'spades_7'])
    const again = play(three, play(three, beat, 0, 'throw', ['spades_7']), 1, 'beat', ['hearts_A', 'spades_7'])
    // Two attacking cards against a defender who began with two: the bout is over.
    expect(again.bout).toEqual([])
    expect(again.discards).toBe(4)
  })

  test('hands are refilled to six, the first attacker first and the defender last', () => {
    let s = bout([['clubs_9'], ['clubs_10'], ['spades_6', 'spades_7', 'spades_8', 'spades_9', 'spades_10', 'spades_J']],
      { drawPile: ['diamonds_6', 'diamonds_7', 'diamonds_8', 'diamonds_9', 'diamonds_10', 'diamonds_J', 'diamonds_Q', 'diamonds_K'] })
    s = play(three, s, 0, 'attack', ['clubs_9'])
    s = play(three, s, 1, 'beat', ['clubs_10', 'clubs_9'])
    // Nobody can throw in, so the bout ends: seat 0 draws six, seat 2 none,
    // and the defender the two that are left.
    expect(s.hands[0]).toEqual(['diamonds_6', 'diamonds_7', 'diamonds_8', 'diamonds_9', 'diamonds_10', 'diamonds_J'])
    expect(s.hands[1]).toEqual(['diamonds_Q', 'diamonds_K'])
    expect(s.drawPile).toEqual([])
  })

  test('the lowest trump, dealt or drawn, may be swapped for the turned trump; picked up, it may not', () => {
    const s = bout([['hearts_6', 'clubs_9'], ['clubs_10'], ['spades_6']])
    expect(three.getLegalMoves(s, turn(0)).some(m => m.action === 'exchange')).toBe(true)
    const after = play(three, s, 0, 'exchange')
    expect(after.hands[0]).toEqual(['clubs_9', 'hearts_8'])
    expect(after.drawPile[after.drawPile.length - 1]).toBe('hearts_6')
    expect(after.next).toBe(0)
    expect(three.getLegalMoves({ ...s, sixPicked: true }, turn(0)).some(m => m.action === 'exchange')).toBe(false)
  })

  test('the last player holding cards is the durak; nobody holding any is a draw', () => {
    let s = bout([['clubs_9'], ['clubs_10', 'spades_6'], []], { drawPile: [], out: [2] })
    s = play(three, s, 0, 'attack', ['clubs_9'])
    s = play(three, s, 1, 'beat', ['clubs_10', 'clubs_9'])
    expect(s.phase).toBe('over')
    expect(s.durak).toBe(1)
    expect(s.finished).toBe(2)
    let d = bout([['clubs_9'], ['clubs_10'], []], { drawPile: [], out: [2] })
    d = play(three, play(three, d, 0, 'attack', ['clubs_9']), 1, 'beat', ['clubs_10', 'clubs_9'])
    expect(d.finished).toBe('draw')
  })

  test('two to six policy seats play to a durak with every card accounted for', () => {
    for (const players of [2, 3, 4, 5, 6]) {
      for (const rngSeed of [1, 2, 3]) {
        const game = createGameForFamily('russian-36', { variant: 'durak', rngSeed, settings: { players } })
        const ai = createAI('russian-36', 'durak', { difficulty: 'medium' })
        let result = null
        for (let ply = 0; ply < 3000 && (result?.winner === undefined || result?.winner === null); ply++) {
          result = game.applyMove(ai.pickMove(game.getState().slice, game.getState().players.currentIndex))
          expect(result.ok).toBe(true)
        }
        const slice = game.getState().slice
        expect(slice.phase).toBe('over')
        expect(slice.hands.flat().length + slice.discards).toBe(36)
      }
    }
  })
})
