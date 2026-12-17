import { createRng } from '../../../../core/index.js'
import { rankName, suitName } from '../cards.js'

// Trump points: partnership trick-taking for card points in which trumps rank
// and score differently from the other suits (Belote, engine#239). One player
// takes a contract by choosing trumps, and their side must score at least as
// much as the other.
//
//     game: trump-points
//     rankOrder:  [7, 8, 9, J, Q, K, 10, A]     # the other suits, low to high
//     trumpOrder: [7, 8, Q, K, 10, A, 9, J]     # trumps, low to high
//     values:      { A: 11, 10: 10, K: 4, Q: 3, J: 2 }
//     trumpValues: { J: 20, 9: 14, A: 11, 10: 10, K: 4, Q: 3 }
//     lastTrick: 10            # dix de der
//     capot: 100               # in place of lastTrick, for a side taking every trick
//     dealBefore: [3, 2]       # packets dealt before the bidding; then a card turned
//     dealAfter: { taker: 2, others: 3 }   # the rest, once someone has taken
//     partnerships: [[0, 2], [1, 3]]
//     declarations:
//       sequenceOrder: [7, 8, 9, 10, J, Q, K, A]
//       sequences: { 3: 20, 4: 50, 5: 100 }  # a longer run counts as the longest
//       squares: { J: 200, 9: 150, A: 100, 10: 100, K: 100, Q: 100 }
//       royal: 20              # the King and Queen of trumps in one hand
//     target: 1000
//
// The bidding: "starting with the player on the dealer's right, each player in
// turn either passes or takes, accepting the suit of the turned-up card as
// trumps"; if all pass, a second round to name any other suit; if all pass
// again, the next player deals. The taker picks up the turned card.
//
// The play: follow suit; on a trump lead, beat the highest trump if able;
// unable to follow with an opponent winning, trump, overtrumping if able and
// otherwise playing a lower trump; with a partner winning, any card.
//
// Seats are numbered in the order of play, so the seat after the dealer is the
// one on their right in a game played counter-clockwise.

function settings(ctx) {
  const c = ctx.config
  const order = (list) => new Map((list || []).map((r, i) => [rankName(r), i]))
  const values = (map) => new Map(Object.entries(map || {}).map(([r, v]) => [rankName(r), Number(v)]))
  const names = ctx.names
  const seatOf = (n) => (typeof n === 'number' ? n : names.indexOf(n))
  const teams = (c.partnerships || [[0, 2], [1, 3]]).map(t => t.map(seatOf))
  const d = c.declarations || null
  return {
    plain: order(c.rankOrder),
    trumpOrder: order(c.trumpOrder || c.rankOrder),
    values: values(c.values),
    trumpValues: values(c.trumpValues || c.values),
    lastTrick: Number(c.lastTrick ?? 10),
    capot: Number(c.capot ?? 100),
    before: c.dealBefore || [3, 2],
    after: { taker: Number(c.dealAfter?.taker ?? 2), others: Number(c.dealAfter?.others ?? 3) },
    teams,
    sideOf: (seat) => teams.findIndex(t => t.includes(seat)),
    declarations: d && {
      sequenceOrder: order(d.sequenceOrder),
      sequences: Object.entries(d.sequences || {}).map(([n, v]) => [Number(n), Number(v)]).sort((a, b) => b[0] - a[0]),
      squares: values(d.squares),
      royal: Number(d.royal ?? 0),
    },
    target: Number(c.target ?? 1000),
  }
}

const isTrump = (ctx, id, trump) => ctx.card(id).suit === trump
const strength = (ctx, s, id, trump) => (isTrump(ctx, id, trump) ? 100 + s.trumpOrder.get(ctx.card(id).rank) : s.plain.get(ctx.card(id).rank))
const pointsOf = (ctx, s, id, trump) => (isTrump(ctx, id, trump) ? s.trumpValues : s.values).get(ctx.card(id).rank) || 0

export function trickWinner(ctx, s, trick, trump) {
  const led = ctx.card(trick[0].card).suit
  let best = trick[0]
  for (const play of trick.slice(1)) {
    const a = ctx.card(play.card), b = ctx.card(best.card)
    const aT = a.suit === trump, bT = b.suit === trump
    if (aT && !bT) best = play
    else if (aT === bT && a.suit === b.suit && strength(ctx, s, play.card, trump) > strength(ctx, s, best.card, trump)) best = play
    else if (!aT && !bT && a.suit === led && b.suit !== led) best = play
  }
  return best.seat
}

