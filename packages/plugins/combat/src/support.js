// Ranged support (engine#222): pieces that strike at a distance when a friend
// finds the target for them. In Aviation a Searchlight attacks a piece, and
// an anti-aircraft gun that can reach that square shoots it down; an
// Observation Balloon does the same for a piece that moves up to it.
//
//   support:
//     ranges   { type: squares } - the pieces that strike, and how far
//     through  types the reach passes over as if the square were empty
//     spares   types support never brings down
//
// Reach is counted in orthogonal steps that may turn, through empty squares
// (and `through` pieces), to the target's own square.
export function createSupport(spec, { isA, neighbours }) {
  if (!spec) return null
  const ranges = spec.ranges || {}
  const through = spec.through || []
  const spares = spec.spares || []

  const rangeOf = (type) => Number(ranges[type] || 0)
  const passable = (piece) => !piece || through.some(ref => isA(piece.type, ref))

  function stepsBetween(board, from, target, limit) {
    const seen = new Map([[from, 0]])
    const queue = [from]
    while (queue.length) {
      const cell = queue.shift()
      const d = seen.get(cell)
      if (d >= limit) continue
      for (const n of neighbours(cell)) {
        if (n === target) return d + 1
        if (seen.has(n) || !passable(board[n])) continue
        seen.set(n, d + 1)
        queue.push(n)
      }
    }
    return Infinity
  }

  // Whether a piece of `seat` with a range longer than `beyond` reaches
  // `target`.
  function reaches(board, seat, target, beyond = 0) {
    for (const [key, piece] of Object.entries(board)) {
      if (piece.owner !== seat) continue
      const range = rangeOf(piece.type)
      if (range <= beyond) continue
      if (stepsBetween(board, Number(key), target, range) <= range) return true
    }
    return false
  }

  // A finder's attack: the defender falls if support reaches it. A piece that
  // strikes itself falls only to a longer reach.
  function search(board, attacker, defender, cell) {
    if (spares.some(ref => isA(defender.type, ref))) return 'neither'
    return reaches(board, attacker.owner, cell, rangeOf(defender.type)) ? 'attacker' : 'neither'
  }

  const spared = (type) => spares.some(ref => isA(type, ref))

  return { reaches, search, spared, rangeOf }
}
