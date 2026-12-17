import { registerDeck } from '../deck-registry.js'

// The Italian 40-card pack (engine#238): coins, cups, swords and batons, ace
// to 7 with fante, cavallo and re. Artwork keys are the zzandro-brescia set's,
// `{suit}-{1..7,F,C,R}`; that set has no back, so a variant names one through
// pieces.art (`card-back: mce-card-backs/italian`).
const SUITS = ['coins', 'cups', 'swords', 'batons']
const RANKS = ['1', '2', '3', '4', '5', '6', '7', 'F', 'C', 'R']
const NAMES = { 1: 'A', F: 'Fa', C: 'Ca', R: 'Re' }

registerDeck('italian-40', {
  label: 'Italian 40',
  cardCount: 40,
  cardWidth: 36,
  cardHeight: 72,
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
          rankValue: r + 1,
          suitIndex: s,
          display: `${NAMES[rank] || rank} ${suit}`,
          art: `${suit}-${rank}`,
        })
      })
    })
    return cards
  },
})