// The cards a seat may play to the trick as it stands.
export function playable(ctx, s, hand, trick, seat, trump) {
  if (!trick.length) return hand
  const suit = (id) => ctx.card(id).suit
  const led = suit(trick[0].card)
  const trumps = hand.filter(id => suit(id) === trump)
  const highestTrump = Math.max(-1, ...trick.filter(p => suit(p.card) === trump).map(p => strength(ctx, s, p.card, trump)))
  const over = trumps.filter(id => strength(ctx, s, id, trump) > highestTrump)
  if (led === trump) {
    if (!trumps.length) return hand
    return over.length ? over : trumps
  }
  const following = hand.filter(id => suit(id) === led)
  if (following.length) return following
  const winner = trickWinner(ctx, s, trick, trump)
  if (s.sideOf(winner) === s.sideOf(seat)) return hand
  if (!trumps.length) return hand
  return over.length ? over : trumps
}

// --- declarations ---------------------------------------------------------

// What a hand declares: its squares, then runs in what is left, since "no card
// may be used in two declarations".
export function declarationsOf(ctx, s, hand, trump) {
  const d = s.declarations
  if (!d) return []
  const out = []
  const used = new Set()
  const byRank = new Map()
  for (const id of hand) byRank.set(ctx.card(id).rank, [...(byRank.get(ctx.card(id).rank) || []), id])
  for (const [rank, cards] of byRank) {
    if (cards.length === 4 && d.squares.get(rank)) {
      out.push({ kind: 'square', value: d.squares.get(rank), top: d.sequenceOrder.get(rank) ?? 0, trump: false, cards })
      cards.forEach(id => used.add(id))
    }
  }
  const suits = new Map()
  for (const id of hand) if (!used.has(id)) suits.set(ctx.card(id).suit, [...(suits.get(ctx.card(id).suit) || []), id])
  for (const [suit, cards] of suits) {
    const sorted = cards.filter(id => d.sequenceOrder.has(ctx.card(id).rank)).sort((a, b) => d.sequenceOrder.get(ctx.card(a).rank) - d.sequenceOrder.get(ctx.card(b).rank))
    let run = []
    const close = () => {
      const counted = d.sequences.find(([n]) => run.length >= n)
      if (counted) out.push({ kind: 'sequence', value: counted[1], top: d.sequenceOrder.get(ctx.card(run[run.length - 1]).rank), trump: suit === trump, cards: run })
      run = []
    }
    for (const id of sorted) {
      if (run.length && d.sequenceOrder.get(ctx.card(id).rank) !== d.sequenceOrder.get(ctx.card(run[run.length - 1]).rank) + 1) close()
      run.push(id)
    }
    close()
  }
  return out
}

// Which declaration is better: "a higher value beats a lower one, and a square
// beats a sequence of five. Between equal sequences, the one with the higher
// top card wins; if they are still equal, one in trumps wins". Positive when
// `a` is better; zero leaves it to the order of play.
function compare(a, b) {
  return (a.value - b.value) || ((a.kind === 'square') - (b.kind === 'square')) || (a.top - b.top) || (a.trump - b.trump)
}

// The side whose declarations score, or null when neither side has any.
function bestSide(s, declared, dealer, seats) {
  let best = null
  for (let k = 1; k <= seats; k++) {
    const seat = (dealer + k) % seats
    for (const dec of declared[seat]) if (!best || compare(dec, best.dec) > 0) best = { dec, seat }
  }
  return best ? s.sideOf(best.seat) : null
}

// --- scoring --------------------------------------------------------------

