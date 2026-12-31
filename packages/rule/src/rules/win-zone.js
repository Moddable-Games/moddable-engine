import { boardPieces } from '../board-pieces.js'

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
//
// It also tells the AI how close each seat is (`evaluate`): for a zone one
// piece reaches, the steps its nearest piece has still to take, counted over
// `neighbours`, worth STEP each, and a seat already there worth ARRIVED (Racing
// Kings: Black still has a reply). Distances are taken once per seat and cell,
// so a zone is assumed not to move during a game. Filling is not scored.
// With an escort, each escorting piece beside the arriving piece is worth
// ESCORT and each step one has still to take to it costs ESCORT_STEP: Agon's
// AI, scored on nothing at all, won none of ten games against a random mover.
const STEP = 300
const ARRIVED = 100000
const ESCORT = 150
const ESCORT_STEP = 40

// The steps from `cell` to the nearest cell of `inside`, over `neighbours`;
// Infinity when none can be reached.
function stepsToZone(cell, inside, neighbours, state) {
  if (inside(cell)) return 0
  const seen = new Set([cell])
  let frontier = [cell]
  for (let steps = 1; frontier.length; steps++) {
    const next = []
    for (const from of frontier) {
      for (const to of neighbours(from, state)) {
        if (seen.has(to)) continue
        if (inside(to)) return steps
        seen.add(to)
        next.push(to)
      }
    }
    frontier = next
  }
  return Infinity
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
  const cells = (config.cells || boardPieces)(state)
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
  const distances = new Map()
  // The steps `seat`'s nearest qualifying piece has to take, or null when it
  // has none or no zone.
  function distance(state, seat) {
    const zone = config.zone ? config.zone(config.in, seat, state) : null
    if (!zone) return null
    const inside = asMember(zone)
    if (!distances.has(seat)) distances.set(seat, new Map())
    const known = distances.get(seat)
    let best = Infinity
    for (const [cell, piece] of (config.cells || boardPieces)(state)) {
      if (!piece || piece.owner !== seat) continue
      if (config.piece && config.piece !== 'any' && piece.type !== config.piece) continue
      if (!known.has(cell)) known.set(cell, stepsToZone(cell, inside, config.neighbours, state))
      best = Math.min(best, known.get(cell))
    }
    return best === Infinity ? null : best
  }

  // How well `seat`'s escort stands around its arriving piece.
  function escortScore(state, seat) {
    const cells = (config.cells || boardPieces)(state)
    const arriving = cells.find(([, piece]) => piece && piece.owner === seat &&
      (!config.piece || config.piece === 'any' || piece.type === config.piece))
    if (!arriving) return 0
    const ring = new Set(config.neighbours(arriving[0], state))
    let score = 0
    for (const [cell, piece] of cells) {
      if (!piece || piece.owner !== seat || piece.type !== config.escort) continue
      if (ring.has(cell)) { score += ESCORT; continue }
      const steps = stepsToZone(cell, (c) => ring.has(c), config.neighbours, state)
      if (steps !== Infinity) score -= steps * ESCORT_STEP
    }
    return score
  }

  return {
    id: 'win.zone',
    description: 'A player wins by getting a piece into a zone, or filling it.',
    category: 'terminal',
    requires: [],
    topologyNeeds: [],
    gameSupplies: ['zone'],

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
      evaluate(state, ctx) {
        if (config.fill || !config.neighbours) return 0
        let score = 0
        for (let seat = 0; seat < (ctx.playerCount || 2); seat++) {
          const steps = distance(state, seat)
          if (steps === null) continue
          const value = config.escort
            ? (reachedZone(state, seat, config) ? ARRIVED : -steps * STEP + escortScore(state, seat))
            : steps === 0 ? ARRIVED : -steps * STEP
          score += seat === ctx.playerIndex ? value : -value
        }
        return score
      },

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
