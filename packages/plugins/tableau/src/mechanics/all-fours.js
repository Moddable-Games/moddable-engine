import { ordering } from '../cards.js'

// All Fours with bidding: Pitch (engine#235). Trick-taking decides the play;
// what is here is the auction before it and the four points after it.
//
//   auction: pitch     "one round of bidding, beginning with the player to the
//                      dealer's left. Each player in turn either passes or bids
//                      higher": two, three, four or smudge (five). The dealer
//                      bids last and "may steal the bid by bidding the same as
//                      the highest bid so far"; if the other three pass, "the
//                      dealer must bid at least two". The winner is the pitcher,
//                      who leads first, and that card's suit is trumps.
//
//   scoring: { type: all-fours }
//                      High to the side that held the highest trump in play,
//                      Low and Jack to the side that won the trick holding
//                      them, Game to the side whose tricks count the most card
//                      values (a tie scores nobody). The pitcher's side scores
//                      what it took when that reaches its bid, and is set back
//                      by the bid when it does not; smudge needs all four
//                      points and all six tricks, and scores five. A side wins
//                      at the target only on a hand it bid and made.

const BIDS = [2, 3, 4, 5]
const SMUDGE = 5
const DEFAULT_VALUES = { 10: 10, A: 4, K: 3, Q: 2, J: 1 }

export function bidName(value) {
  return value === SMUDGE ? 'smudge' : String(value)
}

export function pitchDeal(slice, dealer, ctx) {
  return { ...slice, phase: 'pitch-bid', high: null, calls: [], pitch: null, next: (dealer + 1) % ctx.seats }
}

export function pitchMoves(slice, seat) {
  const high = slice.high?.value || 0
  const dealer = seat === slice.dealer
  const out = []
  for (const v of BIDS) {
    // Only the dealer may match the highest bid: that is stealing it.
    if (v > high || (dealer && high && v === high)) out.push({ action: 'bid', value: bidName(v) })
  }
  // "If the other three players all pass, the dealer must bid at least two."
  if (!(dealer && !slice.high)) out.push({ action: 'pass' })
  return out
}

export function pitchApply(move, slice, seat, ctx, startPlay) {
  const value = move.action === 'bid' ? (move.value === 'smudge' ? SMUDGE : Number(move.value)) : null
  const calls = [...slice.calls, { seat, call: move.action === 'bid' ? move.value : 'pass' }]
  const high = value !== null ? { seat, value } : slice.high
  if (seat !== slice.dealer) return { ...slice, calls, high, next: (seat + 1) % ctx.seats }
  // The dealer has spoken: the auction is over.
  const bids = Array(ctx.seats).fill(null)
  bids[high.seat] = high.value
  return startPlay({ ...slice, calls, high, bids, pitch: high, leader: high.seat })
}

// The points a finished hand awards, by side, and what the sides score.
export function scoreAllFours(slice, ctx, s) {
  const { rankOf } = ordering(ctx.config)
  const values = s.scoring.gameValues || DEFAULT_VALUES
  const trump = slice.trump
  const side = (seat) => s.teamOf(seat)
  const points = Array(s.sides).fill(0)
  const awarded = { high: null, low: null, jack: null, game: null }

  const plays = slice.tricks.flatMap(t => t.plays.map(p => ({ ...p, winner: t.winner })))
  const trumps = plays.filter(p => ctx.card(p.card).suit === trump)
  if (trumps.length) {
    const byRank = [...trumps].sort((a, b) => rankOf(ctx.card(a.card)) - rankOf(ctx.card(b.card)))
    awarded.high = side(byRank[byRank.length - 1].seat)
    awarded.low = side(byRank[0].winner)
    const jack = trumps.find(p => ctx.card(p.card).rank === 'J')
    if (jack) awarded.jack = side(jack.winner)
  }
  const counted = Array(s.sides).fill(0)
  for (const p of plays) counted[side(p.winner)] += Number(values[ctx.card(p.card).rank] || 0)
  const best = Math.max(...counted)
  if (counted.filter(v => v === best).length === 1) awarded.game = counted.indexOf(best)
  for (const v of Object.values(awarded)) if (v !== null) points[v] += 1

  const pitcher = side(slice.pitch.seat)
  const bid = slice.pitch.value
  const tricks = slice.tricks.filter(t => side(t.winner) === pitcher).length
  const made = bid === SMUDGE ? points[pitcher] === 4 && tricks === slice.tricks.length : points[pitcher] >= bid
  const delta = points.map((p, i) => (i !== pitcher ? p : made ? (bid === SMUDGE ? SMUDGE : p) : -bid))
  return { delta, awarded: { ...awarded, points, made, pitcher } }
}

// "A team needs at least 21 points, but they can only win at the end of a hand
// in which they made their bid."
export function allFoursWinner({ made, pitcher }, scores, s) {
  return made && s.target !== null && scores[pitcher] >= s.target ? pitcher : null
}

// A computer seat bids two with an ace or king of a suit and two more of it,
// three with the ace and the jack or three trumps besides, and never smudge.
export function pitchPolicy(view, seat, moves, ctx) {
  const hand = view.hands[seat]
  const bySuit = new Map()
  for (const id of hand) {
    const c = ctx.card(id)
    if (!bySuit.has(c.suit)) bySuit.set(c.suit, [])
    bySuit.get(c.suit).push(c.rank)
  }
  let strength = 0
  for (const ranks of bySuit.values()) {
    let s = 0
    if (ranks.includes('A')) s += 1
    if (ranks.includes('J')) s += 0.7
    if (ranks.includes('K')) s += 0.5
    if (ranks.includes('2') || ranks.includes('3')) s += 0.5
    s += Math.max(0, ranks.length - 2) * 0.5
    strength = Math.max(strength, s)
  }
  const want = strength >= 2.5 ? 3 : strength >= 1.5 ? 2 : 0
  const bid = moves.find(m => m.action === 'bid' && Number(m.value) === want)
  if (bid) return bid
  return moves.find(m => m.action === 'pass') || moves.find(m => m.action === 'bid')
}
