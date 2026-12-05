// Flags carried from base to base (engine#222, Dover Patrol).
//
//   flags:
//     base     [[row, col], [row, col]] - each seat's Base, where its Flag
//              starts and where both Flags must end
//     side     [[rows], [rows]] - each seat's side of the board
//     recover  types that may lift a Flag left where a mine blew up its
//              carrier
//
// The slice keeps `flags[seat]` for each seat's own Flag:
//   { cell, state: base | carried | loose, mined }
// A carried Flag's cell is its carrier's. Everything about the Flags is
// public: "its whereabouts are known to all".
//
// A side that can never again hold its own Flag can never win; when neither
// side can, combat-plugin.js draws the game (dead positions).
export function createFlags(spec, { cellOf, topology }) {
  if (!spec) return null
  const bases = (spec.base || []).map(cellOf)
  const sides = (spec.side || []).map(rows => new Set(rows))
  const recover = new Set(spec.recover || [])

  const baseOwner = (cell) => bases.indexOf(cell)
  const isBase = (cell) => bases.includes(cell)
  const onSide = (cell, seat) => sides[seat]?.has(topology.toRC(cell)[0])

  const initial = () => bases.map(cell => ({ cell, state: 'base', mined: false }))

  // The Flags carried by the piece on `cell`.
  const carriedAt = (flags, cell) => flags.map((f, seat) => (f.state === 'carried' && f.cell === cell ? seat : -1)).filter(s => s >= 0)

  const home = (flags, seat) => flags[seat].state === 'base' && flags[seat].cell === bases[seat]

  // Whether `seat` holds its own Flag on its own side: on its Base, or
  // carried by one of its pieces there.
  function holdsOwn(flags, board, seat) {
    const f = flags[seat]
    if (home(flags, seat)) return true
    return f.state === 'carried' && board[f.cell]?.owner === seat && onSide(f.cell, seat)
  }

  // No piece stands on a Base except to take the Flag from it, or to bring
  // a Flag home; the enemy Flag only once the player holds its own.
  function canEnter(flags, board, piece, from, to) {
    const owner = baseOwner(to)
    if (owner < 0) return true
    if (owner !== piece.owner) return flags[owner].state === 'base' && flags[owner].cell === to
    const carried = carriedAt(flags, from)
    if (!carried.length) return false
    if (carried.includes(1 - piece.owner) && !carried.includes(piece.owner) && !holdsOwn(flags, board, piece.owner)) return false
    return true
  }

  // A piece has moved: what it carries goes with it, it takes a Flag from the
  // enemy Base or picks up one left on the square, and brings home what it
  // carries to its own Base.
  function afterMove(flags, piece, from, to) {
    const next = flags.map(f => (f.state === 'carried' && f.cell === from ? { ...f, cell: to } : f))
    next.forEach((f, seat) => {
      if (f.cell !== to) return
      if (f.state === 'base' && baseOwner(to) !== piece.owner && seat !== piece.owner) next[seat] = { cell: to, state: 'carried', mined: false }
      if (f.state === 'loose' && (!f.mined || recover.has(piece.type))) next[seat] = { cell: to, state: 'carried', mined: false }
    })
    if (baseOwner(to) === piece.owner) {
      next.forEach((f, seat) => { if (f.state === 'carried' && f.cell === to) next[seat] = { cell: to, state: 'base', mined: false } })
    }
    return next
  }

  // A carrier is gone. Its Flags pass to the piece that beat it, or, where
  // nothing that moves took it, are left on its square: after a mine, for a
  // `recover` piece only.
  function afterLoss(flags, cell, winnerCell, mined) {
    return flags.map(f => {
      if (f.state !== 'carried' || f.cell !== cell) return f
      if (winnerCell !== null && winnerCell !== undefined) return { cell: winnerCell, state: 'carried', mined: false }
      // Run aground on the enemy Base: its Flag stays there.
      if (isBase(cell)) return { cell, state: 'base', mined: false }
      return { cell, state: 'loose', mined: !!mined }
    })
  }

  // A ship carrying a Flag cannot attack the ship carrying the other.
  const canAttack = (flags, from, target) => !(carriedAt(flags, from).length && carriedAt(flags, target).length)

  // Handing a Flag on, to an own piece beside the carrier: on the move after
  // the one that brought the two together. Only to a piece that moves: a
  // Flag given to a mine would be fixed to its square for good.
  function transfers(flags, board, seat, last, neighbours, mobile = () => true) {
    const moves = []
    const cells = new Set(flags.filter(f => f.state === 'carried').map(f => f.cell))
    for (const from of cells) {
      if (board[from]?.owner !== seat || isBase(from)) continue
      for (const to of neighbours(from)) {
        if (board[to]?.owner !== seat || !mobile(board[to]) || !last || (last.to !== from && last.to !== to)) continue
        moves.push({ from, to, transfer: true })
      }
    }
    return moves
  }

  const handOn = (flags, from, to) => flags.map(f => (f.state === 'carried' && f.cell === from ? { ...f, cell: to } : f))

  const won = (flags, seat) => flags[seat].state === 'base' && flags[seat].cell === bases[seat] &&
    flags[1 - seat].state === 'base' && flags[1 - seat].cell === bases[seat]

  return { canRecover: (type) => recover.has(type), initial, isBase, baseOwner, canEnter, afterMove, afterLoss, canAttack, transfers, handOn, won, home, carriedAt, bases }
}
