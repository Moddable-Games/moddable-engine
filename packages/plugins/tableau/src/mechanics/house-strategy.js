// Blackjack basic strategy, transcribed cell by cell from the table in the
// "Basic strategy" section of Wikipedia's Blackjack article (read 2027-01-02).
// The table is for "Four to eight decks", "The dealer hits on a soft 17", "A
// double is allowed after a split" and "Only original bets are lost on dealer
// blackjack". The page also says that for a dealer who stands on soft 17
// "only 6 cells would need to be changed", without saying which, so a game
// whose dealer stands plays this table as it is, six cells from the best.
//
// Codes, from the article's key: S stand, H hit, Dh double (if not allowed,
// then hit), Ds double (if not allowed, then stand), SP split, Uh surrender
// (if not allowed, then hit), Us surrender (if not allowed, then stand), Usp
// surrender (if not allowed, then split).
//
// Each row lists the dealer's upcard 2, 3, 4, 5, 6, 7, 8, 9, 10, A.

const HARD = {
  18: 'S S S S S S S S S S',
  17: 'S S S S S S S S S Us',
  16: 'S S S S S H H Uh Uh Uh',
  15: 'S S S S S H H H Uh Uh',
  14: 'S S S S S H H H H H',
  13: 'S S S S S H H H H H',
  12: 'H H S S S H H H H H',
  11: 'Dh Dh Dh Dh Dh Dh Dh Dh Dh Dh',
  10: 'Dh Dh Dh Dh Dh Dh Dh Dh H H',
  9: 'H Dh Dh Dh Dh H H H H H',
  8: 'H H H H H H H H H H',
}

// By the soft total: A,9 is 20, down to A,A at 12 ("for the specific
// circumstance where the player has a pair of aces and is forbidden to split
// but permitted to hit").
const SOFT = {
  20: 'S S S S S S S S S S',
  19: 'S S S S Ds S S S S S',
  18: 'Ds Ds Ds Ds Ds S S H H H',
  17: 'H Dh Dh Dh Dh H H H H H',
  16: 'H H Dh Dh Dh H H H H H',
  15: 'H H Dh Dh Dh H H H H H',
  14: 'H H H Dh Dh H H H H H',
  13: 'H H H Dh Dh H H H H H',
  12: 'H H H H Dh H H H H H',
}

// By the value of one card of the pair (an Ace is 11).
const PAIRS = {
  11: 'SP SP SP SP SP SP SP SP SP SP',
  10: 'S S S S S S S S S S',
  9: 'SP SP SP SP SP S SP SP S S',
  8: 'SP SP SP SP SP SP SP SP SP Usp',
  7: 'SP SP SP SP SP SP H H H H',
  6: 'SP SP SP SP SP H H H H H',
  5: 'Dh Dh Dh Dh Dh Dh Dh Dh H H',
  4: 'H H H SP SP H H H H H',
  3: 'SP SP SP SP SP SP H H H H',
  2: 'SP SP SP SP SP SP H H H H',
}

const cell = (row, upcard) => row.split(' ')[upcard === 11 ? 9 : upcard - 2]

// What the table says for a hand: its total, whether it is soft, the value
// of a pair's card where the hand may be split, and the dealer's upcard (an
// Ace is 11). Returns the code, S H Dh Ds SP Uh Us Usp.
export function basicStrategy({ value, soft, pair, upcard }) {
  if (pair && PAIRS[pair]) return cell(PAIRS[pair], upcard)
  if (soft) return value >= 20 ? 'S' : cell(SOFT[value], upcard)
  if (value >= 18) return 'S'
  return cell(HARD[Math.max(8, value)], upcard)
}

// The code as a move, with the key's fallbacks, from the moves on offer.
export function strategyMove(code, moves) {
  const pick = (action) => moves.find(m => m.action === action)
  const chain = {
    S: ['stand'], H: ['hit'], Dh: ['double', 'hit'], Ds: ['double', 'stand'], SP: ['split', 'hit'],
    Uh: ['surrender', 'hit'], Us: ['surrender', 'stand'], Usp: ['surrender', 'split', 'hit'],
  }[code] || ['stand']
  for (const action of chain) if (pick(action)) return pick(action)
  return pick('stand') || moves[0]
}
