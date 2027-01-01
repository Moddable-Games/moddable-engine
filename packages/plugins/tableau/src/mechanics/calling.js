import { shuffledDeck } from '../round-rng.js'
import { trickWinner as winnerOf, playableCards } from '../tricks.js'
import { dealAround } from '../../../../component-deck/index.js'
import { winnerOrDraw } from '../scores.js'

// Calling: a declarer chooses a contract, and in some of them calls a King
// whose holder becomes a partner without saying so; a talon is taken in
// halves, whole, or not at all; bonuses are scored apart from the game, and
// may be announced and doubled (Königrufen, engine#239).
//
//     game: calling
//     packet: 6                # cards to each player a round; the talon after the first round
//     talon: 6
//     excuseHigh: true         # the Excuse (the Sküs) is the highest tarock
//     rankOrder:               # each suit, high to low
//       red: [K, Q, C, J, A, 2, 3, 4]
//       black: [K, Q, C, J, 10, 9, 8, 7]
//     cardPoints: { trull: 5, K: 5, Q: 4, C: 3, J: 2, other: 1 }   # counted in threes, less 2 a three
//     trull: [excuse, trumps_21, trumps_1]
//     target: 36
//     contracts:               # low to high
//       - { name: Rufer, value: 1, kind: positive, call: true, talon: halves, forehandOnly: true }
//       - { name: Trischaken, value: 1, kind: trischaken, forehandOnly: true }
//       - { name: Piccolo, value: 2, kind: negative, tricks: 1 }
//       - { name: Farbensolo, value: 6, kind: positive, talon: defence, colour: true, bonuses: [Valat] }
//       ...                    # lost: a different value when lost; open: the declarer's hand face up;
//                              # bonusMultiplier: bonuses count this many times; birdAnnouncement:
//                              # the declarer must announce a bird; concede: what giving up costs
//                              # when the called King is in the talon
//     bonuses:
//       - { name: Trull, kind: set, cards: [excuse, trumps_21, trumps_1], silent: 1, announced: 2 }
//       - { name: Pagat ultimo, kind: bird, card: trumps_1, trick: 1, silent: 1, announced: 2 }
//       - { name: King ultimo, kind: called-king-last, silent: 1, announced: 2 }
//       - { name: Valat, kind: valat, silent: 4, announced: 8 }          # times the game's value
//       - { name: Called King captured, kind: called-king-captured, silent: 1 }
//       - { name: Mondfang, kind: capture, by: excuse, card: trumps_21, silent: 1 }
//     trischaken: { talonTricks: 6, most: 1, noTricks: 2, mayor: 36, mayorPays: 2 }
//     deals: 4                 # deals in a game; the highest running score wins
//
// Seats speak and play in seat order; forehand is the seat after the dealer.

const TRUMP = 'trumps'
const EXCUSE = 'excuse'
const RED = new Set(['hearts', 'diamonds'])
const SUITS = ['spades', 'hearts', 'diamonds', 'clubs']

function settings(ctx) {
  const c = ctx.config
  const pts = c.cardPoints || {}
  const trull = new Set(c.trull || [EXCUSE, 'trumps_21', 'trumps_1'])
  const order = c.rankOrder || {}
  const strength = {
    red: new Map((order.red || []).map((r, i, all) => [String(r), all.length - i])),
    black: new Map((order.black || []).map((r, i, all) => [String(r), all.length - i])),
  }
  return {
    packet: Number(c.packet ?? 6),
    talon: Number(c.talon ?? 6),
    excuseHigh: c.excuseHigh !== false,
    strength,
    trull,
    value: (id) => {
      if (trull.has(id)) return Number(pts.trull ?? 5)
      const card = ctx.card(id)
      if (card.suit === TRUMP || card.suit === EXCUSE) return Number(pts.other ?? 1)
      return Number(pts[card.rank] ?? pts.other ?? 1)
    },
    target: Number(c.target ?? 36),
    contracts: (c.contracts || []).map((k, i) => ({
      index: i,
      name: k.name,
      value: Number(k.value),
      lost: k.lost === undefined ? Number(k.value) : Number(k.lost),
      kind: k.kind || 'positive',
      call: !!k.call,
      talon: k.talon || (k.kind === 'positive' ? 'defence' : 'none'),
      colour: !!k.colour,
      tricks: k.tricks === undefined ? null : Number(k.tricks),
      open: !!k.open,
      forehandOnly: !!k.forehandOnly,
      bonusMultiplier: Number(k.bonusMultiplier ?? 1),
      bonuses: Array.isArray(k.bonuses) ? new Set(k.bonuses) : null,
      birdAnnouncement: !!k.birdAnnouncement,
      concede: k.concede === undefined ? null : Number(k.concede),
    })),
    bonuses: (c.bonuses || []).map(b => ({
      name: b.name,
      kind: b.kind,
      cards: b.cards || null,
      card: b.card || null,
      by: b.by || null,
      trick: b.trick === undefined ? null : Number(b.trick),
      silent: Number(b.silent ?? 0),
      announced: b.announced === undefined ? null : Number(b.announced),
    })),
    trischaken: { talonTricks: 6, most: 1, noTricks: 2, mayor: 36, mayorPays: 2, ...(c.trischaken || {}) },
    deals: Number(c.deals ?? 4),
  }
}

// --- the cards -------------------------------------------------------------------

