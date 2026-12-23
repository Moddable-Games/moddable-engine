import { createRng } from '../../../../core/index.js'
import { dealAround } from '../../../../component-deck/index.js'
import { ordering } from '../cards.js'

// Bouts: attack and defence rather than tricks (Durak, engine#239). "The
// attacker attacks the player on their left, the defender", who "must beat
// each attacking card by playing on it either a higher card of the same suit,
// or, if the attacking card is not a trump, any trump". Further attacking
// cards must be "of a rank already on the table in this bout". A defender who
// beats every card puts the bout aside and attacks next; one who cannot or
// will not takes every card of the bout into their hand and loses the attack.
// Hands are refilled from the stock after each bout, and once it is gone a
// player with no cards drops out. "When just one player is left holding
// cards, that player is the durak."
//
//     game: bouts
//     rankOrder: [6, 7, 8, 9, 10, J, Q, K, A]   # low to high
//     handSize: 6             # dealt, and drawn back up to after every bout
//     boutLimit: 6            # attacking cards in a bout, and never more than
//                             # the defender held when it began
//     trumpExchange: true     # the lowest trump, dealt or drawn, may be swapped
//                             # for the turned trump while the stock lasts
//     neighboursFrom: 5       # with this many players or more, only the
//                             # defender's two neighbours attack
//
// The card after the deal is turned for trumps and lies under the stock, the
// last card drawn; when every card is dealt, the dealer's last card shows
// trumps and stays in their hand. The holder of the lowest trump attacks first.
//
// A move names its cards: an attack (one card, or several of a rank), a
// defence (the card played and the card it beats), a card thrown in, a card
// given to a defender who is picking up. `take` and `done` name none.

function settings(ctx) {
  const c = ctx.config
  const { ranks, rankOf } = ordering(c)
  return {
    handSize: Number(c.handSize ?? 6),
    limit: Number(c.boutLimit ?? 6),
    exchange: !!c.trumpExchange,
    neighboursFrom: c.neighboursFrom ? Number(c.neighboursFrom) : null,
    lowestRank: ranks[0],
    rankOf: (id) => rankOf(ctx.card(id)),
  }
}

const rankOfId = (ctx, id) => ctx.card(id).rank
const suitOfId = (ctx, id) => ctx.card(id).suit

// Does `d` beat `a`? A higher card of the same suit, or a trump on a non-trump.
function beats(ctx, s, trump, d, a) {
  const ds = suitOfId(ctx, d), as = suitOfId(ctx, a)
  if (ds === as) return s.rankOf(d) > s.rankOf(a)
  return ds === trump
}

// A seat is still playing while it holds cards or there is a stock to draw.
const playing = (slice, seat) => slice.hands[seat].length > 0 || slice.drawPile.length > 0

function nextPlaying(slice, seat, seats) {
  for (let k = 1; k <= seats; k++) {
    const t = (seat + k) % seats
    if (playing(slice, t)) return t
  }
  return seat
}

// Who may attack this bout, in the order they may: the first attacker, then
// the others clockwise. With many players, only the defender's neighbours.
function attackersOf(slice, ctx, s) {
  const seats = ctx.seats
  const inPlay = slice.hands.map((_, i) => i).filter(i => playing(slice, i))
  const all = []
  for (let k = 0; k < seats; k++) {
    const t = (slice.attacker + k) % seats
    if (t !== slice.defender && inPlay.includes(t)) all.push(t)
  }
  if (s.neighboursFrom && inPlay.length >= s.neighboursFrom) {
    const left = nextPlaying(slice, slice.defender, seats)
    return all.filter(t => t === slice.attacker || t === left)
  }
  return all
}

// --- the bout ---------------------------------------------------------------

const ranksOnTable = (slice, ctx) => new Set(slice.bout.flatMap(p => (p.defence ? [p.attack, p.defence] : [p.attack])).map(id => rankOfId(ctx, id)))
const room = (slice, s) => Math.min(s.limit, slice.startSize) - slice.bout.length

