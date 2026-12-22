import { createSeededRng } from '../../core/index.js'
import { getDeckConfig } from './deck-registry.js'

export function createDeck(deckType, opts = {}) {
  const config = getDeckConfig(deckType)
  if (!config) throw new Error(`Unknown deck type: ${deckType}`)
  return config.create(opts)
}

export function shuffle(cards, seed) {
  const rng = createSeededRng(seed)
  const shuffled = cards.slice()
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.abs(rng.next()) % (i + 1)
    const tmp = shuffled[i]
    shuffled[i] = shuffled[j]
    shuffled[j] = tmp
  }
  return shuffled
}

export function deal(cards, dealSpec) {
  const { players, perPlayer, community = 0, remainder = 'draw', layout, tableau } = dealSpec

  if (layout === 'tableau' && tableau) {
    return dealTableau(cards, tableau)
  }

  const result = {
    hands: Array.from({ length: players }, () => []),
    community: [],
    drawPile: [],
  }

  let idx = 0

  if (perPlayer === 'all') {
    const each = Math.floor(cards.length / players)
    for (let p = 0; p < players; p++) {
      result.hands[p] = cards.slice(idx, idx + each)
      idx += each
    }
  } else {
    const count = typeof perPlayer === 'number' ? perPlayer : 0
    for (let round = 0; round < count; round++) {
      for (let p = 0; p < players; p++) {
        if (idx < cards.length) {
          result.hands[p].push(cards[idx++])
        }
      }
    }
  }

  if (community > 0) {
    result.community = cards.slice(idx, idx + community)
    idx += community
  }

  if (remainder === 'field') {
    result.community = result.community.concat(cards.slice(idx))
  } else {
    result.drawPile = cards.slice(idx)
  }

  return result
}

function dealTableau(cards, tableau) {
  // `faceUp: 'all'` deals every card face up; otherwise only each column's last.
  const { columns, cascade, faceUp = 'top' } = tableau
  const result = {
    tableau: Array.from({ length: columns }, () => []),
    foundations: [],
    drawPile: [],
    layout: 'tableau',
  }

  let idx = 0
  for (let col = 0; col < columns; col++) {
    const count = cascade[col]
    for (let row = 0; row < count; row++) {
      if (idx < cards.length) {
        const card = cards[idx++]
        result.tableau[col].push({
          ...card,
          faceUp: faceUp === 'all' || row === count - 1,
        })
      }
    }
  }

  result.drawPile = cards.slice(idx)
  return result
}

// Deals round the table as a dealer does: each pass gives every player a
// packet in turn, beginning with the player after the dealer. `passes` lists
// the packets in order. A number is one pass of that many cards each.
// { aside: n } puts n cards to one side at that point, as Skat's two-card skat
// or a tarot talon. { repeat: n } keeps passing packets of n until the cards
// run out. No pass gives more cards than remain.
//
//   dealAround(cards, { players: 3, dealer: 0, passes: [3, { aside: 2 }, 4, 3] })
//
// Returns { hands, aside, rest }: aside holds one pile per { aside } step, and
// rest is whatever was not dealt. The input is not changed.
export function dealAround(cards, { players, dealer = players - 1, passes }) {
  const pool = cards.slice()
  const hands = Array.from({ length: players }, () => [])
  const aside = []
  const pass = (packet) => {
    for (let p = 1; p <= players && pool.length; p++) hands[(dealer + p) % players].push(...pool.splice(0, packet))
  }
  for (const step of passes) {
    if (typeof step === 'number') pass(step)
    else if (step.aside !== undefined) aside.push(pool.splice(0, step.aside))
    else if (step.repeat) while (pool.length) pass(step.repeat)
    else throw new Error(`dealAround: unknown pass ${JSON.stringify(step)}`)
  }
  return { hands, aside, rest: pool }
}