const isTarock = (ctx, id) => {
  const suit = ctx.card(id).suit
  return suit === TRUMP || suit === EXCUSE
}
// A tarock is led as its own suit; the Excuse is one of them.
const suitOf = (ctx, id) => (isTarock(ctx, id) ? TRUMP : ctx.card(id).suit)

function tarockRank(ctx, s, id) {
  if (id === EXCUSE) return s.excuseHigh ? 22 : 0
  return Number(ctx.card(id).rank)
}

function suitRank(ctx, s, id) {
  const card = ctx.card(id)
  return (RED.has(card.suit) ? s.strength.red : s.strength.black).get(card.rank) || 0
}

// The points in a heap of cards, counted the way the page counts them: in
// threes, each three worth its total less two; one or two left over worth
// their total less one.
export function countCards(cards, s) {
  const total = cards.reduce((n, id) => n + s.value(id), 0)
  const threes = Math.floor(cards.length / 3)
  return total - threes * 2 - (cards.length % 3 ? 1 : 0)
}

// The seat winning the trick as it stands. In a colour contract tarocks win
// only a trick that tarocks were led to.
function trickWinner(ctx, s, trick, colour = false) {
  // In a colour contract tarocks are trumps only when a tarock is led.
  const tarocksCount = !colour || suitOf(ctx, trick[0].card) === TRUMP
  return winnerOf(trick, {
    suitOf: (id) => suitOf(ctx, id),
    strengthOf: (id) => (suitOf(ctx, id) === TRUMP ? tarockRank(ctx, s, id) : suitRank(ctx, s, id)),
    isTrump: (id) => tarocksCount && suitOf(ctx, id) === TRUMP,
  })
}

// The cards a seat may play. `rules` says what the contract asks: `negative`
// (beat the trick if able; the Pagat only as the last tarock), `colour` (no
// tarock led while anything else is held), and `birds`: [{ card, at }] for each
// announced bird this seat holds, kept for trick `at` and played there.
function playable(ctx, s, hand, trick, rules = {}) {
  const tarocks = hand.filter(id => isTarock(ctx, id))
  const pagatLast = (cards) => {
    if (!rules.negative || !cards.includes('trumps_1') || tarocks.length < 2) return cards
    const without = cards.filter(id => id !== 'trumps_1')
    return without.length ? without : cards
  }
  let options
  if (!trick.length) {
    options = hand
    if (rules.colour && tarocks.length < hand.length) options = hand.filter(id => !isTarock(ctx, id))
    options = pagatLast(options)
  } else {
    // Follow suit; else play a tarock.
    options = playableCards(hand, trick, {
      suitOf: (id) => suitOf(ctx, id),
      strengthOf: () => 0,
      isTrump: (id) => isTarock(ctx, id),
      mustTrump: true,
    })
    if (rules.negative) {
      const beating = options.filter(id => trickWinner(ctx, s, [...trick, { seat: -1, card: id }], rules.colour) === -1)
      if (beating.length) options = beating
    }
    options = pagatLast(options)
  }
  for (const bird of rules.birds || []) {
    if (!options.includes(bird.card)) continue
    if (rules.trickNo === bird.at) return [bird.card]
    if (rules.trickNo < bird.at && options.length > 1) options = options.filter(id => id !== bird.card)
  }
  return options
}

// --- the deal and the bidding ------------------------------------------------------

// A packet to each player starting with forehand, then the talon, then the
// rest in packets.
function dealHand(slice, dealNo, ctx, s) {
  const seats = ctx.seats
  const dealer = (seats - 1 + dealNo) % seats
  // Packets round the table, the talon after the first round, then packets to the end.
  const { hands, aside: [talon] } = dealAround(shuffledDeck(slice, ctx, dealNo), { players: seats, dealer, passes: [s.packet, { aside: s.talon }, { repeat: s.packet }] })
  const forehand = (dealer + 1) % seats
  return {
    ...slice,
    deal: dealNo,
    dealer,
    forehand,
    hands,
    talon,
    halves: null,
    phase: 'bid',
    bidding: { standing: null, holder: null, passed: Array(seats).fill(false), said: [] },
    declarer: null,
    contract: null,
    called: null,
    partner: null,
    kingWhere: null,
    toDefence: [],
    discarded: [],
    shownDiscards: [],
    announcements: [],
    gameLevel: 0,
    passesInRow: 0,
    spoken: 0,
    birdAnnounced: false,
    trick: [],
    tricks: [],
    trickNo: 0,
    next: forehand,
  }
}

const priorityOf = (slice, seat, seats) => (seat - slice.forehand + seats) % seats

// The contracts a seat may bid now. Forehand's first word is "Mein Spiel" or a
// contract; after it, a seat bids higher than the contract standing, or the
// same one when it has priority over the seat holding it. The contracts only
// forehand may play are named, not bid.
function bidMoves(slice, seat, ctx, s) {
  const b = slice.bidding
  const moves = []
  const first = !b.said.length && seat === slice.forehand
  if (first) moves.push({ action: 'mein', value: 'Mein Spiel' })
  else moves.push({ action: 'pass' })
  for (const k of s.contracts) {
    if (k.forehandOnly) continue
    if (k.birdAnnouncement && !holdsABird(ctx, s, slice.hands[seat])) continue
    if (b.standing !== null) {
      const same = k.index === b.standing && priorityOf(slice, seat, ctx.seats) < priorityOf(slice, b.holder, ctx.seats)
      if (k.index < b.standing || (k.index === b.standing && !same)) continue
    }
    moves.push({ action: 'bid', value: k.name, contract: k.index })
  }
  return moves
}

