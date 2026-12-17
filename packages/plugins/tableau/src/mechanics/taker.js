import { createRng } from '../../../../core/index.js'

// Taker: one player takes a contract and plays alone against the rest, needing
// a target of card points that depends on how many of the special cards (the
// oudlers) they capture (French Tarot, engine#239).
//
//     game: taker
//     packet: 3                # cards dealt at a time; the whole pack is dealt
//     dog: 6                   # cards set aside face down
//     contracts:               # low to high
//       - { name: Petite, multiplier: 1, dog: exchange }   # shown, taken, six discarded
//       - { name: Garde, multiplier: 2, dog: exchange }
//       - { name: Garde sans le chien, multiplier: 4, dog: taker }     # unseen, to the taker
//       - { name: Garde contre le chien, multiplier: 6, dog: defence } # unseen, to the defence
//     oudlers: [trumps_1, trumps_21, excuse]
//     targets: { 3: 36, 2: 41, 1: 51, 0: 56 }
//     cardPoints: { oudler: 4.5, K: 4.5, Q: 3.5, C: 2.5, J: 1.5, other: 0.5 }
//     base: 25
//     petitAuBout: 10          # to the side taking the last trick with the 1 of trumps in it
//     handfuls: { 10: 20, 13: 30, 15: 40 }   # trumps shown: bonus
//     slam: { announced: 400, failed: -200, unannounced: 200 }
//     petitSec: true           # a hand whose only trump is the 1, without the
//                              # Excuse, is thrown in and the next player deals
//     deals: 4                 # deals in a game; the highest running score wins
//
// The play, from the page: follow suit; unable to, trump; on a trump lead,
// trump; whenever a trump is played, beat the highest trump in the trick if
// able, else play a lower one; with neither, any card. The Excuse may be played
// to any trick; it does not win (except led to the last trick by a side that
// has won every other) and its owner keeps it, giving a half-point card in
// exchange. Played to the last trick it goes to the other side.
//
// Points are counted in halves, so every sum here is an integer.

const TRUMP = 'trumps'
const EXCUSE = 'excuse'

function settings(ctx) {
  const c = ctx.config
  const pts = c.cardPoints || { oudler: 4.5, K: 4.5, Q: 3.5, C: 2.5, J: 1.5, other: 0.5 }
  const oudlers = new Set(c.oudlers || ['trumps_1', 'trumps_21', EXCUSE])
  return {
    packet: Number(c.packet ?? 3),
    dog: Number(c.dog ?? 6),
    contracts: (c.contracts || []).map(k => ({ name: k.name, multiplier: Number(k.multiplier), dog: k.dog })),
    oudlers,
    targets: new Map(Object.entries(c.targets || {}).map(([n, t]) => [Number(n), Number(t)])),
    halves: (id) => {
      if (oudlers.has(id)) return Math.round(Number(pts.oudler) * 2)
      const card = ctx.card(id)
      const v = card.suit !== TRUMP && card.suit !== EXCUSE && pts[card.rank] !== undefined ? pts[card.rank] : pts.other
      return Math.round(Number(v) * 2)
    },
    base: Number(c.base ?? 25),
    petitAuBout: Number(c.petitAuBout ?? 10),
    handfuls: Object.entries(c.handfuls || {}).map(([n, b]) => [Number(n), Number(b)]).sort((a, b) => a[0] - b[0]),
    slam: { announced: 400, failed: -200, unannounced: 200, ...(c.slam || {}) },
    petitSec: !!c.petitSec,
    deals: Number(c.deals ?? 4),
  }
}

const suitOf = (ctx, id) => ctx.card(id).suit
const isTrump = (ctx, id) => suitOf(ctx, id) === TRUMP
const strengthOf = (ctx, id) => ctx.card(id).rankValue

// The suit a trick asks for: its first card that is not the Excuse.
function ledSuit(ctx, trick) {
  const first = trick.find(p => p.card !== EXCUSE)
  return first ? suitOf(ctx, first.card) : null
}

// The seat winning the trick as it stands; the Excuse never wins it here.
export function trickWinner(ctx, trick) {
  const led = ledSuit(ctx, trick)
  let best = null
  for (const play of trick) {
    if (play.card === EXCUSE) continue
    if (!best) { best = play; continue }
    const a = suitOf(ctx, play.card), b = suitOf(ctx, best.card)
    if (a === TRUMP && b !== TRUMP) best = play
    else if (a === b && strengthOf(ctx, play.card) > strengthOf(ctx, best.card)) best = play
    else if (a === led && b !== led && b !== TRUMP) best = play
  }
  return best ? best.seat : trick[0].seat
}