// The cards a seat could add to the bout now: ranks on the table, while there
// is room.
function addable(slice, seat, ctx, s) {
  if (room(slice, s) <= 0) return []
  const ranks = ranksOnTable(slice, ctx)
  return slice.hands[seat].filter(id => ranks.has(rankOfId(ctx, id)))
}

// The next attacker, from `from` in the order of attack, who has a card to add;
// null when none has.
function nextAdder(slice, ctx, s, from) {
  const order = attackersOf(slice, ctx, s)
  for (let k = from; k < order.length; k++) if (addable(slice, order[k], ctx, s).length) return k
  return null
}

// After the defender has beaten everything, or has said they will take: the
// attackers, first attacker first, may add cards. When none can, or all have
// said done, the bout ends.
function offerAdds(slice, ctx, s, from = 0) {
  const k = nextAdder(slice, ctx, s, from)
  if (k === null) return slice.phase === 'pickup' ? pickUp(slice, ctx, s) : beatenOff(slice, ctx, s)
  return { ...slice, adder: k, next: attackersOf(slice, ctx, s)[k] }
}

function beatenOff(slice, ctx, s) {
  const discards = slice.discards + slice.bout.length * 2
  const after = refill({ ...slice, bout: [], discards }, ctx, s)
  // The defender attacks next, or the next player still in if they are out.
  const attacker = playing(after, slice.defender) ? slice.defender : nextPlaying(after, slice.defender, ctx.seats)
  return startBout({ ...after, lastBout: { beaten: true, defender: slice.defender } }, attacker, ctx, s)
}

function pickUp(slice, ctx, s) {
  const taken = slice.bout.flatMap(p => (p.defence ? [p.attack, p.defence] : [p.attack]))
  const hands = slice.hands.map((h, i) => (i === slice.defender ? [...h, ...taken] : h))
  const lowest = slice.lowestTrump
  const sixPicked = slice.sixPicked || taken.includes(lowest)
  const after = refill({ ...slice, hands, bout: [], sixPicked }, ctx, s)
  // The defender loses their attack: the player on their left attacks.
  return startBout({ ...after, lastBout: { beaten: false, defender: slice.defender } }, nextPlaying(after, slice.defender, ctx.seats), ctx, s)
}

// "Everyone with fewer than six cards draws back up to six: the first attacker
// first, then the other attackers in clockwise order, and the defender last."
function refill(slice, ctx, s) {
  if (!slice.drawPile.length) return markOut(slice, ctx)
  const seats = ctx.seats
  const order = []
  for (let k = 0; k < seats; k++) {
    const t = (slice.attacker + k) % seats
    if (t !== slice.defender) order.push(t)
  }
  order.push(slice.defender)
  const drawPile = [...slice.drawPile]
  const hands = slice.hands.map(h => [...h])
  for (const seat of order) while (hands[seat].length < s.handSize && drawPile.length) hands[seat].push(drawPile.shift())
  return markOut({ ...slice, hands, drawPile }, ctx)
}

// With the stock gone, a player with no cards has dropped out: the first of
// them escaped first.
function markOut(slice, ctx) {
  if (slice.drawPile.length) return slice
  const out = [...slice.out]
  for (let k = 0; k < ctx.seats; k++) {
    const t = (slice.attacker + k) % ctx.seats
    if (!slice.hands[t].length && !out.includes(t)) out.push(t)
  }
  return { ...slice, out }
}

function startBout(slice, attacker, ctx, s) {
  const holding = slice.hands.map((h, i) => i).filter(i => playing(slice, i))
  if (holding.length <= 1) {
    // The last player holding cards is the durak; nobody holding any, a draw.
    const durak = holding.length ? holding[0] : null
    const escaped = slice.out.filter(i => i !== durak)
    const finished = durak === null ? 'draw' : escaped[0]
    return { ...slice, phase: 'over', durak, finished, next: null, adder: null }
  }
  const defender = nextPlaying(slice, attacker, ctx.seats)
  return {
    ...slice,
    phase: 'attack',
    attacker,
    defender,
    startSize: slice.hands[defender].length,
    bout: [],
    adder: null,
    boutNo: slice.boutNo + 1,
    next: attacker,
  }
}

