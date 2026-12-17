import { createTableauPluginFor } from '../index.js'
import { createGameForFamily, createAI } from '../../../play/index.js'
import '../../../play/src/bootstrap-plugins.js'
import '../../../play/test-helpers/setup-rules-reader.js'

// Scopa (engine#239), held to its rules page: the building shape with no
// builds, one card or one set per capture with a single card first, compulsory
// capture, a point for each sweep, and the cards, coins, settebello and
// primiera points, to 11.

const turn = (i) => ({ __players: { currentIndex: i } })
const SCOPA = {
  game: 'building', cardsEach: 3, field: 4,
  values: { 1: 1, F: 8, C: 9, R: 10 },
  builds: false, capture: 'one-set', mustCapture: true, sweep: 1,
  redeal: { rank: 'R', count: 3 },
  partnerships: [[0, 2], [1, 3]],
  scoring: {
    mostCards: 1, mostOf: { coins: 1 }, cards: { '7-coins': 1 },
    primiera: { points: 1, values: { 7: 21, 6: 18, 1: 16, 5: 15, 4: 14, 3: 13, 2: 12, F: 10, C: 10, R: 10 } },
  },
  target: 11,
}
const plugin = createTableauPluginFor('italian-40')(SCOPA, {
  definition: { players: ['a', 'b'], components: { deck: { type: 'italian-40' } } },
})
const table = (hands, loose, patch = {}) => ({
  hands, loose, builds: [], drawPile: ['batons_2'], community: [], piles: [[], []], sweeps: [0, 0],
  lastCapturer: null, phase: 'play', scores: [0, 0], deals: 1, dealer: 1, seed: 1, finished: null, next: 0, ...patch,
})
const takes = (moves, id) => moves.filter(m => m.action === 'capture' && m.cards[0] === id).map(m => m.cards.slice(1).sort().join('+')).sort()

describe('Scopa', () => {
  test('three cards each and four to the table', () => {
    const slice = createGameForFamily('italian-40', { variant: 'scopa', rngSeed: 3 }).getState().slice
    expect(slice.hands.map(h => h.length)).toEqual([3, 3])
    expect(slice.loose).toHaveLength(4)
    expect(slice.drawPile).toHaveLength(30)
  })

  test("Pagat's example: Ace, 3, 4, 5 and 7 on the table", () => {
    const loose = ['cups_1', 'cups_3', 'swords_4', 'batons_5', 'cups_7']
    const moves = plugin.getLegalMoves(table([['coins_3', 'coins_C', 'coins_6', 'coins_5', 'coins_F'], []], loose), turn(0))
    expect(takes(moves, 'coins_3')).toEqual(['cups_3'])
    // "A Cavallo (9) captures 4 + 5"; Ace + 3 + 5 also adds up to 9.
    expect(takes(moves, 'coins_C')).toEqual(['batons_5+cups_1+cups_3', 'batons_5+swords_4'])
    expect(takes(moves, 'coins_6')).toEqual(['batons_5+cups_1'])
    // "A 5 may only capture the 5", not Ace + 4.
    expect(takes(moves, 'coins_5')).toEqual(['batons_5'])
    expect(takes(moves, 'coins_F')).toEqual(['batons_5+cups_3', 'cups_1+cups_3+swords_4', 'cups_1+cups_7'])
  })

  test('a card that can capture may not be laid loose; another card may be', () => {
    const moves = plugin.getLegalMoves(table([['coins_3', 'coins_R'], []], ['cups_3']), turn(0))
    expect(moves.filter(m => m.action === 'trail').map(m => m.cards[0])).toEqual(['coins_R'])
    expect(moves.some(m => m.action === 'build')).toBe(false)
  })

  test('clearing the table is a scopa, but not with the last card of the hand', () => {
    const swept = plugin.applyMove({ action: 'capture', cards: ['coins_3', 'cups_3'] }, table([['coins_3', 'coins_4'], ['cups_2']], ['cups_3']), turn(0))
    expect(swept.sweeps).toEqual([1, 0])
    const last = table([['coins_3'], []], ['cups_3'], { drawPile: [] })
    const after = plugin.applyMove({ action: 'capture', cards: ['coins_3', 'cups_3'] }, last, turn(0))
    // Most cards and most coins, and no point for the sweep.
    expect(after.lastHand.points).toEqual([2, 0])
  })

  test('cards, coins, settebello and primiera; a side without every suit has no primiera', () => {
    // Side 0 takes the settebello, most cards and most coins but no batons;
    // side 1 holds every suit, so only side 1 can score the primiera.
    const piles = [['coins_7', 'coins_6', 'coins_5', 'cups_7', 'swords_7', 'cups_2'], ['coins_2', 'cups_6', 'swords_6', 'batons_F']]
    const end = table([['coins_1'], []], ['cups_1'], { drawPile: [], piles })
    const after = plugin.applyMove({ action: 'capture', cards: ['coins_1', 'cups_1'] }, end, turn(0))
    expect(after.lastHand.points).toEqual([3, 1])
  })

  test('a table dealt with three Kings is dealt again', () => {
    // Three Kings in four cards is rare, so the same rule is checked with a
    // count of one: without the redeal about a third of tables hold a King.
    const anyKing = createTableauPluginFor('italian-40')({ ...SCOPA, redeal: { rank: 'R', count: 1 } }, {
      definition: { players: ['a', 'b'], components: { deck: { type: 'italian-40' } } },
    })
    for (let seed = 1; seed <= 60; seed++) {
      let n = seed
      const rng = { nextInt: () => n, shuffle: (xs) => xs }
      const slice = anyKing.init({}, { request: () => rng })
      expect(slice.loose.filter(id => id.endsWith('_R'))).toEqual([])
      expect(slice.hands.flat().length + slice.loose.length + slice.drawPile.length).toBe(40)
    }
    for (let seed = 1; seed <= 400; seed++) {
      const slice = createGameForFamily('italian-40', { variant: 'scopa', rngSeed: seed }).getState().slice
      expect(slice.loose.filter(id => id.endsWith('_R')).length).toBeLessThan(3)
    }
  })

  test('two and four players play to 11 with every card accounted for', () => {
    for (const players of [2, 4]) {
      const game = createGameForFamily('italian-40', { variant: 'scopa', rngSeed: 6, settings: { players } })
      const ai = createAI('italian-40', 'scopa', { difficulty: 'medium' })
      let result = null
      for (let ply = 0; ply < 2000 && (result?.winner === undefined || result?.winner === null); ply++) {
        result = game.applyMove(ai.pickMove(game.getState().slice, game.getState().players.currentIndex))
        expect(result.ok).toBe(true)
      }
      const slice = game.getState().slice
      expect(slice.scores).toHaveLength(2)
      expect(Math.max(...slice.scores)).toBeGreaterThanOrEqual(11)
      expect(slice.piles.flat()).toHaveLength(40)
    }
  })
})