// The cards a seat may play to the trick as it stands.
export function playable(ctx, hand, trick) {
  const excuse = hand.filter(id => id === EXCUSE)
  const cards = hand.filter(id => id !== EXCUSE)
  const led = ledSuit(ctx, trick)
  if (!led) return hand
  const trumps = cards.filter(id => isTrump(ctx, id))
  const top = Math.max(0, ...trick.filter(p => p.card !== EXCUSE && isTrump(ctx, p.card)).map(p => strengthOf(ctx, p.card)))
  const over = trumps.filter(id => strengthOf(ctx, id) > top)
  const trumping = over.length ? over : trumps
  if (led !== TRUMP) {
    const following = cards.filter(id => suitOf(ctx, id) === led)
    if (following.length) return [...following, ...excuse]
  }
  if (trumps.length) return [...trumping, ...excuse]
  return hand
}

// --- the deal, the bidding and the dog ----------------------------------------

// "A player whose only trump is the 1, and who does not hold the Excuse."
const petitSec = (ctx, hand) => !hand.includes(EXCUSE) && hand.filter(id => isTrump(ctx, id)).length === 1 && hand.includes('trumps_1')

function dealHand(slice, dealNo, ctx, s) {
  const seats = ctx.seats
  const dealer = (seats - 1 + dealNo) % seats
  const pool = createRng((slice.seed ^ Math.imul(dealNo + 1, 0x9E3779B1)) >>> 0).shuffle(ctx.deck.map(c => c.id))
  const dog = pool.splice(0, s.dog)
  const hands = Array.from({ length: seats }, () => [])
  while (pool.length) for (let p = 1; p <= seats && pool.length; p++) hands[(dealer + p) % seats].push(...pool.splice(0, s.packet))
  // A petit sec throws the hand in: the next player deals.
  if (s.petitSec && hands.some(h => petitSec(ctx, h))) return dealHand({ ...slice, thrownIn: (slice.thrownIn || 0) + 1 }, dealNo + 1, ctx, s)
  return {
    ...slice,
    deal: dealNo,
    dealer,
    hands,
    dog,
    dogShown: [],
    shownTrumps: [],
    piles: [[], []],
    community: [],
    drawPile: [],
    phase: 'bid',
    bids: Array(seats).fill(null),
    contract: null,
    taker: null,
    slamAnnounced: false,
    handfuls: [],
    trick: [],
    lastTrick: null,
    trickNo: 0,
    tricksWon: [0, 0],
    excuse: null,
    handfulShown: Array(seats).fill(false),
    next: (dealer + 1) % seats,
  }
}

// Side 0 is the taker, side 1 the defence.
const sideOf = (slice, seat) => (seat === slice.taker ? 0 : 1)

function bidMoves(slice, s) {
  const high = Math.max(-1, ...slice.bids.filter(b => b !== null && b >= 0))
  const out = s.contracts.map((k, i) => ({ action: 'bid', value: k.name, contract: i })).filter(m => m.contract > high)
  out.push({ action: 'pass' })
  return out
}

function bid(move, slice, seat, ctx, s) {
  const bids = slice.bids.map((b, i) => (i === seat ? (move.action === 'pass' ? -1 : move.contract) : b))
  if (bids.some(b => b === null)) return { ...slice, bids, next: (seat + 1) % ctx.seats }
  const high = Math.max(...bids)
  // All four passed: the cards are thrown in and the next player deals.
  if (high < 0) return dealHand({ ...slice, lastDeal: { passedOut: true } }, slice.deal + 1, ctx, s)
  const taker = bids.indexOf(high)
  const contract = s.contracts[high]
  const made = { ...slice, bids, taker, contract: high }
  if (contract.dog === 'exchange') {
    // The dog is turned up for everyone, taken into hand, and six discarded.
    const hands = made.hands.map((h, i) => (i === taker ? [...h, ...slice.dog] : h))
    return { ...made, hands, dogShown: [...slice.dog], dog: [], phase: 'discard', next: taker }
  }
  const piles = contract.dog === 'taker' ? [[...slice.dog], []] : [[], [...slice.dog]]
  return announce({ ...made, piles, dog: [] })
}