// --- the deal ---------------------------------------------------------------

function deal(slice, ctx, s) {
  const seats = ctx.seats
  const deck = createRng(slice.seed >>> 0).shuffle(ctx.deck.map(c => c.id))
  const { hands, rest: pool } = dealAround(deck, { players: seats, dealer: slice.dealer, passes: Array(s.handSize).fill(1) })
  // The next card is turned for trumps and goes under the stock; with every
  // card dealt, the dealer's last card shows trumps and stays in their hand.
  let trumpCard, drawPile
  if (pool.length) {
    trumpCard = pool.shift()
    drawPile = [...pool, trumpCard]
  } else {
    trumpCard = hands[slice.dealer][hands[slice.dealer].length - 1]
    drawPile = []
  }
  const trump = suitOfId(ctx, trumpCard)
  const lowestTrump = ctx.deck.find(c => c.suit === trump && c.rank === s.lowestRank)?.id || null
  // The holder of the lowest trump attacks first; with no trump dealt, the
  // player on the dealer's left.
  let first = (slice.dealer + 1) % seats
  let best = Infinity
  hands.forEach((h, seat) => h.forEach(id => {
    if (suitOfId(ctx, id) === trump && s.rankOf(id) < best) { best = s.rankOf(id); first = seat }
  }))
  const dealt = { ...slice, hands, drawPile, community: [], trump, trumpCard, lowestTrump, sixPicked: false, exchanged: false, out: [], discards: 0, boutNo: 0, lastBout: null, bout: [] }
  return startBout(dealt, first, ctx, s)
}

// --- moves ------------------------------------------------------------------

// Every set of one or more cards of a single rank, up to `max` cards.
function sameRankSets(ctx, hand, max) {
  const byRank = new Map()
  for (const id of hand) byRank.set(rankOfId(ctx, id), [...(byRank.get(rankOfId(ctx, id)) || []), id])
  const out = []
  for (const cards of byRank.values()) {
    for (let mask = 1; mask < (1 << cards.length); mask++) {
      const set = cards.filter((_, i) => mask & (1 << i))
      if (set.length <= max) out.push(set)
    }
  }
  return out
}

// The lowest trump may be swapped for the turned trump while the stock lasts,
// unless it came into the hand by picking up.
function canExchange(slice, seat, s) {
  return s.exchange && !slice.exchanged && !slice.sixPicked && slice.drawPile.length > 1 &&
    slice.lowestTrump && slice.trumpCard !== slice.lowestTrump && slice.hands[seat].includes(slice.lowestTrump)
}

function legal(slice, seat, ctx, s) {
  const moves = []
  if (slice.phase === 'attack') {
    for (const cards of sameRankSets(ctx, slice.hands[seat], room(slice, s))) moves.push({ action: 'attack', cards })
  } else if (slice.phase === 'defend') {
    for (const p of slice.bout) {
      if (p.defence) continue
      for (const d of slice.hands[seat]) if (beats(ctx, s, slice.trump, d, p.attack)) moves.push({ action: 'beat', cards: [d, p.attack] })
    }
    moves.push({ action: 'take' })
  } else if (slice.phase === 'throw' || slice.phase === 'pickup') {
    const action = slice.phase === 'throw' ? 'throw' : 'give'
    for (const id of addable(slice, seat, ctx, s)) moves.push({ action, cards: [id] })
    moves.push({ action: 'done' })
  }
  if (moves.length && canExchange(slice, seat, s)) moves.push({ action: 'exchange' })
  return moves
}

