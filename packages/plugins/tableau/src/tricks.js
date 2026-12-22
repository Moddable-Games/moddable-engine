// Who wins a trick, for every game that plays one.
//
// The rule is the same everywhere: the highest trump wins; with no trump, the
// highest card of the suit led. What differs from game to game is only how a
// card is read, so each game passes its own readings:
//
//   suitOf(card)      the suit a card belongs to in this game
//   strengthOf(card)  how high it ranks within that suit
//   isTrump(card)     whether it counts as a trump in this trick (default: none do)
//   skip(card)        a card that can never win, such as tarot's Excuse
//
// The first card not skipped leads. When every card is skipped, the player
// who led takes the trick.
export function trickWinner(trick, { suitOf, strengthOf, isTrump = () => false, skip = () => false }) {
  const plays = trick.filter(play => !skip(play.card))
  if (!plays.length) return trick[0].seat
  // The card led holds the trick until a trump, or a higher card of the same
  // suit, takes it. So the card holding it is always of the suit led or a
  // trump, and a card of any other suit can never take it.
  let best = plays[0]
  for (const play of plays.slice(1)) {
    const aTrump = isTrump(play.card), bTrump = isTrump(best.card)
    if (aTrump && !bTrump) best = play
    else if (aTrump === bTrump && suitOf(play.card) === suitOf(best.card) && strengthOf(play.card) > strengthOf(best.card)) best = play
  }
  return best.seat
}

// The cards a hand may play to a trick, by the duties most trick games share,
// in the order the rules books give them:
//
//   1. follow the suit led, if you can (a trump led is followed with a trump)
//   2. mustTrump:      unable to follow, play a trump if you hold one
//   3. mustOvertrump:  a trump played must beat the trumps already in the
//                      trick, when the hand holds one that does
//   4. partnerWinning: a function; when it returns true, a player who cannot
//                      follow is free of duties 2 and 3 (Belote)
//
// Cards that skip() names, such as tarot's Excuse, may be played at any time.
// The readings (suitOf, strengthOf, isTrump, skip) are those trickWinner takes.
// A game with further duties of its own narrows this list afterwards.
export function playableCards(hand, trick, {
  suitOf, strengthOf, isTrump = () => false, skip = () => false,
  mustTrump = false, mustOvertrump = false, partnerWinning = null,
}) {
  const lead = trick.find(play => !skip(play.card))
  if (!lead) return hand
  const free = hand.filter(id => skip(id))
  const cards = hand.filter(id => !skip(id))
  const trumps = cards.filter(id => isTrump(id))
  const top = Math.max(-Infinity, ...trick.filter(p => !skip(p.card) && isTrump(p.card)).map(p => strengthOf(p.card)))
  const over = trumps.filter(id => strengthOf(id) > top)
  const trumping = mustOvertrump && over.length ? over : trumps
  if (isTrump(lead.card)) return trumps.length ? [...trumping, ...free] : hand
  const led = suitOf(lead.card)
  const following = cards.filter(id => !isTrump(id) && suitOf(id) === led)
  if (following.length) return [...following, ...free]
  if (!mustTrump || !trumps.length || (partnerWinning && partnerWinning())) return hand
  return [...trumping, ...free]
}