// The deal's score for each side, as the page gives it: card points with the
// last trick, the declarations of the side that holds the best, and the King
// and Queen of trumps whatever else; the taker's side must have at least as
// many as the other or the other side takes everything.
export function scoreDeal(slice, ctx, s) {
  const seats = ctx.seats
  const sides = s.teams.length
  const tricksOf = slice.tricksWon
  const cards = Array(sides).fill(0)
  for (const t of slice.taken) cards[s.sideOf(t.winner)] += t.cards.reduce((n, id) => n + pointsOf(ctx, s, id, slice.trump), 0)
  const allTricks = tricksOf.findIndex(n => n === slice.taken.length)
  const last = slice.taken[slice.taken.length - 1]
  if (allTricks >= 0) cards[allTricks] += s.capot
  else if (last) cards[s.sideOf(last.winner)] += s.lastTrick

  // "The side that took no tricks loses its declarations except Belote-Rebelote."
  const declared = slice.declared.map((list, seat) => (allTricks >= 0 && s.sideOf(seat) !== allTricks ? [] : list))
  const scoring = bestSide(s, declared, slice.dealer, seats)
  const decl = Array(sides).fill(0)
  if (scoring !== null) declared.forEach((list, seat) => { if (s.sideOf(seat) === scoring) decl[scoring] += list.reduce((n, x) => n + x.value, 0) })
  const royal = Array(sides).fill(0)
  if (slice.royal !== null && slice.royal !== undefined) royal[s.sideOf(slice.royal)] += s.declarations?.royal || 0

  const totals = cards.map((c, i) => c + decl[i] + royal[i])
  const taker = s.sideOf(slice.taker)
  const other = 1 - taker
  const made = totals[taker] >= totals[other]
  const delta = made
    ? totals
    : (() => {
        // Dedans: "the other side scores 162 plus every declaration made by either side".
        const out = Array(sides).fill(0)
        out[other] = cards.reduce((a, b) => a + b, 0) + decl.reduce((a, b) => a + b, 0) + royal.reduce((a, b) => a + b, 0)
        return out
      })()
  return { delta, totals, made, cards, decl, royal, capot: allTricks }
}

// --- the deal and the bidding ----------------------------------------------

const SUITS = ['clubs', 'diamonds', 'hearts', 'spades']

function dealHand(slice, dealNo, ctx, s) {
  const seats = ctx.seats
  const dealer = (seats - 1 + dealNo) % seats
  const pool = createRng((slice.seed ^ Math.imul(dealNo + 1, 0x9E3779B1)) >>> 0).shuffle(ctx.deck.map(c => c.id))
  const hands = Array.from({ length: seats }, () => [])
  for (const packet of s.before) for (let p = 1; p <= seats; p++) hands[(dealer + p) % seats].push(...pool.splice(0, packet))
  const upcard = pool.shift()
  return {
    ...slice,
    deal: dealNo,
    dealer,
    hands,
    drawPile: pool,
    community: [],
    upcard,
    trump: null,
    taker: null,
    phase: 'bid',
    round: 1,
    passes: 0,
    trick: [],
    lastTrick: null,
    taken: [],
    tricksWon: Array(s.teams.length).fill(0),
    declared: hands.map(() => []),
    royal: null,
    next: (dealer + 1) % seats,
  }
}

// Once someone takes: the turned card to the taker, then the rest of the pack
// from the dealer's right, two to the taker and three to everyone else.
function startPlay(slice, taker, trump, ctx, s) {
  const seats = ctx.seats
  const pool = [...slice.drawPile]
  const hands = slice.hands.map((h, i) => (i === taker ? [...h, slice.upcard] : [...h]))
  for (let p = 1; p <= seats; p++) {
    const seat = (slice.dealer + p) % seats
    hands[seat].push(...pool.splice(0, seat === taker ? s.after.taker : s.after.others))
  }
  const declared = hands.map(h => declarationsOf(ctx, s, h, trump))
  const royal = hands.findIndex(h => h.includes(`${trump}_K`) && h.includes(`${trump}_Q`))
  return {
    ...slice, hands, drawPile: pool, trump, taker, phase: 'play', declared,
    royal: s.declarations?.royal && royal >= 0 ? royal : null,
    next: (slice.dealer + 1) % seats,
  }
}

function bidMoves(slice) {
  if (slice.round === 1) return [{ action: 'take' }, { action: 'pass' }]
  const turned = slice.upcard.split('_')[0]
  return [...SUITS.filter(x => x !== turned).map(value => ({ action: 'call', value })), { action: 'pass' }]
}

function bid(move, slice, seat, ctx, s) {
  const seats = ctx.seats
  if (move.action === 'take') return startPlay(slice, seat, slice.upcard.split('_')[0], ctx, s)
  if (move.action === 'call') return startPlay(slice, seat, suitName(move.value), ctx, s)
  const passes = slice.passes + 1
  if (passes < seats) return { ...slice, passes, next: (seat + 1) % seats }
  // Both rounds passed: the cards are gathered and the next player deals.
  if (slice.round === 2) return dealHand(slice, slice.deal + 1, ctx, s)
  return { ...slice, round: 2, passes: 0, next: (slice.dealer + 1) % seats }
}

// --- the play ---------------------------------------------------------------

