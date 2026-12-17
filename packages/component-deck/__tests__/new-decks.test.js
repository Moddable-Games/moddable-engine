import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { getDeckConfig } from '../index.js'

// engine#238: three packs and the gallery sets that draw them. A card whose
// art key the set does not hold draws as a blank, and nothing else notices.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const gallery = JSON.parse(fs.readFileSync(path.join(ROOT, 'pieces/gallery-index.json'), 'utf8'))
const setPieces = (id) => gallery.find(s => s.id === id).pieces

describe.each([
  ['tarot-78', 'mce-tarot', 78],
  ['italian-40', 'zzandro-brescia', 40],
  ['russian-36', 'fomin-atlas', 36],
])('%s drawn by %s', (deck, set, count) => {
  const cards = getDeckConfig(deck).create()
  const pieces = setPieces(set)

  it(`has ${count} cards with distinct ids`, () => {
    expect(cards).toHaveLength(count)
    expect(new Set(cards.map(c => c.id)).size).toBe(count)
  })

  it('every card has a picture in the set, and every face in the set is a card', () => {
    expect(cards.filter(c => !pieces[c.art]).map(c => c.id)).toEqual([])
    const faces = Object.keys(pieces).filter(k => k !== 'back')
    expect(faces.sort()).toEqual(cards.map(c => c.art).sort())
  })

  it('every file the set names is on disk', () => {
    for (const file of Object.values(pieces)) {
      expect(fs.existsSync(path.join(ROOT, 'pieces/sets', set, file))).toBe(true)
    }
  })
})

describe('a stripped tarot pack (Königrufen)', () => {
  const cards = getDeckConfig('tarot-78').create({ pips: { red: [1, 2, 3, 4], black: [7, 8, 9, 10] } })

  it('has 54 cards: 22 tarocks and 8 in each suit', () => {
    expect(cards).toHaveLength(54)
    expect(cards.filter(c => c.suit === 'trumps' || c.suit === 'excuse')).toHaveLength(22)
    for (const suit of ['spades', 'hearts', 'diamonds', 'clubs']) {
      expect(cards.filter(c => c.suit === suit)).toHaveLength(8)
    }
  })

  it('red suits keep the ace to 4 and black suits the 7 to 10, with every court', () => {
    const ranks = (suit) => cards.filter(c => c.suit === suit).map(c => c.rank)
    expect(ranks('hearts')).toEqual(['A', '2', '3', '4', 'J', 'C', 'Q', 'K'])
    expect(ranks('clubs')).toEqual(['7', '8', '9', '10', 'J', 'C', 'Q', 'K'])
  })
})

describe('the Italian and Russian packs have a back drawn for them', () => {
  it.each(['italian', 'russian'])('mce-card-backs/%s', (key) => {
    const file = setPieces('mce-card-backs')[key]
    expect(file).toBeTruthy()
    expect(fs.existsSync(path.join(ROOT, 'pieces/sets/mce-card-backs', file))).toBe(true)
  })
})