// The cards the taker may discard: no King, Excuse or trump, unless there are
// not enough others, and then trumps but never an oudler.
function discardable(ctx, s, hand, still) {
  const plain = hand.filter(id => id !== EXCUSE && !isTrump(ctx, id) && ctx.card(id).rank !== 'K')
  if (plain.length >= still) return plain
  return [...plain, ...hand.filter(id => isTrump(ctx, id) && !s.oudlers.has(id))]
}

function discard(move, slice, seat, ctx, s) {
  const id = move.cards[0]
  const hands = slice.hands.map((h, i) => (i === seat ? h.filter(c => c !== id) : h))
  const piles = [[...slice.piles[0], id], slice.piles[1]]
  const shownTrumps = isTrump(ctx, id) ? [...slice.shownTrumps, id] : slice.shownTrumps
  const after = { ...slice, hands, piles, shownTrumps }
  return piles[0].length < s.dog ? after : announce(after)
}

// Before the first lead the taker may announce a slam.
function announce(slice) {
  return { ...slice, phase: 'announce', next: slice.taker }
}

function startPlay(slice, ctx) {
  return { ...slice, phase: 'play', next: (slice.dealer + 1) % ctx.seats }
}

// --- the play -------------------------------------------------------------------

// The handfuls a seat may show: each size its trumps reach, the Excuse counting.
function handfulsFor(ctx, s, hand) {
  const trumps = hand.filter(id => isTrump(ctx, id) || id === EXCUSE).length
  return s.handfuls.filter(([n]) => trumps >= n)
}

function playCard(move, slice, seat, ctx, s) {
  const seats = ctx.seats
  const id = move.cards[0]
  const hands = slice.hands.map((h, i) => (i === seat ? h.filter(c => c !== id) : h))
  const trick = [...slice.trick, { seat, card: id }]
  if (trick.length < seats) return { ...slice, hands, trick, next: (seat + 1) % seats }

  const last = hands.every(h => !h.length)
  let winner = trickWinner(ctx, trick)
  const excusePlay = trick.find(p => p.card === EXCUSE)
  // Led to the last trick by a side that has won every other, the Excuse wins.
  if (last && trick[0].card === EXCUSE && slice.tricksWon[sideOf(slice, trick[0].seat)] === slice.trickNo && slice.trickNo > 0) winner = trick[0].seat
  const winSide = sideOf(slice, winner)
  const piles = [[...slice.piles[0]], [...slice.piles[1]]]
  let excuse = slice.excuse
  if (excusePlay && excusePlay.seat !== winner) {
    const owner = sideOf(slice, excusePlay.seat)
    // Its owner keeps it and owes the winners a half-point card; played to the
    // last trick it goes to the other side.
    if (last) piles[1 - owner].push(EXCUSE)
    else {
      piles[owner].push(EXCUSE)
      if (owner !== winSide) excuse = { owner, to: winSide }
    }
    piles[winSide].push(...trick.filter(p => p.card !== EXCUSE).map(p => p.card))
  } else {
    piles[winSide].push(...trick.map(p => p.card))
  }
  const tricksWon = slice.tricksWon.map((n, i) => (i === winSide ? n + 1 : n))
  const after = { ...slice, hands, piles, tricksWon, excuse, trick: [], lastTrick: { plays: trick, winner }, trickNo: slice.trickNo + 1, next: winner }
  if (!last) return after
  return endDeal(after, ctx, s)
}

// --- scoring ----------------------------------------------------------------------