function holdsABird(ctx, s, hand) {
  return s.bonuses.some(b => b.kind === 'bird' && b.announced !== null && hand.includes(b.card))
}

function bid(move, slice, seat, ctx, s) {
  const seats = ctx.seats
  const b = slice.bidding
  const passed = b.passed.slice()
  let { standing, holder } = b
  if (move.action === 'pass') passed[seat] = true
  else if (move.action === 'bid') { standing = move.contract; holder = seat }
  const said = [...b.said, { seat, action: move.action, contract: move.contract ?? null }]
  const bidding = { standing, holder, passed, said }
  const active = passed.map((p, i) => (p ? -1 : i)).filter(i => i >= 0)
  // Three passes: the bidding is over.
  if (active.length <= 1) {
    const last = active.length ? active[0] : slice.forehand
    if (standing === null) return { ...slice, bidding, phase: 'name', next: last }
    return contractMade({ ...slice, bidding }, holder, standing, ctx, s)
  }
  let next = (seat + 1) % seats
  while (passed[next]) next = (next + 1) % seats
  return { ...slice, bidding, next }
}

// Nobody bid after "Mein Spiel": forehand names any contract.
function nameMoves(slice, seat, ctx, s) {
  return s.contracts
    .filter(k => !k.birdAnnouncement || holdsABird(ctx, s, slice.hands[seat]))
    .map(k => ({ action: 'name', value: k.name, contract: k.index }))
}

// --- the contract, the King and the talon -----------------------------------------

function contractMade(slice, declarer, index, ctx, s) {
  const k = s.contracts[index]
  const made = { ...slice, declarer, contract: index }
  if (k.call) return { ...made, phase: 'call', next: declarer }
  return afterCall({ ...made, partner: -1, kingWhere: 'none' }, ctx, s)
}

// Any King may be called, the declarer's own included ("then plays alone
// against three players who do not know that they are all on one side").
function callMoves() {
  return SUITS.map(suit => ({ action: 'call', suit, value: `${suit[0].toUpperCase()}${suit.slice(1, -1)} King` }))
}

function call(move, slice, ctx, s) {
  const king = `${move.suit}_K`
  const holder = slice.hands.findIndex(h => h.includes(king))
  const kingWhere = holder === -1 ? 'talon' : holder === slice.declarer ? 'declarer' : 'partner'
  return afterCall({ ...slice, called: king, partner: kingWhere === 'partner' ? holder : -1, kingWhere }, ctx, s)
}

// What happens to the talon, by contract.
function afterCall(slice, ctx, s) {
  const k = s.contracts[slice.contract]
  if (k.talon === 'halves') {
    const half = s.talon / 2
    return { ...slice, halves: [slice.talon.slice(0, half), slice.talon.slice(half)], phase: 'talon', next: slice.declarer }
  }
  if (k.talon === 'all') {
    const hands = slice.hands.map((h, i) => (i === slice.declarer ? [...h, ...slice.talon] : h))
    return { ...slice, hands, talon: [], phase: 'discard', next: slice.declarer }
  }
  // Unseen to the opponents' tricks; it stays face down where it lies until
  // the count, so that where it goes cannot say where the called King is.
  // "In a Solo the whole talon then counts among the declarer's tricks" when
  // the King is in it.
  // Negative contracts and Trischaken: the talon stays where it is.
  return toAnnouncements(slice, ctx, s)
}

function halfMoves(slice, s) {
  const moves = slice.halves.map((cards, i) => ({ action: 'half', value: i + 1, cards }))
  const k = s.contracts[slice.contract]
  if (k.concede !== null && slice.talon.includes(slice.called)) moves.push({ action: 'concede', value: `Give up and pay ${k.concede}` })
  return moves
}

function takeHalf(move, slice, ctx, s) {
  const chosen = slice.halves[move.value - 1]
  const other = slice.halves[2 - move.value]
  const hands = slice.hands.map((h, i) => (i === slice.declarer ? [...h, ...chosen] : h))
  const kingWhere = slice.kingWhere === 'talon' ? 'talon-shown' : slice.kingWhere
  return { ...slice, hands, toDefence: [...slice.toDefence, ...other], talon: [], kingWhere, phase: 'discard', next: slice.declarer }
}

// The cards the declarer may lay away. From halves of the talon: never a King
// or a Trull card, and other tarocks only when nothing else is left; those are
// shown. The page sets no limit when the whole talon is taken.
function discardable(ctx, s, slice) {
  const hand = slice.hands[slice.declarer]
  if (s.contracts[slice.contract].talon !== 'halves') return hand
  const allowed = hand.filter(id => !s.trull.has(id) && ctx.card(id).rank !== 'K')
  const plain = allowed.filter(id => !isTarock(ctx, id))
  return plain.length ? plain : allowed
}

function discardCount(slice, s) {
  return s.contracts[slice.contract].talon === 'halves' ? s.talon / 2 : s.talon
}

function discard(move, slice, ctx, s) {
  const id = move.cards[0]
  const hands = slice.hands.map((h, i) => (i === slice.declarer ? h.filter(c => c !== id) : h))
  const discarded = [...slice.discarded, id]
  const shownDiscards = isTarock(ctx, id) ? [...slice.shownDiscards, id] : slice.shownDiscards
  const after = { ...slice, hands, discarded, shownDiscards }
  return discarded.length < discardCount(slice, s) ? after : toAnnouncements(after, ctx, s)
}

