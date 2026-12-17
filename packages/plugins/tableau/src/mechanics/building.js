import { createRng } from '../../../../core/index.js'
import { cardIdOf } from '../cards.js'

// Building: fishing games played by sums, Casino first (engine#235). Cards
// are laid face up on the table; "on your turn you play one card from your
// hand face up, and use it to" capture, build or trail.
//
//   capture  "A numeral card (ace to 10) captures any table cards of the same
//            rank, and any sets of table cards that add up to its value, all at
//            once. Each table card can count in only one set." A picture card
//            "captures one picture card of the same rank". A build is taken
//            whole, by a card of its value. A capture may take some of what
//            the card could take, not all.
//   build    A card from hand laid on table cards to make a build of a value
//            the player holds another card to capture: single (the cards add to
//            the value) or multiple (several sets, each the value). A single
//            build may be increased by a card from hand; any build may be added
//            to with a card from hand, alone or with loose cards, that equals
//            its value. Whoever made or last added to a build owns it.
//   trail    The card is left on the table, loose: not allowed while the player
//            owns a build, and no play may leave an owner without a card to
//            capture their build.
//
// Four cards each and four to the table, then four more each until the pack is
// gone; the last to capture takes what is left. Scoring is data:
//
//     game: building
//     cardsEach: 4
//     field: 4
//     scoring:
//       mostCards: 3
//       mostSpades: 1
//       cards: { A-spades: 1, A-hearts: 1, A-diamonds: 1, A-clubs: 1, 10-diamonds: 2, 2-spades: 1 }
//     target: 21

const PICTURES = new Set(['J', 'Q', 'K'])

function settings(ctx) {
  const c = ctx.config
  const names = ctx.names
  const seatOf = (n) => (typeof n === 'number' ? n : names.indexOf(n))
  // Partnerships apply only when every seat they name is at the table.
  const named = (c.partnerships || []).map(t => t.map(seatOf))
  const teams = named.length && named.every(t => t.every(i => i >= 0 && i < ctx.seats)) && named.flat().length === ctx.seats ? named : []
  const scoring = c.scoring || {}
  const cardPoints = new Map(Object.entries(scoring.cards || {}).map(([k, v]) => [cardIdOf(k), Number(v)]))
  return {
    each: Number(c.cardsEach ?? 4),
    field: Number(c.field ?? 4),
    target: Number(c.target ?? 21),
    teams,
    sideOf: (seat) => { const i = teams.findIndex(t => t.includes(seat)); return i >= 0 ? i : seat },
    sides: teams.length || ctx.seats,
    mostCards: Number(scoring.mostCards ?? 3),
    mostSpades: Number(scoring.mostSpades ?? 1),
    cardPoints,
  }
}

// A numeral's value: ace 1, two to ten their face. A picture card has none.
function valueOf(ctx, id) {
  const rank = ctx.card(id).rank
  if (PICTURES.has(rank)) return null
  return rank === 'A' ? 1 : Number(rank)
}

const sum = (ctx, ids) => ids.reduce((n, id) => n + valueOf(ctx, id), 0)

// Every subset of `ids` (numerals) whose values add to `target`, as bitmasks
// over `ids`.
function subsetsSumming(values, target) {
  const out = []
  const walk = (i, mask, total) => {
    if (total === target && mask) out.push(mask)
    if (i >= values.length || total >= target) return
    walk(i + 1, mask | (1 << i), total + values[i])
    walk(i + 1, mask, total)
  }
  walk(0, 0, 0)
  return out
}

// Every union of pairwise disjoint groups (bitmasks), the empty one included.
function unions(groups) {
  let reached = new Set([0])
  for (const g of groups) {
    const more = new Set(reached)
    for (const u of reached) if (!(u & g)) more.add(u | g)
    reached = more
  }
  return [...reached]
}

const pick = (ids, mask) => ids.filter((_, i) => mask & (1 << i))

// --- moves --------------------------------------------------------------