function playCard(move, slice, seat, ctx, s) {
  const id = move.cards[0]
  const hands = slice.hands.map((h, i) => (i === seat ? h.filter(c => c !== id) : h))
  const trick = [...slice.trick, { seat, card: id }]
  if (trick.length < ctx.seats) return { ...slice, hands, trick, next: (seat + 1) % ctx.seats }
  const winner = trickWinner(ctx, s, trick, slice.trump)
  const tricksWon = slice.tricksWon.map((n, i) => (i === s.sideOf(winner) ? n + 1 : n))
  const taken = [...slice.taken, { winner, cards: trick.map(p => p.card) }]
  const after = { ...slice, hands, trick: [], lastTrick: { plays: trick, winner }, taken, tricksWon, next: winner }
  if (hands.some(h => h.length)) return after

  const score = scoreDeal(after, ctx, s)
  const scores = slice.scores.map((v, i) => v + score.delta[i])
  const lastDeal = { ...score, taker: slice.taker, trump: slice.trump }
  const reached = scores.map((v, i) => (v >= s.target ? i : -1)).filter(i => i >= 0)
  // "If both teams reach 1,000 in the same deal, the game is a draw."
  if (reached.length > 1) return { ...after, scores, lastDeal, phase: 'over', finished: 'draw', winningSide: null, next: null }
  if (reached.length === 1) return { ...after, scores, lastDeal, phase: 'over', finished: s.teams[reached[0]][0], winningSide: reached[0], next: null }
  return dealHand({ ...after, scores, lastDeal }, slice.deal + 1, ctx, s)
}

// --- how a computer seat plays ------------------------------------------------

// Take with a hand worth it in that suit: the Jack and 9 of trumps count most,
// then the Ace, other trumps and Aces beside them.
function handWorth(ctx, s, hand, suit) {
  let worth = 0
  for (const id of hand) {
    const c = ctx.card(id)
    if (c.suit === suit) worth += c.rank === 'J' ? 3 : c.rank === '9' ? 2 : c.rank === 'A' ? 1.2 : 0.6
    else if (c.rank === 'A') worth += 0.8
  }
  return worth
}

function policy(view, seat, moves, ctx, s) {
  const hand = view.hands[seat]
  if (view.phase === 'bid') {
    if (view.round === 1) {
      const suit = ctx.card(view.upcard).suit
      return handWorth(ctx, s, [...hand, view.upcard], suit) >= 5 ? moves.find(m => m.action === 'take') : moves.find(m => m.action === 'pass')
    }
    const calls = moves.filter(m => m.action === 'call')
    const best = calls.reduce((a, b) => (handWorth(ctx, s, hand, suitName(b.value)) > handWorth(ctx, s, hand, suitName(a.value)) ? b : a))
    return handWorth(ctx, s, hand, suitName(best.value)) >= 4.6 ? best : moves.find(m => m.action === 'pass')
  }
  const options = moves.map(m => m.cards[0])
  const play = (id) => moves.find(m => m.cards[0] === id)
  const pts = (id) => pointsOf(ctx, s, id, view.trump)
  const str = (id) => strength(ctx, s, id, view.trump)
  const cheapest = (ids) => [...ids].sort((a, b) => pts(a) - pts(b) || str(a) - str(b))[0]
  if (!view.trick.length) {
    // Lead a plain Ace, or draw trumps when holding the top trump; else cheaply.
    const aces = options.filter(id => !isTrump(ctx, id, view.trump) && ctx.card(id).rank === 'A')
    if (aces.length) return play(aces[0])
    const top = options.find(id => isTrump(ctx, id, view.trump) && ctx.card(id).rank === 'J')
    if (top && s.sideOf(seat) === s.sideOf(view.taker)) return play(top)
    return play(cheapest(options.filter(id => !isTrump(ctx, id, view.trump)).length ? options.filter(id => !isTrump(ctx, id, view.trump)) : options))
  }
  const winning = options.filter(id => trickWinner(ctx, s, [...view.trick, { seat, card: id }], view.trump) === seat)
  const partnerAhead = s.sideOf(trickWinner(ctx, s, view.trick, view.trump)) === s.sideOf(seat)
  const last = view.trick.length === ctx.seats - 1
  if (partnerAhead && last) {
    // Give the partner's trick the most points that are not trumps.
    const plain = options.filter(id => !isTrump(ctx, id, view.trump))
    return play((plain.length ? plain : options).reduce((a, b) => (pts(b) > pts(a) ? b : a)))
  }
  if (partnerAhead) return play(cheapest(options))
  if (winning.length) return play([...winning].sort((a, b) => str(a) - str(b))[0])
  return play(cheapest(options))
}

// --- the shape ----------------------------------------------------------------