// The deal's score from the taker's side, per defender, as the page gives it:
// (base + difference + petit au bout) x multiplier + handful + slam, won or
// lost. The taker wins or loses it from each defender.
export function scoreDeal(slice, ctx, s) {
  const halves = (pile) => pile.reduce((n, id) => n + s.halves(id), 0)
  const pts = [halves(slice.piles[0]), halves(slice.piles[1])]
  // The half-point card owed for the Excuse, if the owner has one to give.
  if (slice.excuse) {
    const { owner, to } = slice.excuse
    if (slice.piles[owner].some(id => id !== EXCUSE && s.halves(id) === 1)) { pts[owner] -= 1; pts[to] += 1 }
  }
  const oudlers = slice.piles[0].filter(id => s.oudlers.has(id)).length
  const target = s.targets.get(oudlers)
  const diffHalves = pts[0] - target * 2
  const won = diffHalves >= 0
  // A half point left over goes to the side that wins the deal.
  const difference = Math.ceil(Math.abs(diffHalves) / 2)
  const contract = s.contracts[slice.contract]
  const lastPlays = slice.lastTrick.plays.map(p => p.card)
  const petit = lastPlays.includes('trumps_1') ? (sideOf(slice, slice.lastTrick.winner) === 0 ? s.petitAuBout : -s.petitAuBout) : 0
  const handful = slice.handfuls.reduce((n, h) => n + h.bonus, 0)
  const all = slice.tricksWon[0] === slice.trickNo
  const none = slice.tricksWon[0] === 0
  const slam = slice.slamAnnounced ? (all ? s.slam.announced : s.slam.failed) : all ? s.slam.unannounced : none ? -s.slam.unannounced : 0
  const each = (won ? 1 : -1) * (s.base + difference) * contract.multiplier + petit * contract.multiplier + (won ? handful : -handful) + slam
  return { each, won, points: pts.map(h => h / 2), oudlers, target, difference, petit, handful, slam, contract: contract.name }
}

function endDeal(slice, ctx, s) {
  const score = scoreDeal(slice, ctx, s)
  const scores = slice.scores.map((v, i) => (i === slice.taker ? v + score.each * (ctx.seats - 1) : v - score.each))
  const played = (slice.played || 0) + 1
  const lastDeal = { ...score, taker: slice.taker }
  if (played < s.deals) return dealHand({ ...slice, scores, played, lastDeal }, slice.deal + 1, ctx, s)
  const best = Math.max(...scores)
  const leaders = scores.map((v, i) => (v === best ? i : -1)).filter(i => i >= 0)
  return { ...slice, scores, played, lastDeal, phase: 'over', finished: leaders.length === 1 ? leaders[0] : 'draw', next: null }
}

// --- how a computer seat plays ------------------------------------------------------

// A hand's worth for bidding, after the usual count: oudlers, trumps, Kings.
function bidWorth(ctx, hand) {
  const trumps = hand.filter(id => isTrump(ctx, id)).length
  let worth = trumps * 2
  if (hand.includes('trumps_21')) worth += 10
  if (hand.includes(EXCUSE)) worth += 8
  if (hand.includes('trumps_1')) worth += trumps >= 5 ? 7 : 2
  for (const id of hand) {
    const c = ctx.card(id)
    if (c.suit !== TRUMP && c.suit !== EXCUSE) worth += c.rank === 'K' ? 6 : c.rank === 'Q' ? 3 : c.rank === 'C' ? 2 : 0
  }
  return worth
}

const BID_AT = [40, 56, 70, 80]