function captures(slice, seat, id, ctx) {
  const v = valueOf(ctx, id)
  if (v === null) {
    const rank = ctx.card(id).rank
    return slice.loose.filter(f => ctx.card(f).rank === rank).map(f => ({ action: 'capture', cards: [id, f] }))
  }
  // Loose numerals and builds share one bitmask: loose first, then builds.
  const loose = slice.loose.filter(f => valueOf(ctx, f) !== null)
  const groups = subsetsSumming(loose.map(f => valueOf(ctx, f)), v)
  slice.builds.forEach((b, k) => { if (b.value === v) groups.push(1 << (loose.length + k)) })
  const out = []
  for (const u of unions(groups)) {
    if (!u) continue
    const taken = [...pick(loose, u)]
    slice.builds.forEach((b, k) => { if (u & (1 << (loose.length + k))) taken.push(...b.cards) })
    out.push({ action: 'capture', cards: [id, ...taken] })
  }
  return out
}

function builds(slice, seat, id, ctx) {
  const cv = valueOf(ctx, id)
  if (cv === null) return []
  const rest = slice.hands[seat].filter(h => h !== id)
  const holds = (value) => rest.some(h => valueOf(ctx, h) === value)
  const loose = slice.loose.filter(f => valueOf(ctx, f) !== null)
  const values = loose.map(f => valueOf(ctx, f))
  const out = []
  const add = (value, mask, onto) => {
    out.push({ action: 'build', cards: [id, ...pick(loose, mask), ...(onto ? onto.cards : [])], value })
  }
  // Loose sets of the value, laid beside a build to make it multiple.
  const extras = (value, used) => unions(subsetsSumming(values, value).filter(g => !(g & used)))

  for (let value = cv; value <= 10; value++) {
    if (!holds(value)) continue
    // A new build: the card with loose cards making the value, and perhaps
    // further loose sets of it. The card alone is a set only beside another.
    const bases = value === cv ? [0] : subsetsSumming(values, value - cv)
    for (const base of bases) {
      for (const more of extras(value, base)) {
        if (!base && !more) continue
        add(value, base | more, null)
      }
    }
  }
  for (const b of slice.builds) {
    // Increased: a single build and a card from hand, the new value held.
    const single = sum(ctx, b.cards) === b.value
    const raised = b.value + cv
    if (single && raised <= 10 && holds(raised)) for (const more of extras(raised, 0)) add(raised, more, b)
    // Added to: the card, alone or with loose cards, equal to the build.
    if (holds(b.value)) {
      const bases = cv === b.value ? [0] : cv < b.value ? subsetsSumming(values, b.value - cv) : []
      for (const base of bases) for (const more of extras(b.value, base)) add(b.value, base | more, b)
    }
  }
  return out
}

// What the table looks like after a move, and whose builds stand.
function applyTo(move, slice, seat, ctx) {
  const id = move.cards[0]
  const hands = slice.hands.map((h, i) => (i === seat ? h.filter(c => c !== id) : h))
  const named = new Set(move.cards.slice(1))
  if (move.action === 'trail') return { ...slice, hands, loose: [...slice.loose, id] }
  const loose = slice.loose.filter(f => !named.has(f))
  const touched = slice.builds.filter(b => b.cards.some(c => named.has(c)))
  const standing = slice.builds.filter(b => !touched.includes(b))
  if (move.action === 'capture') {
    const piles = slice.piles.map((p, i) => (i === seat ? [...p, ...move.cards] : p))
    return { ...slice, hands, loose, builds: standing, piles, lastCapturer: seat }
  }
  return { ...slice, hands, loose, builds: [...standing, { cards: [...move.cards], value: move.value, owner: seat }] }
}