function apply(move, slice, seat, ctx, s) {
  if (move.action === 'exchange') {
    // The lowest trump goes under the stock, face up, and the turned card into the hand.
    const hands = slice.hands.map((h, i) => (i === seat ? [...h.filter(id => id !== slice.lowestTrump), slice.trumpCard] : h))
    const drawPile = [...slice.drawPile.slice(0, -1), slice.lowestTrump]
    return { ...slice, hands, drawPile, trumpCard: slice.lowestTrump, exchanged: true }
  }
  const without = (ids) => slice.hands.map((h, i) => (i === seat ? h.filter(id => !ids.includes(id)) : h))
  if (move.action === 'attack' || move.action === 'throw') {
    const bout = [...slice.bout, ...move.cards.map(attack => ({ attack, defence: null, by: seat }))]
    return { ...slice, hands: without(move.cards), bout, phase: 'defend', adder: null, next: slice.defender }
  }
  if (move.action === 'give') {
    const bout = [...slice.bout, ...move.cards.map(attack => ({ attack, defence: null, by: seat }))]
    return offerAdds({ ...slice, hands: without(move.cards), bout }, ctx, s, slice.adder)
  }
  if (move.action === 'beat') {
    const [d, a] = move.cards
    const bout = slice.bout.map(p => (p.attack === a ? { ...p, defence: d } : p))
    const next = { ...slice, hands: without([d]), bout }
    if (bout.some(p => !p.defence)) return next
    return offerAdds({ ...next, phase: 'throw' }, ctx, s, 0)
  }
  if (move.action === 'take') return offerAdds({ ...slice, phase: 'pickup' }, ctx, s, 0)
  if (move.action === 'done') return offerAdds(slice, ctx, s, slice.adder + 1)
  return slice
}

// --- how a computer seat plays ------------------------------------------------

// Spend the cheapest card: low before high, anything before a trump. Keep the
// trumps while the stock lasts, and take a cheap bout rather than spend a high
// trump on it early.
function policy(view, seat, moves, ctx, s) {
  const exchange = moves.find(m => m.action === 'exchange')
  if (exchange) return exchange
  const top = ordering(ctx.config).ranks.length - 1
  const cost = (id) => s.rankOf(id) + (suitOfId(ctx, id) === view.trump ? top + 1 : 0)
  const total = (m) => m.cards.reduce((n, id) => n + cost(id), 0)
  const by = (action) => moves.filter(m => m.action === action)
  const cheapest = (list) => list.reduce((a, b) => (total(b) / b.cards.length < total(a) / a.cards.length ? b : a))
  const stock = view.drawPile.length

  if (view.phase === 'attack') {
    // The lowest card, and with it the others of its rank when none is a trump.
    const singles = by('attack').filter(m => m.cards.length === 1)
    const low = cheapest(singles)
    const rank = rankOfId(ctx, low.cards[0])
    const all = by('attack').filter(m => m.cards.every(id => rankOfId(ctx, id) === rank && suitOfId(ctx, id) !== view.trump))
    return all.length ? all.reduce((a, b) => (b.cards.length > a.cards.length ? b : a)) : low
  }
  if (view.phase === 'defend') {
    const beat = by('beat')
    if (!beat.length) return moves.find(m => m.action === 'take')
    // Beat with the cheapest card that does it; take instead of spending a
    // high trump while the stock is still long.
    const best = beat.reduce((a, b) => (cost(b.cards[0]) < cost(a.cards[0]) ? b : a))
    const d = best.cards[0]
    const dear = suitOfId(ctx, d) === view.trump && s.rankOf(d) >= top - 2
    if (dear && stock > 8 && view.bout.length <= 2) return moves.find(m => m.action === 'take')
    return best
  }
  // Adding to a bout: only cheap cards, and none at all to a beaten-off bout late.
  const adding = by(view.phase === 'throw' ? 'throw' : 'give').filter(m => suitOfId(ctx, m.cards[0]) !== view.trump && s.rankOf(m.cards[0]) <= top - 3)
  return adding.length ? cheapest(adding) : moves.find(m => m.action === 'done')
}

// --- the shape ----------------------------------------------------------------