function policy(view, seat, moves, ctx, s) {
  const hand = view.hands[seat]
  if (view.phase === 'bid') {
    const worth = bidWorth(ctx, hand)
    const bids = moves.filter(m => m.action === 'bid' && worth >= (BID_AT[m.contract] ?? Infinity))
    return bids.length ? bids[bids.length - 1] : moves.find(m => m.action === 'pass')
  }
  if (view.phase === 'discard') {
    // Short suits first, low cards first, to make voids for trumping.
    const count = (suit) => hand.filter(id => suitOf(ctx, id) === suit).length
    const cost = (id) => (isTrump(ctx, id) ? 1000 : 0) + s.halves(id) * 10 + count(suitOf(ctx, id))
    return moves.reduce((a, b) => (cost(b.cards[0]) < cost(a.cards[0]) ? b : a))
  }
  if (view.phase === 'announce') return moves.find(m => m.action === 'begin')
  const handful = moves.filter(m => m.action === 'handful')
  if (handful.length && seat === view.taker) return handful[handful.length - 1]

  const plays = moves.filter(m => m.action === 'play')
  const options = plays.map(m => m.cards[0])
  const play = (id) => plays.find(m => m.cards[0] === id)
  // What a card costs to give away: its points, and the petit most of all.
  const cost = (id) => (id === 'trumps_1' ? 40 : 0) + s.halves(id) * 4 + (isTrump(ctx, id) ? 6 + strengthOf(ctx, id) / 4 : strengthOf(ctx, id) / 20)
  const cheapest = (ids) => [...ids].sort((a, b) => cost(a) - cost(b))[0]
  const mine = (w) => sideOf(view, w) === sideOf(view, seat)
  // The Excuse is played before the last trick, where it would change sides.
  if (options.includes(EXCUSE) && hand.length === 2) return play(EXCUSE)
  const real = options.filter(id => id !== EXCUSE)
  if (!real.length) return play(EXCUSE)
  if (!view.trick.length) {
    const plain = real.filter(id => !isTrump(ctx, id))
    if (seat === view.taker && real.filter(id => isTrump(ctx, id)).length >= 8) return play([...real].filter(id => isTrump(ctx, id) && id !== 'trumps_1').sort((a, b) => strengthOf(ctx, b) - strengthOf(ctx, a))[0] || cheapest(real))
    const kings = plain.filter(id => ctx.card(id).rank === 'K')
    if (kings.length) return play(kings[0])
    return play(cheapest(plain.length ? plain : real))
  }
  const winning = real.filter(id => trickWinner(ctx, [...view.trick, { seat, card: id }]) === seat)
  const current = trickWinner(ctx, view.trick)
  const lastToPlay = view.trick.length === ctx.seats - 1
  if (mine(current) && current !== seat) {
    // A partner is winning: give points, the more safely the later.
    if (lastToPlay || (winning.length === 0)) return play([...real].filter(id => !isTrump(ctx, id) || id !== 'trumps_1').sort((a, b) => s.halves(b) - s.halves(a))[0] || cheapest(real))
    return play(cheapest(real))
  }
  if (winning.length) {
    const trickPoints = view.trick.reduce((n, p) => n + (p.card === EXCUSE ? 0 : s.halves(p.card)), 0)
    const cheapestWin = [...winning].sort((a, b) => strengthOf(ctx, a) - strengthOf(ctx, b) || cost(a) - cost(b))[0]
    if (!isTrump(ctx, cheapestWin) || trickPoints >= 4 || lastToPlay) return play(cheapestWin)
  }
  if (options.includes(EXCUSE) && cost(cheapest(real)) >= 20) return play(EXCUSE)
  return play(cheapest(real))
}

// --- the shape ------------------------------------------------------------------

const SETTINGS = [
  { key: 'deals', label: 'Deals in a game', type: 'number', min: 1, max: 100, default: 4 },
  { key: 'base', label: 'Points for a contract made or lost', type: 'number', min: 0, max: 200, default: 25 },
  { key: 'petitAuBout', label: 'Petit au bout', type: 'number', min: 0, max: 100, default: 10 },
  { key: 'petitSec', label: 'A petit sec throws the hand in', type: 'boolean' },
]

