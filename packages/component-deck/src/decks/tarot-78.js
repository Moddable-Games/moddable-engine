import { registerDeck } from '../deck-registry.js'

// The French-suited tarot (engine#238): four suits of fourteen (ace to 10,
// jack, cavalier, queen, king), 21 trumps and the Excuse. Artwork keys are the
// mce-tarot set's: `{S,H,D,C}-{A,2..10,J,C,Q,K}`, `T-1`..`T-21`, `T-EX`.
//
// A pack stripped of some pips (Königrufen plays 54: red suits keep 1 to 4,
// black suits 7 to 10) says which in frontmatter, `pips: { red: [...],
// black: [...] }`. Courts, trumps and the Excuse are always kept.
const SUITS = ['spades', 'hearts', 'diamonds', 'clubs']
const SUIT_ART = ['S', 'H', 'D', 'C']
const RED = new Set(['hearts', 'diamonds'])
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'C', 'Q', 'K']
const COURTS = new Set(['J', 'C', 'Q', 'K'])

const pipNumber = (rank) => rank === 'A' ? 1 : Number(rank)

registerDeck('tarot-78', {
  label: 'Tarot 78',
  cardCount: 78,
  cardWidth: 44,
  cardHeight: 62,
  suits: [...SUITS, 'trumps'],
  ranks: RANKS,
  backArt: 'back',

  create(opts = {}) {
    const keep = opts.pips
      ? { red: new Set(opts.pips.red.map(Number)), black: new Set(opts.pips.black.map(Number)) }
      : null
    const cards = []
    SUITS.forEach((suit, s) => {
      RANKS.forEach((rank, r) => {
        if (keep && !COURTS.has(rank) && !keep[RED.has(suit) ? 'red' : 'black'].has(pipNumber(rank))) return
        cards.push({
          id: `${suit}_${rank}`,
          suit,
          rank,
          rankValue: r + 1,
          suitIndex: s,
          display: `${rank}${['♠', '♥', '♦', '♣'][s]}`,
          art: `${SUIT_ART[s]}-${rank}`,
        })
      })
    })
    for (let n = 1; n <= 21; n++) {
      cards.push({ id: `trumps_${n}`, suit: 'trumps', rank: String(n), rankValue: n, suitIndex: 4, display: `T${n}`, art: `T-${n}` })
    }
    cards.push({ id: 'excuse', suit: 'excuse', rank: 'Excuse', rankValue: 0, suitIndex: 5, display: 'Exc', art: 'T-EX' })
    return cards
  },
})