// --- announcements and Kontra --------------------------------------------------------

const declarerSide = (slice, seat) => seat === slice.declarer || seat === slice.partner

function toAnnouncements(slice, ctx, s) {
  if (s.contracts[slice.contract].kind === 'trischaken') return startPlay(slice, ctx, s)
  return { ...slice, phase: 'announce', passesInRow: 0, spoken: 0, next: slice.declarer }
}

function bonusAllowed(k, b) {
  if (k.kind !== 'positive') return false
  return !k.bonuses || k.bonuses.has(b.name)
}

function announceMoves(slice, seat, ctx, s) {
  const k = s.contracts[slice.contract]
  const mine = declarerSide(slice, seat)
  const hand = slice.hands[seat]
  const moves = []
  // In a Besserrufer the declarer's first word must be a bird.
  const owesBird = k.birdAnnouncement && seat === slice.declarer && !slice.birdAnnounced
  if (!owesBird) moves.push({ action: 'pass' })
  // "A player may announce bonuses only as the declarer's partner, or once it
  // is known which side they are on": a defender, when a King was called and
  // has not turned up, has no side yet as far as the table knows.
  const sideKnown = mine || !k.call || slice.kingWhere === 'talon-shown'
  for (const [i, b] of s.bonuses.entries()) {
    if (!sideKnown) break
    if (b.announced === null || !bonusAllowed(k, b)) continue
    if (slice.announcements.some(a => a.bonus === i && a.declarers === mine)) continue
    if (b.kind === 'bird' && !hand.includes(b.card)) continue
    if (b.kind === 'called-king-last' && !hand.includes(slice.called)) continue
    if (owesBird && b.kind !== 'bird') continue
    moves.push({ action: 'announce', bonus: i, value: b.name })
  }
  if (owesBird) return moves
  // Kontra: the defence doubles the game or one of the declarer's side's
  // announcements; the declarer's side doubles back, and so on.
  const turn = (level) => (level % 2 === 0) === !mine
  if (turn(slice.gameLevel)) moves.push({ action: 'kontra', target: 'game', value: `${KONTRA[slice.gameLevel] || 'Kontra'} the game` })
  for (const [i, a] of slice.announcements.entries()) {
    if (!a.declarers || !turn(a.level)) continue
    moves.push({ action: 'kontra', target: i, value: `${KONTRA[a.level] || 'Kontra'} ${s.bonuses[a.bonus].name}` })
  }
  return moves
}

const KONTRA = ['Kontra', 'Rekontra', 'Subkontra']

function announce(move, slice, seat, ctx, s) {
  let after = slice
  if (move.action === 'pass') {
    after = { ...slice, passesInRow: slice.passesInRow + 1, spoken: slice.spoken + 1 }
    if (after.passesInRow >= ctx.seats - 1 && after.spoken >= ctx.seats) return startPlay(after, ctx, s)
  } else if (move.action === 'announce') {
    const b = s.bonuses[move.bonus]
    after = {
      ...slice,
      passesInRow: 0,
      spoken: slice.spoken + 1,
      birdAnnounced: slice.birdAnnounced || (seat === slice.declarer && b.kind === 'bird'),
      announcements: [...slice.announcements, { bonus: move.bonus, seat, declarers: declarerSide(slice, seat), level: 0 }],
    }
  } else if (move.action === 'kontra') {
    after = move.target === 'game'
      ? { ...slice, passesInRow: 0, spoken: slice.spoken + 1, gameLevel: slice.gameLevel + 1 }
      : { ...slice, passesInRow: 0, spoken: slice.spoken + 1, announcements: slice.announcements.map((a, i) => (i === move.target ? { ...a, level: a.level + 1 } : a)) }
  }
  return { ...after, next: (seat + 1) % ctx.seats }
}

// --- the play ---------------------------------------------------------------------

// Who leads the first trick: forehand in a positive contract, the declarer in
// a negative one. Trischaken leads as the frontmatter says (`trischakenLead`:
// forehand or declarer), because neither source the page follows says.
function startPlay(slice, ctx, s) {
  const k = s.contracts[slice.contract]
  const lead = k.kind === 'negative' ? slice.declarer
    : k.kind === 'trischaken' && ctx.config.trischakenLead === 'declarer' ? slice.declarer
    : slice.forehand
  return { ...slice, phase: 'play', next: lead }
}

// What the contract asks of a seat's play to this trick.
function playRules(slice, seat, s) {
  const k = s.contracts[slice.contract]
  const total = slice.hands.reduce((n, h) => n + h.length, 0) / slice.hands.length + slice.trickNo
  const birds = []
  for (const a of slice.announcements) {
    const b = s.bonuses[a.bonus]
    if (b.kind === 'bird' && slice.hands[seat].includes(b.card)) birds.push({ card: b.card, at: total - b.trick })
  }
  return { negative: k.kind !== 'positive', colour: k.colour, birds, trickNo: slice.trickNo }
}

