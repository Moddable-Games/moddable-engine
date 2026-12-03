import { breakthrough } from './breakthrough.js'

// Pawns Only: "First player to promote a pawn wins immediately. If checkmate
// occurs before any promotion, the checkmating player wins." The pawn does not
// become anything - its arrival ends the game - so the variant declares no
// promotion choices and wins as Breakthrough does. Checkmate stays as in chess.
export const pawnsOnly = {
  key: 'pawns-only',
  slug: 'pawns-only',
  winCondition: breakthrough.winCondition,
}