const SETTINGS = [
  { key: 'lastTrick', label: 'Points for the last trick', type: 'number', min: 0, max: 100, default: 10 },
  { key: 'capot', label: 'Points for the last trick when one side takes them all', type: 'number', min: 0, max: 500, default: 100 },
  { key: 'target', label: 'Game to', type: 'number', min: 1, max: 10000, default: 1000 },
]

const SYMBOL = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' }

export const trumpPoints = {
  groupsBySuit: true,
  settings: SETTINGS,

  init(base, ctx) {
    const s = settings(ctx)
    return dealHand({ seed: ctx.seed || 1, scores: Array(s.teams.length).fill(0), finished: null, lastDeal: null }, 0, ctx, s)
  },

  firstPlayer(slice) {
    return slice.next
  },

  legalMoves(slice, seat, ctx) {
    const s = settings(ctx)
    if (slice.phase === 'bid') return bidMoves(slice)
    if (slice.phase !== 'play') return []
    return playable(ctx, s, slice.hands[seat], slice.trick, seat, slice.trump).map(id => ({ action: 'play', cards: [id] }))
  },

  apply(move, slice, seat, ctx) {
    const s = settings(ctx)
    if (slice.phase === 'bid') return bid(move, slice, seat, ctx, s)
    return playCard(move, slice, seat, ctx, s)
  },

  winner(slice) {
    return slice.finished
  },

  // Hands and the rest of the pack are private; the turned card and the tricks
  // are face up, and so are declarations once play has begun.
  project(slice, seat) {
    return {
      ...slice,
      hands: slice.hands.map((h, i) => (i === seat ? h : h.map(() => null))),
      drawPile: slice.drawPile.map(() => null),
    }
  },

  table(view, ctx) {
    const s = settings(ctx)
    const name = (seat) => ctx.names[seat] || `Player ${seat + 1}`
    const groups = []
    if (view.phase === 'bid') {
      groups.push({ label: view.round === 1 ? 'Turned up: take it for trumps, or pass' : `Name trumps (not ${SYMBOL[ctx.card(view.upcard).suit]}), or pass`, cards: [view.upcard] })
    } else if (view.taker !== null) {
      groups.push({ label: `${name(view.taker)} took ${SYMBOL[view.trump]}`, cards: [] })
    }
    if (view.phase === 'play' && view.taken.length === 0 && !view.trick.length) {
      const said = view.declared.map((list, seat) => (list.length ? `${name(seat)}: ${list.map(d => `${d.kind === 'square' ? 'square' : `run of ${d.cards.length}`} (${d.value})`).join(', ')}` : null)).filter(Boolean)
      if (said.length) groups.push({ label: `Declarations · ${said.join(' · ')}`, cards: [] })
    }
    if (view.trick.length) groups.push({ label: `Led by ${name(view.trick[0].seat)}`, cards: view.trick.map(p => p.card) })
    else if (view.lastTrick) groups.push({ label: `Last trick to ${name(view.lastTrick.winner)}`, cards: view.lastTrick.plays.map(p => p.card) })
    if (view.lastDeal && view.phase === 'bid') {
      const d = view.lastDeal
      groups.push({ label: `Last deal: ${d.totals.join('–')}${d.made ? '' : ' · the taker went inside'}${d.capot >= 0 ? ' · capot' : ''} · scored ${d.delta.join('–')}`, cards: [] })
    }
    return groups
  },

  describeSeat(view, seat, ctx) {
    const s = settings(ctx)
    const side = s.sideOf(seat)
    const parts = [`${view.tricksWon[side]} tricks`, `score ${view.scores[side]}`]
    if (seat === view.taker) parts.push('taker')
    if (seat === view.dealer) parts.push('dealer')
    return parts.join(' · ')
  },

  result(slice, ctx) {
    if (slice.finished === null || slice.finished === undefined) return null
    const s = settings(ctx)
    const shown = ctx.displayNames || ctx.names
    if (slice.finished === 'draw') return `Both sides reached ${s.target}: a draw, ${slice.scores.join('–')}`
    return `${s.teams[slice.winningSide].map(i => shown[i]).join(' & ')} win, ${slice.scores.join('–')}`
  },

  policy(view, seat, moves, ctx) {
    return policy(view, seat, moves, ctx, settings(ctx))
  },

  describe(move, ctx) {
    if (move.action === 'take') return 'takes'
    if (move.action === 'call') return `takes in ${move.value}`
    if (move.action === 'pass') return 'passes'
    return move.cards.map(id => ctx.card(id)?.display || id).join(' ')
  },
}