function playCard(move, slice, seat, ctx, s) {
  const seats = ctx.seats
  const id = move.cards[0]
  const hands = slice.hands.map((h, i) => (i === seat ? h.filter(c => c !== id) : h))
  const trick = [...slice.trick, { seat, card: id }]
  if (trick.length < seats) return { ...slice, hands, trick, next: (seat + 1) % seats }
  const k = s.contracts[slice.contract]
  const winner = trickWinner(ctx, s, trick, k.colour)
  // In Trischaken the talon's top card joins each of the first tricks.
  let talon = slice.talon
  const extra = []
  if (k.kind === 'trischaken' && slice.trickNo < Number(s.trischaken.talonTricks) && talon.length) {
    extra.push(talon[0])
    talon = talon.slice(1)
  }
  const tricks = [...slice.tricks, { plays: trick, winner, extra }]
  const after = { ...slice, hands, talon, trick: [], tricks, trickNo: slice.trickNo + 1, next: winner }
  if (hands.some(h => h.length)) return after
  return endDeal(after, ctx, s)
}

// --- scoring ----------------------------------------------------------------------

// Every seat's score change for a payment between the sides: the declarer's
// side wins `amount` (or loses it, when negative). Two against two, each
// player on the losing side pays one on the winning side; one against three,
// the lone player is paid by, or pays, each of the three.
function settle(slice, ctx, amount) {
  const seats = ctx.seats
  const mine = (i) => i === slice.declarer || i === slice.partner
  const side = Array.from({ length: seats }, (_, i) => i).filter(mine)
  const other = seats - side.length
  return Array.from({ length: seats }, (_, i) => (mine(i) ? amount * other / side.length : -amount))
}

// The cards each side ends with: tricks, the talon's share, and the declarer's
// discards. In a Valat the talon goes to the side that made it.
function sidePiles(slice) {
  const mine = (i) => i === slice.declarer || i === slice.partner
  const piles = [[...slice.discarded], [...slice.toDefence]]
  piles[slice.kingWhere === 'talon' ? 0 : 1].push(...slice.talon)
  for (const t of slice.tricks) piles[mine(t.winner) ? 0 : 1].push(...t.plays.map(p => p.card), ...t.extra)
  const won = slice.tricks.filter(t => mine(t.winner)).length
  if (won === slice.tricks.length) return { piles: [[...piles[0], ...piles[1]], []], valat: 0 }
  if (won === 0) return { piles: [[], [...piles[0], ...piles[1]]], valat: 1 }
  return { piles, valat: null }
}

// Which side made a bonus (0 the declarer's, 1 the defence), and which side
// failed one silently (a bird played to its trick that did not win it).
function bonusOutcome(b, slice, piles, valat, ctx) {
  const mine = (i) => i === slice.declarer || i === slice.partner
  const sideOf = (seat) => (mine(seat) ? 0 : 1)
  const holderOf = (card) => {
    for (const t of slice.tricks) for (const p of t.plays) if (p.card === card) return p.seat
    return null
  }
  if (b.kind === 'set') {
    const cards = b.cards || []
    const side = piles.findIndex(p => cards.every(c => p.includes(c)))
    return { made: side >= 0 ? side : null }
  }
  if (b.kind === 'bird') {
    const t = slice.tricks[slice.tricks.length - b.trick]
    const play = t && t.plays.find(p => p.card === b.card)
    if (!play) return { made: null }
    return play.seat === t.winner ? { made: sideOf(play.seat) } : { made: null, failed: sideOf(play.seat) }
  }
  if (b.kind === 'called-king-last') {
    const t = slice.tricks[slice.tricks.length - 1]
    const play = slice.called && t.plays.find(p => p.card === slice.called)
    if (!play) return { made: null }
    return sideOf(t.winner) === sideOf(play.seat) ? { made: sideOf(play.seat) } : { made: null }
  }
  if (b.kind === 'valat') return { made: valat }
  if (b.kind === 'called-king-captured') {
    if (!slice.called || holderOf(slice.called) === null) return { made: null }
    const t = slice.tricks.find(x => x.plays.some(p => p.card === slice.called))
    return { made: sideOf(t.winner) === 1 ? 1 : null }
  }
  if (b.kind === 'capture') {
    for (const t of slice.tricks) {
      const by = t.plays.find(p => p.card === b.by)
      const taken = t.plays.find(p => p.card === b.card)
      if (by && taken && t.winner === by.seat && sideOf(by.seat) !== sideOf(taken.seat)) return { made: sideOf(by.seat) }
    }
    return { made: null }
  }
  return { made: null }
}

// The deal's result, from the declarer's side: the game, then each bonus.
export function scoreDeal(slice, ctx, s = settings(ctx)) {
  const k = s.contracts[slice.contract]
  const double = 2 ** slice.gameLevel
  if (k.kind === 'trischaken') return scoreTrischaken(slice, ctx, s)
  const lines = []
  let game
  if (k.kind === 'negative') {
    const taken = slice.tricks.filter(t => t.winner === slice.declarer).length
    const won = taken === k.tricks
    game = { won, taken, amount: (won ? k.value : -k.lost) * double }
  } else {
    const { piles, valat } = sidePiles(slice)
    const points = countCards(piles[0], s)
    const won = points >= s.target
    game = { won, points, amount: (won ? k.value : -k.lost) * double }
    for (const [i, b] of s.bonuses.entries()) {
      if (!bonusAllowed(k, b)) continue
      const { made, failed } = bonusOutcome(b, slice, piles, valat, ctx)
      const said = slice.announcements.find(a => a.bonus === i)
      const unit = (n) => n * k.bonusMultiplier * (b.kind === 'valat' ? k.value * double : 1)
      let amount = 0
      if (said) {
        const side = said.declarers ? 0 : 1
        const worth = unit(b.announced) * 2 ** said.level
        amount = made === side ? worth : -worth
        amount = side === 0 ? amount : -amount
      } else if (made !== null && made !== undefined && b.silent) {
        amount = made === 0 ? unit(b.silent) : -unit(b.silent)
      } else if (failed !== undefined && b.silent) {
        amount = failed === 0 ? -unit(b.silent) : unit(b.silent)
      }
      if (amount) lines.push({ name: b.name, amount })
    }
  }
  const total = game.amount + lines.reduce((n, l) => n + l.amount, 0)
  return { contract: k.name, declarer: slice.declarer, partner: slice.partner, ...game, bonuses: lines, scores: settle(slice, ctx, total) }
}