function legal(slice, seat, ctx) {
  const hand = slice.hands[seat]
  const owns = slice.builds.some(b => b.owner === seat)
  const moves = []
  for (const id of hand) {
    moves.push(...captures(slice, seat, id, ctx), ...builds(slice, seat, id, ctx))
    if (!owns) moves.push({ action: 'trail', cards: [id] })
  }
  // One move per outcome, and none that leaves an owner unable to capture.
  const seen = new Set()
  return moves.filter(m => {
    const key = `${m.action}:${[...m.cards].sort().join(',')}:${m.value ?? ''}`
    if (seen.has(key)) return false
    seen.add(key)
    const after = applyTo(m, slice, seat, ctx)
    return after.builds.filter(b => b.owner === seat).every(b => after.hands[seat].some(h => valueOf(ctx, h) === b.value))
  })
}

// --- deals and scoring ---------------------------------------------------

function dealRound(slice, ctx) {
  const s = settings(ctx)
  const pool = createRng((slice.seed ^ Math.imul(slice.deals + 1, 0x9E3779B1)) >>> 0).shuffle(ctx.deck.map(c => c.id))
  const hands = Array.from({ length: ctx.seats }, () => [])
  for (let k = 0; k < s.each; k++) for (let p = 1; p <= ctx.seats; p++) hands[(slice.dealer + p) % ctx.seats].push(pool.shift())
  const loose = pool.splice(0, s.field)
  return {
    ...slice,
    deals: slice.deals + 1,
    hands,
    loose,
    builds: [],
    drawPile: pool,
    community: [],
    piles: Array.from({ length: ctx.seats }, () => []),
    lastCapturer: null,
    phase: 'play',
    next: (slice.dealer + 1) % ctx.seats,
  }
}

// What each side's captured cards score this hand.
export function scoreCaptures(piles, ctx, s) {
  const bySide = Array.from({ length: s.sides }, () => [])
  piles.forEach((pile, seat) => bySide[s.sideOf(seat)].push(...pile))
  const points = bySide.map(cards => cards.reduce((n, id) => n + (s.cardPoints.get(id) || 0), 0))
  // "If two players or partnerships tie for most cards or most spades, nobody
  // scores that point."
  const most = (counts, worth) => {
    const top = Math.max(...counts)
    if (counts.filter(n => n === top).length === 1) points[counts.indexOf(top)] += worth
  }
  most(bySide.map(c => c.length), s.mostCards)
  most(bySide.map(c => c.filter(id => ctx.card(id).suit === 'spades').length), s.mostSpades)
  return points
}

function endHand(slice, ctx) {
  const s = settings(ctx)
  // The last to capture takes what is left on the table.
  const left = [...slice.loose, ...slice.builds.flatMap(b => b.cards)]
  const piles = slice.piles.map((p, i) => (i === slice.lastCapturer ? [...p, ...left] : p))
  const points = scoreCaptures(piles, ctx, s)
  const scores = slice.scores.map((v, i) => v + points[i])
  const done = { ...slice, piles, loose: [], builds: [], scores, lastHand: { points } }
  const top = Math.max(...scores)
  if (top >= s.target) {
    const leaders = scores.map((v, i) => (v === top ? i : -1)).filter(i => i >= 0)
    // A tie at the top plays another deal.
    if (leaders.length === 1) {
      const side = leaders[0]
      return { ...done, phase: 'over', finished: s.teams.length ? s.teams[side][0] : side, winningSide: side, next: null }
    }
  }
  return dealRound({ ...done, dealer: (slice.dealer + 1) % ctx.seats }, ctx)
}

function after(slice, seat, ctx) {
  if (slice.hands.some(h => h.length)) return { ...slice, next: (seat + 1) % ctx.seats }
  if (!slice.drawPile.length) return endHand(slice, ctx)
  // Four more each, none to the table.
  const s = settings(ctx)
  const pool = [...slice.drawPile]
  const hands = slice.hands.map(h => [...h])
  for (let k = 0; k < s.each; k++) for (let p = 1; p <= ctx.seats; p++) if (pool.length) hands[(slice.dealer + p) % ctx.seats].push(pool.shift())
  return { ...slice, hands, drawPile: pool, next: (slice.dealer + 1) % ctx.seats }
}

// --- the shape ------------------------------------------------------------

