import { createRng } from '../../../core/index.js'

// Every table game draws its randomness from the seed the game started with,
// mixed with the number of the round, deal or roll in progress, so each one
// is shuffled afresh yet the whole game replays exactly from its seed.
// `salt` separates further draws within the same round, such as a redeal.
export function roundRng(slice, round, salt = 0) {
  return createRng((slice.seed ^ Math.imul(round + 1, 0x9E3779B1) ^ Math.imul(salt, 0x85EBCA6B)) >>> 0)
}

// The game's whole deck, by card id, shuffled for this round.
export function shuffledDeck(slice, ctx, round, salt = 0) {
  return roundRng(slice, round, salt).shuffle(ctx.deck.map(c => c.id))
}