// Trischaken: the two with the most points each pay one to each of the two
// with the fewest; no tricks is paid 2 by each other player; 36 or more (the
// Bürgermeister) pays 2 to each other player.
function scoreTrischaken(slice, ctx, s) {
  const seats = ctx.seats
  const t = s.trischaken
  const piles = Array.from({ length: seats }, () => [])
  const tricks = Array(seats).fill(0)
  for (const tr of slice.tricks) {
    piles[tr.winner].push(...tr.plays.map(p => p.card), ...tr.extra)
    tricks[tr.winner]++
  }
  const points = piles.map(p => countCards(p, s))
  const scores = Array(seats).fill(0)
  const order = points.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[1])
  const fewest = order.slice(0, 2)
  const most = order.slice(-2)
  for (const m of most) for (const f of fewest) { scores[m] -= Number(t.most); scores[f] += Number(t.most) }
  for (let i = 0; i < seats; i++) {
    if (tricks[i] === 0) for (let j = 0; j < seats; j++) if (j !== i) { scores[j] -= Number(t.noTricks); scores[i] += Number(t.noTricks) }
    if (points[i] >= Number(t.mayor)) for (let j = 0; j < seats; j++) if (j !== i) { scores[i] -= Number(t.mayorPays); scores[j] += Number(t.mayorPays) }
  }
  return { contract: s.contracts[slice.contract].name, declarer: slice.declarer, points, scores }
}

function concede(slice, ctx, s) {
  // Giving up when the called King is in the talon: the declarer plays alone,
  // and pays the contract's `concede` as a lost lone game.
  const k = s.contracts[slice.contract]
  const lone = { ...slice, partner: -1 }
  const scored = { contract: k.name, declarer: slice.declarer, partner: -1, conceded: true, amount: -k.concede, bonuses: [], scores: settle(lone, ctx, -k.concede) }
  return finishDeal(slice, scored, ctx, s)
}

function endDeal(slice, ctx, s) {
  return finishDeal(slice, scoreDeal(slice, ctx, s), ctx, s)
}

function finishDeal(slice, scored, ctx, s) {
  const scores = slice.scores.map((v, i) => v + scored.scores[i])
  const played = (slice.played || 0) + 1
  const lastDeal = scored
  if (played < s.deals) return dealHand({ ...slice, scores, played, lastDeal }, slice.deal + 1, ctx, s)
  return { ...slice, scores, played, lastDeal, phase: 'over', finished: winnerOrDraw(scores), next: null }
}

// --- what a seat may know ------------------------------------------------------------

// Who the partner is, as `seat` knows it: the partner knows; the declarer
// knows when holding the King; everyone knows once the King is played or
// turned up in the talon, and when the deal is over.
function partnerKnown(slice, seat) {
  if (slice.partner === null) return true
  if (seat === slice.partner) return true
  if (seat === slice.declarer && slice.kingWhere === 'declarer') return true
  if (slice.kingWhere === 'none' || slice.kingWhere === 'talon-shown') return true
  return slice.tricks.some(t => t.plays.some(p => p.card === slice.called))
}

function project(slice, seat, ctx) {
  const s = settings(ctx)
  const k = slice.contract === null ? null : s.contracts[slice.contract]
  const open = k && k.open && slice.phase === 'play'
  const hidden = (cards) => cards.map(() => null)
  const known = partnerKnown(slice, seat)
  return {
    ...slice,
    hands: slice.hands.map((h, i) => (i === seat || (open && i === slice.declarer) ? h : hidden(h))),
    talon: hidden(slice.talon),
    discarded: seat === slice.declarer ? slice.discarded : hidden(slice.discarded),
    toDefence: k && k.talon === 'halves' ? slice.toDefence : hidden(slice.toDefence),
    partner: known ? slice.partner : null,
    kingWhere: known ? slice.kingWhere : null,
  }
}

// --- how a computer seat plays ------------------------------------------------------

function handWorth(ctx, s, hand) {
  let worth = 0
  for (const id of hand) {
    if (isTarock(ctx, id)) worth += 3 + (s.trull.has(id) ? 4 : tarockRank(ctx, s, id) >= 15 ? 2 : 0)
    else if (ctx.card(id).rank === 'K') worth += 4
    else if (ctx.card(id).rank === 'Q') worth += 1
  }
  return worth
}

// Whether `other` is on `seat`'s side, as far as `seat` can tell from the view.
function friend(view, seat, other) {
  if (other === seat) return true
  if (view.contract === null || view.declarer === null) return false
  const declarers = (i) => i === view.declarer || (view.partner !== null && i === view.partner)
  if (view.partner === null) {
    // Unknown: the declarer and partner hope; the rest guess everyone but the declarer.
    return seat !== view.declarer && other !== view.declarer && !view.hands[seat].includes(view.called)
  }
  return declarers(seat) === declarers(other)
}

const STRONG_HAND = 20