export const taker = {
  groupsBySuit: true,
  settings: SETTINGS,

  init(base, ctx) {
    const s = settings(ctx)
    return dealHand({ seed: ctx.seed || 1, scores: Array(ctx.seats).fill(0), played: 0, finished: null, lastDeal: null }, 0, ctx, s)
  },

  firstPlayer(slice) {
    return slice.next
  },

  legalMoves(slice, seat, ctx) {
    const s = settings(ctx)
    if (slice.phase === 'bid') return bidMoves(slice, s)
    if (slice.phase === 'discard') {
      const still = s.dog - slice.piles[0].length
      return discardable(ctx, s, slice.hands[seat], still).map(id => ({ action: 'discard', cards: [id] }))
    }
    if (slice.phase === 'announce') return [{ action: 'slam' }, { action: 'begin' }]
    if (slice.phase !== 'play') return []
    const moves = playable(ctx, slice.hands[seat], slice.trick).map(id => ({ action: 'play', cards: [id] }))
    // A handful is shown before the seat plays to the first trick.
    if (slice.trickNo === 0 && !slice.handfulShown[seat]) {
      for (const [n, bonus] of handfulsFor(ctx, s, slice.hands[seat])) moves.push({ action: 'handful', value: n, bonus })
    }
    return moves
  },

  apply(move, slice, seat, ctx) {
    const s = settings(ctx)
    if (slice.phase === 'bid') return bid(move, slice, seat, ctx, s)
    if (slice.phase === 'discard') return discard(move, slice, seat, ctx, s)
    if (slice.phase === 'announce') return startPlay({ ...slice, slamAnnounced: move.action === 'slam' }, ctx)
    if (move.action === 'handful') {
      // Shown sorted, the lowest first. The Excuse only when the trumps fall
      // short: showing it says no trump is being kept back.
      const held = slice.hands[seat].filter(id => isTrump(ctx, id)).sort((a, b) => strengthOf(ctx, a) - strengthOf(ctx, b))
      const trumps = held.length >= move.value ? held.slice(0, move.value) : [...held, EXCUSE]
      const handfulShown = slice.handfulShown.map((v, i) => (i === seat ? true : v))
      return { ...slice, handfulShown, handfuls: [...slice.handfuls, { seat, cards: trumps, bonus: move.bonus }] }
    }
    return playCard(move, slice, seat, ctx, s)
  },

  winner(slice) {
    return slice.finished
  },

  project(slice, seat) {
    return {
      ...slice,
      hands: slice.hands.map((h, i) => (i === seat ? h : h.map(() => null))),
      dog: slice.dog.map(() => null),
      // The discards are face down, the taker's own excepted.
      piles: slice.piles.map((p, side) => (side === 0 && seat === slice.taker ? p : p.map(() => null))),
    }
  },

  table(view, ctx) {
    const s = settings(ctx)
    const name = (seat) => ctx.names[seat] || `Player ${seat + 1}`
    const groups = []
    if (view.phase === 'bid') {
      const said = view.bids.map((b, i) => (b === null ? null : `${name(i)} ${b < 0 ? 'passes' : s.contracts[b].name}`)).filter(Boolean)
      groups.push({ label: said.length ? said.join(' · ') : `${name(view.next)} bids first`, cards: [] })
      groups.push({ label: 'The dog', cards: view.dog })
    } else if (view.taker !== null) {
      groups.push({ label: `${name(view.taker)} plays ${s.contracts[view.contract].name}${view.slamAnnounced ? ', slam announced' : ''}`, cards: [] })
    }
    if (view.phase === 'discard') groups.push({ label: `The dog, shown · ${name(view.taker)} discards ${s.dog - view.piles[0].length} more`, cards: view.dogShown })
    if (view.shownTrumps.length && view.trickNo === 0) groups.push({ label: 'Trumps discarded', cards: view.shownTrumps })
    for (const h of view.handfuls) if (view.trickNo === 0) groups.push({ label: `${name(h.seat)} shows a handful of ${h.cards.length}`, cards: h.cards })
    if (view.trick.length) groups.push({ label: `Led by ${name(view.trick[0].seat)}`, cards: view.trick.map(p => p.card) })
    else if (view.lastTrick && view.phase === 'play') groups.push({ label: `Last trick to ${name(view.lastTrick.winner)}`, cards: view.lastTrick.plays.map(p => p.card) })
    if (view.lastDeal && view.phase === 'bid') {
      const d = view.lastDeal
      groups.push({ label: d.passedOut ? 'Last deal: all passed' : `Last deal: ${name(d.taker)}, ${d.contract}, ${d.points[0]} with ${d.oudlers} oudlers against ${d.target}: ${d.won ? 'made' : 'lost'}, ${Math.abs(d.each)} from each defender`, cards: [] })
    }
    return groups
  },

  describeSeat(view, seat, ctx) {
    const s = settings(ctx)
    const parts = [`score ${view.scores[seat]}`]
    if (seat === view.taker) parts.push(`taker, ${view.tricksWon[0]} tricks`)
    if (seat === view.dealer) parts.push('dealer')
    if (view.phase === 'over') return parts.join(' · ')
    parts.push(`deal ${(view.played || 0) + 1} of ${s.deals}`)
    return parts.join(' · ')
  },

  result(slice, ctx) {
    if (slice.finished === null || slice.finished === undefined) return null
    const shown = ctx.displayNames || ctx.names
    if (slice.finished === 'draw') return `A tie at the top, ${slice.scores.join(' · ')}`
    return `${shown[slice.finished]} wins, ${slice.scores.join(' · ')}`
  },

  policy(view, seat, moves, ctx) {
    return policy(view, seat, moves, ctx, settings(ctx))
  },

  describe(move, ctx) {
    if (move.action === 'bid') return `bids ${move.value}`
    if (move.action === 'pass') return 'passes'
    if (move.action === 'slam') return 'announces a slam'
    if (move.action === 'begin') return 'begins the play'
    if (move.action === 'handful') return `shows a handful of ${move.value}`
    const shown = ctx.card(move.cards[0])?.display || move.cards[0]
    return move.action === 'discard' ? `discards ${shown}` : shown
  },
}