const SETTINGS = [
  { key: 'handSize', label: 'Cards held (dealt, and drawn back up to)', type: 'number', min: 1, max: 12, default: 6 },
  { key: 'boutLimit', label: 'Most attacking cards in a bout', type: 'number', min: 1, max: 12, default: 6 },
  { key: 'trumpExchange', label: 'The lowest trump may be swapped for the turned trump', type: 'boolean' },
  { key: 'neighboursFrom', label: "Only the defender's neighbours attack from this many players", type: 'number', min: 3, max: 12, hint: 'Blank: everyone but the defender may attack.' },
]

export const bouts = {
  settings: SETTINGS,

  init(base, ctx) {
    const s = settings(ctx)
    return deal({ seed: ctx.seed || 1, dealer: ctx.seats - 1, finished: null, durak: null }, ctx, s)
  },

  firstPlayer(slice) {
    return slice.next
  },

  legalMoves(slice, seat, ctx) {
    if (slice.phase === 'over') return []
    return legal(slice, seat, ctx, settings(ctx))
  },

  apply(move, slice, seat, ctx) {
    return apply(move, slice, seat, ctx, settings(ctx))
  },

  winner(slice) {
    return slice.finished
  },

  // Hands and the stock are private; the turned trump and the bout are face up.
  project(slice, seat) {
    return {
      ...slice,
      hands: slice.hands.map((h, i) => (i === seat ? h : h.map(() => null))),
      drawPile: slice.drawPile.map(() => null),
    }
  },

  table(view, ctx) {
    const name = (seat) => (ctx.displayNames || ctx.names)[seat] || `Player ${seat + 1}`
    const groups = []
    groups.push({ label: `Trumps: ${view.trump}${view.drawPile.length ? ` · ${view.drawPile.length} in the stock, this one last` : ' · the stock is gone'}`, cards: view.drawPile.length ? [view.trumpCard] : [] })
    if (view.phase === 'over') return groups
    const open = view.bout.filter(p => !p.defence).map(p => p.attack)
    const beaten = view.bout.filter(p => p.defence).flatMap(p => [p.attack, p.defence])
    const verb = view.phase === 'pickup' ? `${name(view.defender)} is taking the cards` : `${name(view.attacker)} attacks ${name(view.defender)}`
    groups.push({ label: open.length ? `${verb} · to beat` : verb, cards: open, selectable: view.phase === 'defend' })
    if (beaten.length) groups.push({ label: 'Beaten (each card, then the card on it)', cards: beaten })
    if (!view.bout.length && view.lastBout) {
      groups.push({ label: view.lastBout.beaten ? `${name(view.lastBout.defender)} beat off the last attack` : `${name(view.lastBout.defender)} picked up the last bout`, cards: [] })
    }
    return groups
  },

  describeSeat(view, seat) {
    const parts = [`${view.hands[seat].length} cards`]
    if (view.phase === 'over') {
      if (seat === view.durak) parts.push('the durak')
      else parts.push('out')
      return parts.join(' · ')
    }
    if (view.out.includes(seat)) return 'out'
    if (seat === view.attacker) parts.push('attacking')
    if (seat === view.defender) parts.push('defending')
    return parts.join(' · ')
  },

  result(slice, ctx) {
    if (slice.finished === null || slice.finished === undefined) return null
    const shown = ctx.displayNames || ctx.names
    if (slice.durak === null) return 'Nobody is left holding cards: a draw'
    return `${shown[slice.durak]} is the durak`
  },

  policy(view, seat, moves, ctx) {
    return policy(view, seat, moves, ctx, settings(ctx))
  },

  describe(move, ctx) {
    const shown = (id) => ctx.card(id)?.display || id
    if (move.action === 'attack') return `attacks with ${move.cards.map(shown).join(' ')}`
    if (move.action === 'beat') return `beats ${shown(move.cards[1])} with ${shown(move.cards[0])}`
    if (move.action === 'throw') return `throws in ${shown(move.cards[0])}`
    if (move.action === 'give') return `gives ${shown(move.cards[0])}`
    if (move.action === 'take') return 'takes the cards'
    if (move.action === 'exchange') return 'swaps the lowest trump for the turned card'
    return 'done'
  },
}