function policy(view, seat, moves, ctx, s) {
  const hand = view.hands[seat]
  const pick = (action) => moves.find(m => m.action === action)
  if (view.phase === 'bid') {
    const worth = handWorth(ctx, s, hand)
    if (pick('mein')) return pick('mein')
    // Bid the cheapest contract played alone, when the hand is strong: about
    // seven tarocks with a trull card or a King. The bar stood at 48, ten
    // tarocks and the whole trull, which a hand of twelve all but never
    // reaches, and a seat that only defends can at best share the top score
    // with the other defenders. Against random seats a hand worth 20 made its
    // solos on average, and the AI went from 2 games in 40 to 19.
    const alone = moves.filter(m => m.action === 'bid' && s.contracts[m.contract].kind === 'positive' && !s.contracts[m.contract].call)
    if (worth >= STRONG_HAND && alone.length) return alone[0]
    return pick('pass') || moves[0]
  }
  if (view.phase === 'name') {
    const calls = moves.filter(m => s.contracts[m.contract].kind === 'positive' && s.contracts[m.contract].call && !s.contracts[m.contract].birdAnnouncement)
    return calls[0] || moves[0]
  }
  if (view.phase === 'call') {
    // A King not held, in the suit the hand is longest in.
    const long = (m) => hand.filter(id => ctx.card(id).suit === m.suit).length
    const away = moves.filter(m => !hand.includes(`${m.suit}_K`))
    return (away.length ? away : moves).reduce((a, b) => (long(b) > long(a) ? b : a))
  }
  if (view.phase === 'talon') {
    const halves = moves.filter(m => m.action === 'half')
    return halves.reduce((a, b) => (handWorth(ctx, s, b.cards) > handWorth(ctx, s, a.cards) ? b : a))
  }
  if (view.phase === 'discard') {
    const count = (suit) => hand.filter(id => ctx.card(id).suit === suit).length
    const cost = (id) => (isTarock(ctx, id) ? 1000 : 0) + s.value(id) * 10 + count(ctx.card(id).suit)
    return moves.reduce((a, b) => (cost(b.cards[0]) < cost(a.cards[0]) ? b : a))
  }
  if (view.phase === 'announce') return pick('pass') || moves.find(m => m.action === 'announce') || moves[0]

  const options = moves.map(m => m.cards[0])
  const play = (id) => moves.find(m => m.cards[0] === id)
  const k = s.contracts[view.contract]
  const strength = (id) => (isTarock(ctx, id) ? 100 + tarockRank(ctx, s, id) : suitRank(ctx, s, id))
  const low = [...options].sort((a, b) => s.value(a) - s.value(b) || strength(a) - strength(b))
  const wins = (id) => trickWinner(ctx, s, [...view.trick, { seat, card: id }], k.colour) === seat
  if (k.kind !== 'positive') {
    // Take no more tricks than the contract asks: the lowest card that does not win, if any.
    const losing = low.filter(id => !view.trick.length || !wins(id))
    const wantTrick = k.kind === 'negative' && seat === view.declarer && view.tricks.filter(t => t.winner === seat).length < k.tricks
    if (wantTrick) return play([...options].sort((a, b) => strength(b) - strength(a))[0])
    return play((losing.length ? losing : low).sort((a, b) => strength(b) - strength(a))[0])
  }
  if (!view.trick.length) return play(low[0])
  const current = trickWinner(ctx, s, view.trick, k.colour)
  const lastToPlay = view.trick.length === ctx.seats - 1
  if (friend(view, seat, current)) {
    if (lastToPlay) return play([...options].sort((a, b) => s.value(b) - s.value(a))[0])
    return play(low[0])
  }
  const winning = options.filter(wins).sort((a, b) => strength(a) - strength(b))
  const points = view.trick.reduce((n, p) => n + s.value(p.card), 0)
  if (winning.length && (points >= 3 || lastToPlay || !isTarock(ctx, winning[0]))) return play(winning[0])
  return play(low[0])
}

// --- the shape ------------------------------------------------------------------

const SETTINGS = [
  { key: 'deals', label: 'Deals in a game', type: 'number', min: 1, max: 100, default: 4 },
  { key: 'target', label: 'Points a positive contract needs', type: 'number', min: 1, max: 70, default: 36 },
]

