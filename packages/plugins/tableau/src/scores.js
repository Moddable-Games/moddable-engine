// Who leads on the scores at the end of a game. Every table game that ends
// on totals (deals played, rounds, a target reached, chips left) asks this.

// The seats (or sides) holding the top score; `among` limits the ones that
// count, as a table where some seats are out of the game.
export function topScorers(scores, among = scores.map((_, i) => i)) {
  const top = Math.max(...among.map(i => scores[i]))
  return among.filter(i => scores[i] === top)
}

// The one seat with the top score, or a draw when it is shared.
export function winnerOrDraw(scores, among) {
  const leaders = topScorers(scores, among)
  return leaders.length === 1 ? leaders[0] : 'draw'
}
