// A player wins by getting their pieces into a zone of the board.
//
// One rule for every game won by arriving somewhere: King of the Hill's centre,
// Racing Kings' last rank, the tafl corners, Chak's altar, Agon's throne, Dou
// Shou Qi's den, and the far camp of Halma and Chinese Checkers. The game says
// where the zone is; the rule says what counts as being there.
//
//   in            the zone's name, handed to `zone` (each game names its own)
//   piece         the piece that must arrive: a type, or 'any' (the default)
//   fill          every cell of the zone must hold one of the seat's pieces
//                 (Halma), rather than one piece being enough
//   escort        the arriving piece must be ringed by the seat's pieces of
//                 this type (Agon's queen and her guards)
//   equalTurns    a seat that arrives before the last seat of the round has
//                 moved does not win yet: the round is played out, and if a
//                 later seat arrives too it is a draw (Racing Kings: Black
//                 gets one reply to White's arrival)
//
// What the game supplies, because only it knows its board:
//
//   zone(name, seat, state)   the zone for a seat: a list or Set of cells, or
//                             a predicate on a cell (a predicate cannot be
//                             filled, as it cannot be counted)
//   cells(state)              the occupied cells, as [cell, piece] pairs
//                             (default: state.board, an array or an object)
//   neighbours(cell, state)   the cells around one, for `escort`
//   qualifies(state, cell, seat, config)
//                             any further test the arrival must pass, such as
//                             Rollerball's turn about the centre
//   canMove(state, seat, ctx) whether a seat has a move, for `equalTurns`: a
//                             seat left to reply that cannot has not drawn,
//                             it has lost ("if Black does not or cannot")
//
// The rule is told who has just moved (ctx.playerIndex), and only that seat
// can have arrived: nothing moves on the board but the mover's pieces.

function boardCells(state) {
  const board = state.board || []
  if (Array.isArray(board)) return board.map((piece, cell) => [cell, piece])
  return Object.entries(board).map(([key, piece]) => [/^\d+$/.test(key) ? Number(key) : key, piece])
}

const asMember = (zone) => {
  if (!zone) return null
  if (typeof zone === 'function') return zone
  const set = zone instanceof Set ? zone : new Set(zone)
  return (cell) => set.has(cell)
}

// Has `seat` reached the zone? Exported for a game that decides its ending
// inside its own move, as hop does, so the test is written once.
export function reachedZone(state, seat, config) {
  const zone = config.zone ? config.zone(config.in, seat, state) : null
  if (!zone) return false
  const cells = (config.cells || boardCells)(state)
  const owned = (piece) => piece && piece.owner === seat

  if (config.fill) {
    if (typeof zone === 'function') throw new Error('win.zone: a zone to fill must be a list of cells, not a predicate')
    const list = [...zone]
    if (!list.length) return false
    const at = new Map(cells)
    return list.every(cell => owned(at.get(cell))) && cells.some(([, piece]) => owned(piece))
  }

  const inside = asMember(zone)
  const piece = config.piece
  for (const [cell, occupant] of cells) {
    if (!owned(occupant) || !inside(cell)) continue
    if (piece && piece !== 'any' && occupant.type !== piece) continue
    if (config.escort) {
      const around = config.neighbours ? config.neighbours(cell, state) : []
      const ring = new Map(cells)
      const guarded = around.length > 0 && around.every(n => {
        const guard = ring.get(n)
        return owned(guard) && guard.type === config.escort
      })
      if (!guarded) continue
    }
    if (config.qualifies && !config.qualifies(state, cell, seat, config)) continue
    return true
  }
  return false
}

export function createZoneWinRule(config = {}) {
  return {
    id: 'win.zone',
    description: 'A player wins by getting a piece into a zone, or filling it.',
    category: 'terminal',
    requires: [],
    topologyNeeds: [],

    configSchema: {
      in: { type: 'string', default: null },
      piece: { type: 'string', default: 'any' },
      fill: { type: 'boolean', default: false },
      escort: { type: 'string', default: null },
      equalTurns: { type: 'boolean', default: false },
      zone: { type: 'function', default: null },
      cells: { type: 'function', default: null },
      neighbours: { type: 'function', default: null },
      qualifies: { type: 'function', default: null },
      canMove: { type: 'function', default: null },
    },

    hooks: {
      checkWin(state, ctx) {
        const mover = ctx.playerIndex
        if (mover === undefined || mover === null) return null
        if (!config.equalTurns) return reachedZone(state, mover, config) ? mover : null

        // The round is played out before anyone wins, and an arrival in
        // the same round by more than one seat is a draw. Seat 0 opens.
        const seats = ctx.playerCount || 2
        if (mover !== seats - 1) {
          if (!config.canMove || !reachedZone(state, mover, config)) return null
          for (let seat = mover + 1; seat < seats; seat++) if (config.canMove(state, seat, ctx)) return null
          return mover
        }
        const arrived = []
        for (let seat = 0; seat < seats; seat++) if (reachedZone(state, seat, config)) arrived.push(seat)
        if (!arrived.length) return null
        return arrived.length === 1 ? arrived[0] : 'draw'
      },
    },
  }
}