export const calling = {
  groupsBySuit: true,
  // A hand sorts by each card's strength: tarocks by number, suits by the
  // red or black order the game gives.
  handRank(id, ctx) {
    const s = settings(ctx)
    return suitOf(ctx, id) === TRUMP ? tarockRank(ctx, s, id) : suitRank(ctx, s, id)
  },
  settings: SETTINGS,

  init(base, ctx) {
    return dealHand({ seed: ctx.seed || 1, scores: Array(ctx.seats).fill(0), played: 0, finished: null, lastDeal: null }, 0, ctx, settings(ctx))
  },

  firstPlayer(slice) {
    return slice.next
  },

  legalMoves(slice, seat, ctx) {
    const s = settings(ctx)
    if (slice.phase === 'bid') return bidMoves(slice, seat, ctx, s)
    if (slice.phase === 'name') return nameMoves(slice, seat, ctx, s)
    if (slice.phase === 'call') return callMoves()
    if (slice.phase === 'talon') return halfMoves(slice, s)
    if (slice.phase === 'discard') return discardable(ctx, s, slice).map(id => ({ action: 'discard', cards: [id] }))
    if (slice.phase === 'announce') return announceMoves(slice, seat, ctx, s)
    if (slice.phase !== 'play') return []
    return playable(ctx, s, slice.hands[seat], slice.trick, playRules(slice, seat, s)).map(id => ({ action: 'play', cards: [id] }))
  },

  apply(move, slice, seat, ctx) {
    const s = settings(ctx)
    if (slice.phase === 'bid') return bid(move, slice, seat, ctx, s)
    if (slice.phase === 'name') return contractMade(slice, seat, move.contract, ctx, s)
    if (slice.phase === 'call') return call(move, slice, ctx, s)
    if (slice.phase === 'talon') return move.action === 'concede' ? concede(slice, ctx, s) : takeHalf(move, slice, ctx, s)
    if (slice.phase === 'discard') return discard(move, slice, ctx, s)
    if (slice.phase === 'announce') return announce(move, slice, seat, ctx, s)
    return playCard(move, slice, seat, ctx, s)
  },

  winner(slice) {
    return slice.finished
  },

  project,

  table(view, ctx) {
    const s = settings(ctx)
    const name = (seat) => (ctx.displayNames || ctx.names)[seat] || `Player ${seat + 1}`
    const groups = []
    const k = view.contract === null ? null : s.contracts[view.contract]
    if (view.phase === 'bid' || view.phase === 'name') {
      const said = view.bidding.said.map(b => `${name(b.seat)} ${b.action === 'pass' ? 'passes' : b.action === 'mein' ? 'says Mein Spiel' : s.contracts[b.contract].name}`)
      groups.push({ label: view.phase === 'name' ? `${said.join(' · ')} · ${name(view.next)} names the game` : said.length ? said.join(' · ') : `${name(view.next)} speaks first`, cards: [] })
    } else if (k) {
      const called = view.called ? `, calls the ${ctx.card(view.called)?.display || view.called}` : ''
      const partner = view.partner === null ? '' : view.partner === -1 ? ', alone' : `, with ${name(view.partner)}`
      groups.push({ label: `${name(view.declarer)} plays ${k.name}${called}${view.called ? partner : ''}${view.gameLevel ? ` (${KONTRA[view.gameLevel - 1]})` : ''}`, cards: [] })
    }
    if (view.phase === 'talon') view.halves.forEach((cards, i) => groups.push({ label: `Talon, half ${i + 1}`, cards }))
    if (view.phase === 'discard') groups.push({ label: `${name(view.declarer)} lays away ${discardCount(view, s) - view.discarded.length} more`, cards: [] })
    if (view.shownDiscards.length && view.trickNo === 0) groups.push({ label: 'Tarocks laid away', cards: view.shownDiscards })
    if (view.announcements.length && view.phase !== 'bid') {
      const said = view.announcements.map(a => `${name(a.seat)}: ${s.bonuses[a.bonus].name}${a.level ? ` (${KONTRA[a.level - 1]})` : ''}`)
      groups.push({ label: said.join(' · '), cards: [] })
    }
    if (view.trick.length) groups.push({ label: `Led by ${name(view.trick[0].seat)}`, cards: view.trick.map(p => p.card) })
    else if (view.tricks.length && view.phase === 'play') {
      const t = view.tricks[view.tricks.length - 1]
      groups.push({ label: `Last trick to ${name(t.winner)}`, cards: [...t.plays.map(p => p.card), ...t.extra] })
    }
    if (view.lastDeal && view.phase === 'bid') groups.push({ label: `Last deal: ${describeDeal(view.lastDeal, name)}`, cards: [] })
    return groups
  },

  describeSeat(view, seat, ctx) {
    const s = settings(ctx)
    const parts = [`score ${view.scores[seat]}`]
    if (seat === view.declarer) parts.push('declarer')
    if (view.partner !== null && view.partner >= 0 && seat === view.partner) parts.push('partner')
    if (view.phase === 'play') parts.push(`${view.tricks.filter(t => t.winner === seat).length} tricks`)
    if (seat === view.dealer) parts.push('dealer')
    if (view.phase !== 'over') parts.push(`deal ${(view.played || 0) + 1} of ${s.deals}`)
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
    if (move.action === 'pass') return 'passes'
    if (move.action === 'mein') return 'says Mein Spiel'
    if (move.action === 'bid' || move.action === 'name') return `${move.action === 'bid' ? 'bids' : 'names'} ${move.value}`
    if (move.action === 'call') return `calls the ${move.value}`
    if (move.action === 'half') return `takes half ${move.value} of the talon`
    if (move.action === 'concede') return 'gives up'
    if (move.action === 'announce') return `announces ${move.value}`
    if (move.action === 'kontra') return `says ${move.value}`
    const shown = ctx.card(move.cards[0])?.display || move.cards[0]
    return move.action === 'discard' ? `lays away ${shown}` : shown
  },
}

function describeDeal(d, name) {
  if (d.conceded) return `${name(d.declarer)} gave up the ${d.contract}`
  if (d.points && Array.isArray(d.points)) return `${d.contract}, ${d.points.map((p, i) => `${name(i)} ${p}`).join(' · ')}`
  const how = d.points !== undefined ? `${d.points} points` : `${d.taken} tricks`
  const extras = d.bonuses.map(b => `${b.name} ${b.amount > 0 ? '+' : ''}${b.amount}`).join(', ')
  return `${name(d.declarer)}, ${d.contract}, ${how}: ${d.won ? 'made' : 'lost'}${extras ? `; ${extras}` : ''}`
}
