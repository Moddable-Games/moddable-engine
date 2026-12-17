// What a card, dice or tile table offers as buttons, and when a click on a card
// is the move itself. js/card-table.js draws the table from these, and the
// embed test (js/__tests__/embed-playable.test.js) reads the same two rules to
// decide which moves an embedded player can make. Kept apart from the table so
// the test does not copy them.

// What the buttons are for a set of legal moves. A move made of cards - play,
// give - is one button, pressed once the cards are picked; a move that carries
// a value, a bid, is a button per value; anything else is a move on its own.
export function cardActions(moves) {
  const out = []
  for (const m of moves) {
    // A card with somewhere to go is moved by clicking it, not by a button.
    if (m.to !== undefined && Array.isArray(m.cards)) continue
    const name = m.action || 'play'
    const label = m.value !== undefined ? `${name} ${m.value}${m.points !== undefined ? ` (${m.points})` : ''}` : name
    if (!out.includes(label)) out.push(label)
  }
  return out
}

// When every move is a single card played, a click on a card is the move.
export function oneClick(moves) {
  return moves.length > 0 && moves.every(m => m.action === 'play' && Array.isArray(m.cards) && m.cards.length === 1)
}
