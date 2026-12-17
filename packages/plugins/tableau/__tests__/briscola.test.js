import { createTableauPluginFor } from '../index.js'
import { createGameForFamily, createAI } from '../../../play/index.js'
import '../../../play/src/bootstrap-plugins.js'
import '../../../play/test-helpers/setup-rules-reader.js'

// Briscola (engine#239), held to its rules page: trick-taking with no duty to
// follow suit, a trump turned under the stock and drawn last, a draw from the
// stock after every trick with the winner first, and card points to 61 of 120.

const turn = (i) => ({ __players: { currentIndex: i } })
const BRISCOLA = {
  game: 'trick-taking',
  rankOrder: [2, 4, 5, 6, 7, 'F', 'C', 'R', 3, 1],
  follow: 'free',
  trump: 'turned-under',
  refill: true,
  partnerships: [[0, 2], [1, 3]],
  scoring: { type: 'card-points', values: { 1: 11, 3: 10, R: 4, C: 3, F: 2 } },
}
const pluginFor = (players) => createTableauPluginFor('italian-40')(BRISCOLA, {
  definition: { players, components: { deck: { type: 'italian-40' } } },
})
const table = (hands, patch = {}) => ({
  hands, community: [], drawPile: [], trick: [], lastTrick: null, trickNo: 0, trump: 'coins', trumpCard: null,
  phase: 'play', won: hands.map(() => 0), taken: hands.map(() => 0), bids: hands.map(() => null), gives: hands.map(() => null),
  scores: [0, 0], bags: [0, 0], hand: 0, dealer: 1, out: null, broken: false, finished: null, next: 0, seed: 1, ...patch,
})
const sum = (xs) => xs.reduce((a, b) => a + b, 0)

describe('Briscola', () => {
  const two = pluginFor(['south', 'east'])

  test('three cards each; the next card is turned for trumps and is the last of the stock', () => {
    const game = createGameForFamily('italian-40', { variant: 'briscola', rngSeed: 4 })
    const slice = game.getState().slice
    expect(slice.hands.map(h => h.length)).toEqual([3, 3])
    expect(slice.drawPile).toHaveLength(34)
    expect(slice.drawPile[slice.drawPile.length - 1]).toBe(slice.trumpCard)
    expect(slice.trump).toBe(slice.trumpCard.split('_')[0])
  })

  test('"You may play any card: there is no obligation to follow suit or to trump"', () => {
    const s = table([['cups_2'], ['coins_5', 'swords_R', 'cups_7']], { trick: [{ seat: 0, card: 'cups_2' }], next: 1 })
    const cards = two.getLegalMoves(s, turn(1)).map(m => m.cards[0])
    expect(cards.sort()).toEqual(['coins_5', 'cups_7', 'swords_R'])
  })

  test('the three ranks second, and a card of another suit that is not a trump cannot win', () => {
    const s = table([['cups_3', 'cups_6'], ['cups_R', 'swords_1']], { drawPile: [] })
    const led = two.applyMove({ action: 'play', cards: ['cups_3'] }, s, turn(0))
    expect(two.applyMove({ action: 'play', cards: ['cups_R'] }, led, turn(1)).lastTrick.winner).toBe(0)
    expect(two.applyMove({ action: 'play', cards: ['swords_1'] }, led, turn(1)).lastTrick.winner).toBe(0)
    const trumped = two.applyMove({ action: 'play', cards: ['cups_1'] }, table([['cups_1', 'cups_6'], ['coins_2', 'swords_1']]), turn(0))
    expect(two.applyMove({ action: 'play', cards: ['coins_2'] }, trumped, turn(1)).lastTrick.winner).toBe(1)
  })

  test('the winner of a trick draws first, then the other player', () => {
    const s = table([['cups_2', 'cups_6', 'cups_7'], ['cups_1', 'swords_4', 'swords_5']], { drawPile: ['batons_F', 'batons_C', 'batons_R'], trickNo: 1 })
    const led = two.applyMove({ action: 'play', cards: ['cups_2'] }, s, turn(0))
    const after = two.applyMove({ action: 'play', cards: ['cups_1'] }, led, turn(1))
    expect(after.next).toBe(1)
    expect(after.hands[1]).toContain('batons_F')
    expect(after.hands[0]).toContain('batons_C')
    expect(after.drawPile).toEqual(['batons_R'])
  })

  test('61 of the 120 card points wins; 60 each is a draw', () => {
    // The last trick of the deal decides it: whoever takes these 11 points.
    const end = (winnerHolds) => table(winnerHolds ? [['cups_1'], ['cups_2']] : [['cups_2'], ['cups_1']], { taken: [50, 59], trickNo: 19 })
    const finish = (s) => two.applyMove({ action: 'play', cards: [s.hands[1][0]] }, two.applyMove({ action: 'play', cards: [s.hands[0][0]] }, s, turn(0)), turn(1))
    expect(finish(end(true)).finished).toBe(0)
    expect(finish(end(false)).finished).toBe(1)
    const tie = table([['cups_2'], ['cups_4']], { taken: [60, 60], trickNo: 19 })
    expect(finish(tie).finished).toBe('draw')
  })

  test('the pack holds 120 points, and every card is played', () => {
    const game = createGameForFamily('italian-40', { variant: 'briscola', rngSeed: 9 })
    const ai = createAI('italian-40', 'briscola', { difficulty: 'medium' })
    let result = null
    for (let ply = 0; ply < 100 && (result?.winner === undefined || result?.winner === null); ply++) {
      result = game.applyMove(ai.pickMove(game.getState().slice, game.getState().players.currentIndex))
      expect(result.ok).toBe(true)
    }
    const slice = game.getState().slice
    expect(slice.trickNo).toBe(20)
    expect(sum(slice.scores)).toBe(120)
    expect(slice.hands.every(h => h.length === 0)).toBe(true)
  })

  test('four players play as partners opposite each other and combine their points', () => {
    const game = createGameForFamily('italian-40', { variant: 'briscola', rngSeed: 2, settings: { players: 4 } })
    const ai = createAI('italian-40', 'briscola', { difficulty: 'medium' })
    expect(game.getState().slice.hands.map(h => h.length)).toEqual([3, 3, 3, 3])
    let result = null
    for (let ply = 0; ply < 100 && (result?.winner === undefined || result?.winner === null); ply++) {
      result = game.applyMove(ai.pickMove(game.getState().slice, game.getState().players.currentIndex))
      expect(result.ok).toBe(true)
    }
    const slice = game.getState().slice
    expect(slice.scores).toHaveLength(2)
    expect(sum(slice.scores)).toBe(120)
    expect(slice.trickNo).toBe(10)
  })
})
