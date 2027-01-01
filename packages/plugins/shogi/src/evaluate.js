import { UNVALUED } from '../../../piece-behaviour/index.js'

const values = {
  king: 20000, rook: 500, bishop: 400, gold: 300, silver: 250,
  knight: 200, lance: 180, pawn: 80,
  promoted_rook: 600, promoted_bishop: 500,
  promoted_silver: 310, promoted_knight: 310,
  promoted_lance: 310, promoted_pawn: 310,
}

// A piece in hand counts for this share of its worth on the board.
export const HAND_SHARE = 0.8
// The pieces the count has a value for. Any other counts as piece-behaviour's
// UNVALUED, and the plugin, which knows how it moves, adds the rest.
export const hasPieceValue = (type) => Object.prototype.hasOwnProperty.call(values, type)

export function shogiEvaluate(state, playerIndex) {
  if (!state.board) return 0
  let score = 0

  // A board is an array on a grid and a map keyed by the topology's own cell
  // names elsewhere - hex writes "-5,5". Iterating the values covers both, and
  // material does not care where a piece stands.
  const cells = Array.isArray(state.board) ? state.board : Object.values(state.board)
  for (const piece of cells) {
    if (!piece) continue
    const value = values[piece.type] || UNVALUED
    if (piece.owner === playerIndex) score += value
    else score -= value
  }

  const myHand = state.hands?.[playerIndex] || []
  for (const type of myHand) score += Math.round((values[type] || UNVALUED) * HAND_SHARE)
  if (state.hands) {
    for (let i = 0; i < state.hands.length; i++) {
      if (i === playerIndex) continue
      for (const type of state.hands[i] || []) score -= Math.round((values[type] || UNVALUED) * HAND_SHARE)
    }
  }

  return score
}