const SETTINGS = [
  { key: 'cardsEach', label: 'Cards dealt each time', type: 'number', min: 1, max: 13, default: 4 },
  { key: 'field', label: 'Cards dealt to the table', type: 'number', min: 0, max: 12, default: 4 },
  { key: 'target', label: 'Game to', type: 'number', min: 1, max: 1000, default: 21 },
]

export const building = {
  settings: SETTINGS,

  init(base, ctx) {
    const s = settings(ctx)
    const slice = { seed: ctx.seed || 1, deals: 0, dealer: ctx.seats - 1, scores: Array(s.sides).fill(0), finished: null }
    return dealRound(slice, ctx)
  },

  firstPlayer(slice) {
    return slice.next
  },

  legalMoves(slice, seat, ctx) {
    if (slice.phase !== 'play') return []
    return legal(slice, seat, ctx)
  },

  apply(move, slice, seat, ctx) {
    return after(applyTo(move, slice, seat, ctx), seat, ctx)
  },

  winner(slice) {
    return slice.finished
  },

  // Hands are private, and so is what each seat has taken: captures go face
  // down in a pile.
  project(slice, seat) {
    return {
      ...slice,
      hands: slice.hands.map((h, i) => (i === seat ? h : h.map(() => null))),
      drawPile: slice.drawPile.map(() => null),
      piles: slice.piles.map((p, i) => (i === seat ? p : p.map(() => null))),
    }
  },

  table(view, ctx) {
    const name = (seat) => ctx.names[seat] || `Player ${seat + 1}`
    const groups = [{ label: `The table · ${view.drawPile.length} still to deal${view.drawPile.length ? '' : ' (last)'}`, cards: view.loose, selectable: true }]
    for (const b of view.builds) {
      const multiple = b.cards.reduce((n, id) => n + valueOf(ctx, id), 0) > b.value
      groups.push({ label: `${multiple ? 'Multiple build' : 'Build'} of ${b.value} · ${name(b.owner)}`, cards: b.cards, selectable: true })
    }
    if (view.lastHand) groups.push({ label: `Last hand: ${view.lastHand.points.join('–')}`, cards: [] })
    return groups
  },

  describeSeat(view, seat, ctx) {
    const s = settings(ctx)
    const parts = [`${view.piles[seat].length} taken`, `score ${view.scores[s.sideOf(seat)]}`]
    if (seat === view.dealer) parts.push('dealer')
    return parts.join(' · ')
  },

  result(slice, ctx) {
    if (slice.finished === null || slice.finished === undefined) return null
    const s = settings(ctx)
    const shown = ctx.displayNames || ctx.names
    const side = slice.winningSide
    const who = s.teams.length ? s.teams[side].map(i => shown[i]).join(' & ') : shown[side]
    return `${who} ${s.teams.length ? 'win' : 'wins'}, ${slice.scores.join('–')}`
  },

  // Take the most that is worth taking; build towards a card held; trail the
  // card that would give away least.
  policy(view, seat, moves, ctx) {
    const s = settings(ctx)
    const worth = (id) => 1 + (ctx.card(id).suit === 'spades' ? 0.5 : 0) + 2 * (s.cardPoints.get(id) || 0)
    const score = (m) => {
      if (m.action === 'capture') return 10 + m.cards.reduce((n, id) => n + worth(id), 0)
      if (m.action === 'build') return 5 + m.cards.reduce((n, id) => n + worth(id), 0) / 2
      return -worth(m.cards[0]) - (valueOf(ctx, m.cards[0]) ?? 11) / 20
    }
    return moves.reduce((a, b) => (score(b) > score(a) ? b : a))
  },

  describe(move, ctx) {
    const shown = (id) => ctx.card(id)?.display || id
    if (move.action === 'capture') return `takes ${move.cards.slice(1).map(shown).join(' ')} with ${shown(move.cards[0])}`
    if (move.action === 'build') return `builds ${move.value} with ${shown(move.cards[0])}`
    return `trails ${shown(move.cards[0])}`
  },
}
