import { registerDeck } from '../deck-registry.js'

// The Russian 36-card pack (engine#238): 6 to ace in four suits. Artwork keys
// are the fomin-atlas set's, `{suit}-{6..10,J,Q,K,A}`; that set has no back,
// so a variant names one through pieces.art (`card-back: mce-card-backs/russian`).
const SUITS = ['spades', 'hearts', 'clubs', 'diamonds']
const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']

registerDeck('russian-36', {
  label: 'Russian 36',
  cardCount: 36,
  cardWidth: 44,
  cardHeight: 66,
  suits: SUITS,
  ranks: RANKS,
  backArt: 'card-back',

  create() {
    const cards = []
    SUITS.forEach((suit, s) => {
      RANKS.forEach((rank, r) => {
        cards.push({
          id: `${suit}_${rank}`,
          suit,
          rank,
          rankValue: r + 6,
          suitIndex: s,
          display: `${rank}${['♠', '♥', '♣', '♦'][s]}`,
          art: `${suit}-${rank}`,
        })
      })
    })
    return cards
  },
})
