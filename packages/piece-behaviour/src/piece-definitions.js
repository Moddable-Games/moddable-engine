import { betzaToSpec } from './betza.js'

export const OFFSETS = {
  knight: [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]],
  king: [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]],
  bishop: [[-1, -1], [-1, 1], [1, -1], [1, 1]],
  rook: [[-1, 0], [1, 0], [0, -1], [0, 1]],
  queen: [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]],
  elephant: [[-2, -2], [-2, 2], [2, -2], [2, 2]],
  camel: [[-3, -1], [-3, 1], [-1, -3], [-1, 3], [1, -3], [1, 3], [3, -1], [3, 1]],
  dabbaba: [[-2, 0], [2, 0], [0, -2], [0, 2]],
  zebra: [[-3, -2], [-3, 2], [-2, -3], [-2, 3], [2, -3], [2, 3], [3, -2], [3, 2]],
}

function resolveLeapOffsets(input) {
  if (typeof input === 'string') return OFFSETS[input] || input
  return input
}

// A named leap is geometry, so the board it is made on has the first say. A
// Knight in a volume leaps every signed ordering of (0, 1, 2) - 24 cells, not
// 8 - and only the topology knows how many axes it has. A board that names no
// such set leaves the name to the table above, unchanged.
function leapOffsetsOn(topology, input) {
  if (typeof input === 'string' && topology.getDirections) {
    const own = topology.getDirections(input)
    if (own && own.length) return own
  }
  return resolveLeapOffsets(input)
}

export function rider(dirs, opts = {}) {
  const { maxSteps, minSteps = 1 } = opts
  // A rider that may drive over a piece in its path, taking it and carrying
  // on. Sankaku Shogi's Chariot "can also 'run down' an opponent Soldier,
  // capturing it and continuing its slide whether to a vacant or
  // enemy-occupied cell" (engine#173). `types` names what may be run down and
  // `max` how many in one slide; the victim is the move's `via`, which the
  // plugins already treat as a square taken on the way.
  const runDown = opts.runDown ? { max: 1, ...opts.runDown } : null
  const runsOver = (occupant, isEnemy) => runDown && isEnemy && runDown.types.includes(occupant.type)
  return {
    type: 'rider',
    dirs,
    maxSteps,
    minSteps,
    runDown,
    genMoves(topology, from, board) {
      const rays = topology.rays(from, dirs, maxSteps)
      const moves = []
      // On a sphere two directions can meet at one cell - every step a King
      // takes over a pole lands on the same square - and a move is where the
      // piece ends up, not the way it went. The board says whether its rays
      // can meet, so a flat board pays nothing for it.
      const seen = topology.raysMayMeet ? new Set() : null
      const add = (move) => {
        if (seen) {
          const id = move.via === undefined ? move.to : `${move.to}|${move.via}`
          if (seen.has(id)) return
          seen.add(id)
        }
        moves.push(move)
      }
      for (const ray of rays) {
        let via
        let ranOver = 0
        for (let i = 0; i < ray.length; i++) {
          const pos = ray[i]
          const occupant = board[pos]
          const past = via === undefined ? {} : { via }
          if (occupant) {
            if (occupant.enemy && i + 1 >= minSteps) add({ from, to: pos, capture: true, ...past })
            if (via === undefined && ranOver < runDown?.max && runsOver(occupant, occupant.enemy)) {
              via = pos
              ranOver++
              continue
            }
            break
          }
          if (i + 1 >= minSteps) add(via === undefined ? { from, to: pos } : { from, to: pos, capture: true, via })
        }
      }
      return moves
    },
    attacks(topology, from, target, board) {
      const rays = topology.rays(from, dirs, maxSteps)
      const mover = board[from]
      for (const ray of rays) {
        let ranOver = 0
        for (let i = 0; i < ray.length; i++) {
          const pos = ray[i]
          if (pos === target) return i + 1 >= minSteps
          const occupant = board[pos]
          if (!occupant) continue
          const isEnemy = occupant.enemy !== undefined ? occupant.enemy : (mover && occupant.owner !== mover.owner)
          if (ranOver < (runDown?.max || 0) && runsOver(occupant, isEnemy)) { ranOver++; continue }
          break
        }
      }
      return false
    },
  }
}

// The square that blocks a lame leaper for a given offset.
//   'half'       the midpoint, for even offsets. The Xiangqi Elephant (2,2) is
//                blocked at (1,1).
//   'orthogonal' one unit step along the longer axis. The Xiangqi Horse (2,1)
//                is blocked at (1,0).
//   'plane'      a leap that also changes level, blocked where it would stand
//                had it moved on its own level first. Gygax Chess's Elemental
//                rises by "one cell orthogonally and then one cell up. The
//                intermediate cell MUST be empty."
//   'layer'      the same leap blocked where it would stand had it changed
//                level first: the Elemental's return, "one cell down and then
//                one cell orthogonally".
function lameBlockOffset(mode, dr, dc, dl = 0) {
  if (mode === 'plane') return dl ? [dr, dc, 0] : null
  if (mode === 'layer') return dl ? [0, 0, dl] : null
  if (mode === 'half') {
    if (dr % 2 !== 0 || dc % 2 !== 0) return null
    return [dr / 2, dc / 2]
  }
  if (Math.abs(dr) > Math.abs(dc)) return [Math.sign(dr), 0]
  if (Math.abs(dc) > Math.abs(dr)) return [0, Math.sign(dc)]
  return null
}

export function leaper(offsets, opts = {}) {
  const { lame = null, relay = false } = opts

  // A lame leaper is blocked by an occupied square on the way, so it must be
  // resolved offset by offset rather than through a single leapTargets call.
  function lameTargets(topology, from, board) {
    const resolved = resolveLeapOffsets(offsets)
    if (!Array.isArray(resolved)) return topology.leapTargets(from, resolved)
    const out = []
    for (const offset of resolved) {
      const [dr, dc, dl] = offset
      const target = topology.leapTargets(from, [offset])[0]
      if (target === undefined) continue
      const blockOffset = lameBlockOffset(lame, dr, dc, dl)
      if (blockOffset) {
        const blocker = topology.leapTargets(from, [blockOffset])[0]
        if (blocker !== undefined && board[blocker]) continue
      }
      out.push(target)
    }
    return out
  }

  // Sankaku Shogi's Cavalry: "If this cell is occupied by a friendly piece,
  // it performs an addition leap in any direction without returning to its
  // starting cell. It is permitted only this one additional leap, and this
  // second leap must be to vacant or enemy-occupied cells." The friendly piece
  // stays where it is; the leaper only passes through its square.
  function targetsOf(topology, from, board) {
    return lame ? lameTargets(topology, from, board) : topology.leapTargets(from, leapOffsetsOn(topology, offsets))
  }

  function reach(topology, from, board, isFriendly) {
    const out = []
    // Only the relaying leaper de-duplicates. A board whose offsets can land
    // on one square twice - a four-ring torus - has always listed that move
    // twice, and puzzles were proved against those counts.
    const seen = new Set()
    for (const pos of targetsOf(topology, from, board)) {
      if (!board[pos] || !isFriendly(board[pos])) {
        if (!relay) { out.push(pos); continue }
        if (!seen.has(pos)) { seen.add(pos); out.push(pos) }
        continue
      }
      if (!relay) continue
      for (const onward of targetsOf(topology, pos, board)) {
        if (onward === from || onward === pos || seen.has(onward)) continue
        if (board[onward] && isFriendly(board[onward])) continue
        seen.add(onward)
        out.push(onward)
      }
    }
    return out
  }

  return {
    type: 'leaper',
    offsets,
    lame,
    relay,
    genMoves(topology, from, board) {
      const moves = []
      for (const pos of reach(topology, from, board, (cell) => cell.friendly)) {
        const occupant = board[pos]
        moves.push(occupant && occupant.enemy ? { from, to: pos, capture: true } : { from, to: pos })
      }
      return moves
    },
    // A square is attacked whoever stands on it - a leaper defends its own
    // pieces - so this does not ask what is on the target. It does ask what
    // the first leap lands on, since only a friendly piece there relays.
    attacks(topology, from, target, board) {
      const first = targetsOf(topology, from, board || [])
      if (first.includes(target)) return true
      if (!relay || !board) return false
      const mover = board[from]
      const friendly = (cell) => (cell.friendly !== undefined ? cell.friendly : !!mover && cell.owner === mover.owner)
      for (const pos of first) {
        if (!board[pos] || !friendly(board[pos])) continue
        for (const onward of targetsOf(topology, pos, board)) {
          if (onward === target && onward !== from) return true
        }
      }
      return false
    },
  }
}

/**
 * A quiet move to any empty cell of a region, wherever the piece stands.
 *
 * Gygax Chess's Sylph, once it has dived to the middle board, "may move to
 * the cell directly above it OR any empty one of the six home cells that any
 * friendly Sylph occupied at the start of the game". The destinations are fixed
 * cells rather than offsets from the piece, so no leap describes them.
 *
 * `allows` is a predicate over a cell, as it is for `confine`, so this knows
 * nothing about home squares. It never captures, and so attacks nothing.
 */
export function warp(allows) {
  return {
    type: 'warp',
    genMoves(topology, from, board) {
      const moves = []
      for (const cell of topology.getAllCells()) {
        if (cell !== from && !board[cell] && allows(cell)) moves.push({ from, to: cell })
      }
      return moves
    },
    attacks() {
      return false
    },
  }
}

/**
 * A leap across a region, landing on the first cell beyond it.
 *
 * Dou Shou Qi's Lion and Tiger "jump from a square on one edge of the river to
 * the next non-water square on the other side", and the jump "is blocked if a
 * rat of either color currently occupies any of the intervening water
 * squares". The leap goes only where the first step enters the region; every
 * cell crossed must be empty, and the landing cell is empty or an enemy.
 *
 * `over` is a predicate over a cell, as for `confine`, so this knows nothing
 * about rivers: the plugin decides what the region is.
 */
export function cross(dirs, over) {
  // Where a ray lands: the first cell past a run of empty region cells that
  // starts on the ray's first step.
  function landing(ray, board) {
    if (!ray.length || !over(ray[0])) return null
    for (const pos of ray) {
      if (!over(pos)) return pos
      if (board[pos]) return null
    }
    return null
  }
  return {
    type: 'cross',
    genMoves(topology, from, board) {
      const moves = []
      for (const ray of topology.rays(from, dirs)) {
        const to = landing(ray, board)
        if (to === null) continue
        const occupant = board[to]
        if (!occupant) moves.push({ from, to })
        else if (occupant.enemy) moves.push({ from, to, capture: true })
      }
      return moves
    },
    attacks(topology, from, target, board) {
      return topology.rays(from, dirs).some(ray => landing(ray, board) === target)
    },
  }
}

/**
 * A capture along the board's lines and through its arcs.
 *
 * Surakarta: "The piece travels along a grid line away from its starting
 * intersection. When it reaches an intersection where a loop arc begins, it
 * follows the arc around the corner", and "lands on the first opponent piece it
 * reaches". A capture must pass through at least `minArcs` arcs, and "every
 * intersection along the path, except the destination, must be empty". The
 * piece's own starting point is empty while it travels, so the path may cross
 * it.
 *
 * The arcs are the topology's (`arcStep`), so this knows nothing about loops
 * or corners. A walk that comes back to where it began, going the same way,
 * has found nothing and stops.
 */
export function rail(dirs, opts = {}) {
  const minArcs = opts.minArcs ?? 1
  function strike(topology, from, dir, board) {
    let pos = from
    let heading = dir
    let arcs = 0
    const seen = new Set()
    for (;;) {
      const next = topology.arcStep(pos, heading)
      if (!next) return null
      if (next.arc) arcs++
      pos = next.to
      heading = next.dir
      const key = `${pos}|${heading}`
      if (seen.has(key)) return null
      seen.add(key)
      if (pos === from) continue
      const occupant = board[pos]
      if (!occupant) continue
      return occupant.enemy && arcs >= minArcs ? pos : null
    }
  }
  const directionsOn = (topology) => (typeof dirs === 'string' ? topology.getDirections(dirs) : dirs)
  return {
    type: 'rail',
    genMoves(topology, from, board) {
      if (!topology.arcStep) return []
      const moves = []
      for (const dir of directionsOn(topology)) {
        const to = strike(topology, from, dir, board)
        if (to !== null && !moves.some(m => m.to === to)) moves.push({ from, to, capture: true })
      }
      return moves
    },
    attacks(topology, from, target, board) {
      if (!topology.arcStep) return false
      return directionsOn(topology).some(dir => strike(topology, from, dir, board) === target)
    },
  }
}

/**
 * Keep only the moves that end no further from the centre than they began.
 *
 * Agon's pieces move "either sideways in the same ring, or towards the throne"
 * and never outward. The rings are the topology's (`getRing`), so this knows
 * nothing about thrones; on a board without rings it changes nothing.
 */
export function inwardOnly(primitive) {
  const allowed = (topology, from, to) =>
    typeof topology.getRing !== 'function' || topology.getRing(to) <= topology.getRing(from)
  return {
    type: 'inward',
    inner: primitive,
    genMoves(topology, from, board) {
      return primitive.genMoves(topology, from, board).filter(m => allowed(topology, from, m.to))
    },
    attacks(topology, from, target, board) {
      return allowed(topology, from, target) && primitive.attacks(topology, from, target, board)
    },
  }
}

export function compose(...primitives) {
  return {
    type: 'compound',
    parts: primitives,
    genMoves(topology, from, board) {
      const moves = []
      for (const p of primitives) {
        const m = p.genMoves(topology, from, board)
        for (const move of m) moves.push(move)
      }
      return moves
    },
    attacks(topology, from, target, board) {
      for (const p of primitives) {
        if (p.attacks(topology, from, target, board)) return true
      }
      return false
    },
  }
}

/**
 * Keep only the captures, and only of the pieces this one is allowed to take.
 *
 * Congo's Lions capture each other at range: "if there is a vertical or
 * diagonal line with no pieces between the two lions, the lion may jump to the
 * other lion and capture it". A rider already stops at the first piece it
 * meets, so the line-of-sight is free; what is needed is that it may take that
 * piece only when it is the other Lion, and may not simply move along the line.
 *
 * `allows` is a predicate over the victim, so this says nothing about Lions.
 */
export function targeted(primitive, allows) {
  return {
    type: 'targeted',
    inner: primitive,
    genMoves(topology, from, board) {
      return primitive.genMoves(topology, from, board)
        .filter(m => m.capture && allows(board[m.to]))
    },
    attacks(topology, from, target, board) {
      if (!allows(board[target])) return false
      return primitive.attacks(topology, from, target, board)
    },
  }
}

/**
 * A ray that turns instead of stopping when it runs out of board.
 *
 * Rollerball's Rook on g1 sweeps the whole of rank 1, reaches the corner at a1,
 * turns, and carries on up the entire a-file. Every other primitive walks a
 * fixed direction until a piece or an edge stops it; this one keeps going in a
 * new direction, a declared number of times.
 *
 * `at` decides where a turn is allowed - Rollerball permits it only on the four
 * corners of the board, so a slide that merely reaches an edge stops there. Like
 * every other predicate here it is a plain function over a cell, so this knows
 * nothing about corners, rings or racetracks.
 *
 * `turn` is a quarter turn of the direction vector: 'cw' takes north to east,
 * east to south and so on, which is the way play runs around a ring.
 */
export function reboundRider(dirs, opts = {}) {
  const { turn = 'cw', at = null, maxRebounds = 1 } = opts
  const dirList = Array.isArray(dirs) ? dirs : []

  // 'cw' and 'ccw' are quarter turns of the direction vector: the Rook reaches
  // a corner and carries on around the ring.
  //
  // 'reflect' is a bounce off a wall, which is a different question, because it
  // has to know WHICH wall. A diagonal stopped by the hole in the middle of
  // Rollerball's board is stopped by one of its two components: whichever of
  // them cannot be taken on its own is the one that flips. A ray running up-left
  // into the hole's bottom edge can still go left, so it is the upward half that
  // reverses and the ray continues down-left.
  function nextDirection(topology, at_, [dr, dc]) {
    if (turn === 'ccw') return [-dc, dr]
    if (turn !== 'reflect') return [dc, -dr]
    const open = (d) => (((topology.rays(at_, [d]) || [])[0] || []).length > 0)
    if (!open([dr, 0])) return [-dr, dc]
    if (!open([0, dc])) return [dr, -dc]
    return null
  }

  function walk(topology, from, board) {
    const moves = []
    for (const start of dirList) {
      let cursor = from
      let d = start
      let rebounds = 0
      let blocked = false
      // Guarded rather than `while (true)`: a rebound that returned to where it
      // started would otherwise circle the board for ever.
      for (let leg = 0; leg <= maxRebounds && !blocked; leg++) {
        const ray = (topology.rays(cursor, [d]) || [])[0] || []
        for (const pos of ray) {
          const occupant = board[pos]
          if (occupant) {
            if (occupant.enemy) moves.push({ from, to: pos, capture: true })
            blocked = true
            break
          }
          moves.push({ from, to: pos })
        }
        if (blocked || leg === maxRebounds) break
        // A rebound follows travel. A piece already standing on a corner has
        // not reached one, and letting a zero-length ray turn made a Rook on g1
        // generate the whole of rank 1 twice - once sliding, once "rebounding"
        // out of a direction it could not move in at all.
        if (!ray.length) break
        const end = ray[ray.length - 1]
        if (at && !at(end)) break
        const turned = nextDirection(topology, end, d)
        if (!turned) break
        cursor = end
        d = turned
      }
    }
    return moves
  }

  return {
    type: 'rebound-rider',
    dirs: dirList,
    genMoves(topology, from, board) {
      return walk(topology, from, board)
    },
    // Asking "does this ray reach `target`" is not the same question as "what
    // moves does it have", and must not be answered by filtering the latter.
    // `walk` reports a capture only where the board it is given marks a piece
    // as `enemy`, and the attack path is given the raw board, where nothing is
    // marked. Deriving attacks from moves therefore reported that a rebounding
    // Rook attacked no occupied square at all - so it never attacked a king,
    // and Rollerball's kings could be walked into danger and taken off.
    attacks(topology, from, target, board) {
      for (const start of dirList) {
        let cursor = from
        let d = start
        for (let leg = 0; leg <= maxRebounds; leg++) {
          const ray = (topology.rays(cursor, [d]) || [])[0] || []
          let blocked = false
          for (const pos of ray) {
            // The target square is reached whether or not it is occupied: an
            // occupied square is exactly the one being asked about.
            if (pos === target) return true
            if (board[pos]) { blocked = true; break }
          }
          if (blocked || leg === maxRebounds || !ray.length) break
          const end = ray[ray.length - 1]
          if (at && !at(end)) break
          const turned = nextDirection(topology, end, d)
          if (!turned) break
          cursor = end
          d = turned
        }
      }
      return false
    },
  }
}

/**
 * Move differently depending on where the piece is standing.
 *
 * Every primitive above answers "how does this piece move?" with one answer for
 * the whole board. Some games do not work that way. Congo's Crocodile has a
 * king step everywhere, plus a rook slide along its file TOWARD the river when
 * it is outside the water and ALONG the river once it is in. Rollerball's board
 * is a racetrack and forward means clockwise, so which way forward points
 * depends on which side of the ring the piece is on.
 *
 * That is not a property of the piece and not a property of the seat. It is a
 * property of the square the piece is standing on, which is the thing no
 * primitive could express.
 *
 * `cases` are tried in order and the first whose `where` accepts the origin
 * wins; a case with no `where` is the fallback. `where` is a plain predicate
 * over a cell, so this knows nothing about grids, rivers or racetracks.
 */
export function positional(cases) {
  const pick = (from) => {
    for (const c of cases) {
      if (!c.where || c.where(from)) return c.primitive
    }
    return null
  }
  return {
    type: 'positional',
    cases,
    genMoves(topology, from, board) {
      const primitive = pick(from)
      return primitive ? primitive.genMoves(topology, from, board) : []
    },
    attacks(topology, from, target, board) {
      const primitive = pick(from)
      return primitive ? primitive.attacks(topology, from, target, board) : false
    },
  }
}

/**
 * Keep only the moves that land somewhere the piece is allowed to be.
 *
 * Congo's Lion moves as a king and may never leave its own 3x3 castle. Xiangqi's
 * General and Advisor may never leave the palace. Quang Trung's General and
 * Pawns are held to the middle files. Three games, one idea, and until now the
 * only implementation lived inside the xiangqi plugin, where the chess plugin
 * could not reach it and where it knew about palaces specifically.
 *
 * `allows` is a plain predicate over a cell, so this stays a question about
 * movement rather than about grids: whoever builds the piece decides what the
 * region is and how a cell is tested against it.
 */
export function confine(primitive, allows) {
  return {
    type: 'confined',
    inner: primitive,
    genMoves(topology, from, board) {
      return primitive.genMoves(topology, from, board).filter(m => allows(m.to))
    },
    attacks(topology, from, target, board) {
      // A piece that cannot legally reach a square does not attack it, which is
      // what keeps a confined royal from giving check across the board.
      if (!allows(target)) return false
      return primitive.attacks(topology, from, target, board)
    },
  }
}

export function divergent(movePrimitive, capturePrimitive) {
  return {
    type: 'divergent',
    move: movePrimitive,
    capture: capturePrimitive,
    genMoves(topology, from, board) {
      const moves = []
      // A piece may capture a way it cannot move at all, and then there is no
      // move half: Sankaku's Soldier takes on the second cell along and never
      // goes there otherwise.
      const mMoves = movePrimitive ? movePrimitive.genMoves(topology, from, board) : []
      for (const m of mMoves) {
        if (!m.capture) moves.push(m)
      }
      // And a piece may move a way and never capture at all (Three
      // Musketeers' enemies), with no capture half.
      const cMoves = capturePrimitive ? capturePrimitive.genMoves(topology, from, board) : []
      for (const m of cMoves) {
        if (m.capture) moves.push(m)
      }
      return moves
    },
    attacks(topology, from, target, board) {
      return capturePrimitive ? capturePrimitive.attacks(topology, from, target, board) : false
    },
  }
}

// A bent rider: one or more steps along a first direction, then an unlimited
// slide "outward" along the component directions of that first leg.
// This is the Aanca / Gryphon / Eagle family (metamachy Eagle, grande-acedrex Griffion).
export function bent(opts = {}) {
  const { first = 'diagonal', firstSteps = 1, minSecondLeg = 0, second = null, secondSteps = null } = opts
  // `diagonal` and `orthogonal` are what frontmatter says; `bishop` and `rook`
  // are what the offset table calls them. Without the aliases `first:
  // orthogonal` fell through to the default and turned the wrong way in
  // silence.
  const FAMILY = { diagonal: 'bishop', orthogonal: 'rook' }
  const firstDirs = typeof first === 'string'
    ? (OFFSETS[FAMILY[first] || first] || OFFSETS.bishop)
    : first

  // Which way the move turns after its first leg.
  //
  // The xiangqi cannon and elephant start diagonally and continue orthogonally,
  // which is what this did and still does by default. Janggi's elephant is the
  // other way round - one orthogonal step, then two diagonal steps outward -
  // so `second: 'diagonal'` turns the corner the other way, and the outward
  // diagonals are the two that keep going away from where the piece started.
  function continuations(dr, dc) {
    // A quarter turn within the same family, which is what "then any number of
    // free squares in a perpendicular direction" means. The hook mover does it
    // on the orthogonals and the Capricorn on the diagonals - both appear in
    // Maka-Dai-Dai and Tai - and a diagonal's perpendiculars are the other two
    // diagonals, not its orthogonal components.
    if (second === 'perpendicular') {
      return (dr !== 0 && dc !== 0) ? [[dr, -dc], [-dr, dc]]
        : (dr === 0 ? [[-1, 0], [1, 0]] : [[0, -1], [0, 1]])
    }
    if (second !== 'diagonal') {
      // A diagonal first leg turns onto one of its own components, which is
      // what the xiangqi elephant and cannon do. An orthogonal one has no
      // components to fall back on - decomposing [0,1] gives [0,1] again, and
      // the piece would carry straight on - so it turns square, which is what
      // a hook mover means by turning ninety degrees.
      if (dr === 0) return [[-1, 0], [1, 0]]
      if (dc === 0) return [[0, -1], [0, 1]]
      return [[dr, 0], [0, dc]]
    }
    if (dr !== 0 && dc !== 0) return [[dr, dc]]
    return dr !== 0 ? [[dr, -1], [dr, 1]] : [[-1, dc], [1, dc]]
  }

  // `firstSteps: 'any'` is a hook mover: it "runs orthogonally then turns
  // ninety degrees and continues", so the corner may be any square along the
  // first ray rather than a fixed distance from the start. Maka-Dai-Dai, Tai
  // and Taikyoku all have them, and a fixed knee cannot express one.
  const anyFirst = firstSteps === 'any'

  function legs(topology, from, board) {
    const out = []
    for (const [dr, dc] of firstDirs) {
      const continues = continuations(dr, dc)
      if (anyFirst) {
        // Every square it could stop on is a corner it could turn at, and the
        // run ends at the first piece in the way.
        for (const pos of topology.rays(from, [[dr, dc]])[0] || []) {
          out.push({ kneePos: pos, blocked: !!board[pos], continues })
          if (board[pos]) break
        }
        continue
      }
      const knee = topology.rays(from, [[dr, dc]], firstSteps)[0]
      if (!knee || knee.length < firstSteps) continue
      const kneePos = knee[firstSteps - 1]
      // the knee square itself is a legal destination, and blocks if occupied
      const blocked = !!board[kneePos]
      out.push({ kneePos, blocked, continues })
    }
    return out
  }

  // Every square the piece can reach, capturing what `takes(occupant, pos)`
  // allows. The move generator's board marks each piece `enemy`; the attack
  // test is handed the raw board, with no marks, and asks only about one
  // square.
  function walk(topology, from, board, takes) {
    const moves = []
    for (const { kneePos, blocked, continues } of legs(topology, from, board)) {
      const at = board[kneePos]
      if (at) {
        // the knee is occupied: it blocks the whole ray. It is a capture
        // target only when the second leg has no minimum.
        if (takes(at, kneePos) && minSecondLeg === 0 && !secondSteps) moves.push({ from, to: kneePos, capture: true })
        continue
      }
      // With an exact second leg the knee is a square passed over, never a
      // square landed on: a Janggi Elephant does not stop after one step.
      if (minSecondLeg === 0 && !secondSteps) moves.push({ from, to: kneePos })
      if (blocked) continue
      for (const ray of topology.rays(kneePos, continues, secondSteps || undefined)) {
        for (let i = 0; i < ray.length; i++) {
          const pos = ray[i]
          const occ = board[pos]
          const landing = secondSteps ? i + 1 === secondSteps : i + 1 >= minSecondLeg
          if (occ) {
            // A piece short of the landing square blocks the path rather than
            // offering itself: Janggi's elephant is stopped by anything on
            // either of the two squares it passes over.
            if (takes(occ, pos) && landing) moves.push({ from, to: pos, capture: true })
            break
          }
          if (landing) moves.push({ from, to: pos })
        }
      }
    }
    return moves
  }

  return {
    type: 'bent',
    first,
    firstSteps,
    minSecondLeg,
    genMoves(topology, from, board) {
      return walk(topology, from, board, (occupant) => occupant.enemy)
    },
    // Asked of the raw board, where no piece is marked `enemy`: read that way
    // the Eagle attacked nothing, and Metamachy let a King be left where an
    // Eagle took it.
    attacks(topology, from, target, board) {
      return walk(topology, from, board, (occupant, pos) => pos === target).some(m => m.to === target)
    },
  }
}

/**
 * A move made of up to N single steps, which may capture on each of them.
 *
 * Betza writes it `[aK]` - "an xxxK move possibly followed by a yyyK move, not
 * necessarily in the same direction". Chu Shogi's Lion is `NAD[aK]`: a jump to
 * any square two away, OR up to two King steps.
 *
 * The second step may land back where the piece began, and that is not a
 * degenerate case, it is two named moves:
 *
 *   igui  - step onto an adjacent enemy, take it, and return. The piece
 *           captures without moving.
 *   jitto - step onto an adjacent empty square and return, changing nothing.
 *           A pass, and only available when some adjacent square is empty.
 *
 * A move carries `via`, the square stepped through, so the plugin applying it
 * knows there may be a second piece to take. Every existing consumer reads only
 * `from` and `to`, so `via` costs them nothing.
 */
export function areaMove(dirs, opts = {}) {
  const { steps = 2, sameLine = false, quiet = false } = opts

  // `quiet` is Betza's `m` on the chained leg. The corpus's reading guide is
  // explicit that `mKa3K` is "up to three king steps that must stop on first
  // capture", so nothing is taken along the way and the squares passed over
  // must be empty. That needs no `via` - there is no second victim to record -
  // which is why a quiet walk may be any number of legs while a capturing one
  // may be two - unless it runs in a straight line, where the squares it passes
  // are implied by where it started and stopped and `via` can carry the list.
  // Maka-Dai-Dai's lion dog "can make a three-step lion move along any ONE of
  // the eight orthogonal or diagonal directions". A three-leg move that could
  // TURN would need the whole route recorded, and that is not modelled.
  if (steps > 2 && !quiet && !sameLine) {
    throw new Error(
      `areaMove: ${steps} capturing steps that may change direction is not modelled; ` +
      `a straight run records its route, a turning one would need more than a route`
    )
  }

  // One step in each direction, resolved offset by offset so that an offset
  // leaving the board does not shift the rest along, and so each step knows
  // which way it went - `sameLine` needs the second leg to match the first.
  function neighbours(topology, from) {
    const resolved = resolveLeapOffsets(dirs)
    const offsets = Array.isArray(resolved) ? resolved : null
    if (!offsets) return topology.leapTargets(from, resolved).map(pos => ({ pos, dir: null }))
    const out = []
    for (let i = 0; i < offsets.length; i++) {
      const target = topology.leapTargets(from, [offsets[i]])[0]
      if (target !== undefined) out.push({ pos: target, dir: i })
    }
    return out
  }

  // A run of up to `steps` steps along one direction, taking whatever it passes.
  // It may stop on any of them and may come back the way it went, which is the
  // lion dog's igui and its retreat to the first square. The squares it ate are
  // listed in `via`.
  function straightRun(topology, from, board) {
    const out = new Map()
    const add = (to, route) => {
      const eaten = route.filter(p => board[p])
      const key = `${to}|${eaten.join(',')}`
      if (!out.has(key)) out.set(key, eaten.length ? { from, to, via: eaten } : { from, to })
    }

    for (const start of neighbours(topology, from)) {
      let cursor = from
      const route = []
      for (let leg = 0; leg < steps; leg++) {
        const next = neighbours(topology, cursor).find(n => n.dir === start.dir)
        if (!next) break
        const cell = board[next.pos]
        if (cell && cell.friendly) break
        add(next.pos, route.slice())
        route.push(next.pos)
        cursor = next.pos
      }
      // "capture a piece on the first and second square, and then retreat to
      // the first square", and plain igui off the first.
      for (let taken = 1; taken <= Math.min(2, route.length); taken++) {
        add(from, route.slice(0, taken))
      }
    }
    out.delete(`${from}|`)
    return [...out.values()]
  }

  // Up to `steps` single steps through empty squares, stopping the moment it
  // takes something. A breadth-first walk rather than nested loops, because the
  // number of legs is a parameter here.
  function quietWalk(topology, from, board) {
    const out = new Map()
    let frontier = [{ pos: from, dir: null }]
    const visited = new Set([from])

    for (let leg = 0; leg < steps && frontier.length; leg++) {
      const next = []
      for (const { pos, dir } of frontier) {
        for (const step of neighbours(topology, pos)) {
          if (sameLine && dir !== null && step.dir !== dir) continue
          const cell = board[step.pos]
          if (cell && cell.friendly) continue
          if (cell) {
            // An enemy ends the walk on the square it stands on.
            out.set(step.pos, { from, to: step.pos, capture: true })
            continue
          }
          if (visited.has(step.pos)) continue
          visited.add(step.pos)
          out.set(step.pos, { from, to: step.pos })
          next.push({ pos: step.pos, dir: step.dir })
        }
      }
      frontier = next
    }
    out.delete(from)
    return [...out.values()]
  }

  return {
    type: 'area',
    dirs,
    steps,

    genMoves(topology, from, board) {
      if (quiet) return quietWalk(topology, from, board)
      if (sameLine && steps > 2) return straightRun(topology, from, board)

      // Keyed by destination and by what was taken on the way, because two
      // routes to the same square are the same move unless one of them eats
      // something the other does not.
      const seen = new Map()
      const add = (to, via, tookVia) => {
        const key = `${to}|${tookVia ? via : ''}`
        if (seen.has(key)) return
        seen.set(key, via === null ? { from, to } : { from, to, via })
      }

      for (const { pos: mid, dir } of neighbours(topology, from)) {
        const midCell = board[mid]
        if (midCell && midCell.friendly) continue

        // Stopping after one step is a move in its own right.
        add(mid, null, false)
        if (steps < 2) continue

        for (const step of neighbours(topology, mid)) {
          // `v` on a continuation leg means the same line, read relative to
          // where the piece now stands - not "vertical". A soaring eagle's
          // f[avF] runs two squares along one forward diagonal; it does not
          // turn the corner the way a Lion does.
          if (sameLine && step.dir !== dir) continue
          const dest = step.pos
          if (dest === from) { add(from, mid, Boolean(midCell)); continue }
          const destCell = board[dest]
          if (destCell && destCell.friendly) continue
          add(dest, mid, Boolean(midCell))
        }
      }

      return [...seen.values()]
    },

    attacks(topology, from, target, board) {
      if (quiet) return quietWalk(topology, from, board).some(m => m.to === target)

      // The attack path is handed the raw board, with no friendly/enemy flags
      // on its cells - the same trap that let Rollerball's kings be captured.
      // The attacker is whoever stands on `from`, so ownership is read from
      // there rather than assumed.
      const owner = board[from] ? board[from].owner : undefined
      const blocked = (pos) => {
        const cell = board[pos]
        return Boolean(cell) && cell.owner === owner
      }

      for (const { pos: mid, dir } of neighbours(topology, from)) {
        if (mid === target) return true
        if (steps < 2) continue
        // A piece it cannot step onto is a piece it cannot step past.
        if (blocked(mid)) continue
        for (const step of neighbours(topology, mid)) {
          if (sameLine && step.dir !== dir) continue
          if (step.pos === target) return true
        }
      }
      return false
    },
  }
}

/**
 * Capture without moving.
 *
 * Betza's `x`: the corpus's reading guide gives it as "shooting: `xK` captures
 * an adjacent enemy without moving". Tenjiku's fire demon has it on top of
 * everything else it does.
 *
 * It needs no shape of its own - a move that ends where it began and takes a
 * piece somewhere else is what `via` already carries, and is the same thing a
 * Lion does when it steps onto an adjacent enemy and steps back. The difference
 * is only that this piece never leaves its square, so a friendly or empty
 * neighbour offers it nothing.
 */
export function shoot(dirs) {
  function neighbours(topology, from) {
    const resolved = resolveLeapOffsets(dirs)
    if (!Array.isArray(resolved)) return topology.leapTargets(from, resolved)
    const out = []
    for (const offset of resolved) {
      const target = topology.leapTargets(from, [offset])[0]
      if (target !== undefined) out.push(target)
    }
    return out
  }

  return {
    type: 'shoot',
    dirs,

    genMoves(topology, from, board) {
      const moves = []
      for (const pos of neighbours(topology, from)) {
        const cell = board[pos]
        if (cell && cell.enemy) moves.push({ from, to: from, via: pos, capture: true })
      }
      return moves
    },

    attacks(topology, from, target, board) {
      return neighbours(topology, from).includes(target)
    },
  }
}

/**
 * A slide that may jump pieces beneath it, but only to capture.
 *
 * Betza's `cpp`: `c` capture-only, `pp` hopping with no limit on how many. In
 * Tenjiku these are the four generals, and the source is precise about the
 * limit: they "may jump over any number of pieces (including zero), friend or
 * foe, along a diagonal or orthogonal, but only when making a capture ...
 * However, they may only jump over other pieces of lower rank".
 *
 * Rank is a property of the game, not of the geometry, so it arrives as a map
 * from piece type to a number where 1 is highest. A type the map does not name
 * is beneath everything, which is what makes an ordinary pawn jumpable and the
 * king - explicitly rank 1 - jumpable by nobody.
 *
 * The piece keeps its ordinary sliding move separately: `RcppR` is a rook that
 * ALSO has this. Nothing here generates a quiet move.
 */
export function rangeCapture(dirs, opts = {}) {
  const { ranks = {} } = opts
  const rankOf = (type) => (type in ranks ? ranks[type] : Infinity)

  return {
    type: 'rangeCapture',
    dirs,
    ranks,

    genMoves(topology, from, board) {
      const mover = board[from]
      const mine = rankOf(mover && mover.type)
      const moves = []

      for (const ray of topology.rays(from, dirs)) {
        for (const pos of ray) {
          const cell = board[pos]
          if (!cell) continue                     // empty squares are passed over
          if (cell.enemy) moves.push({ from, to: pos, capture: true })
          // Whether the ray continues past this piece is the whole rule: only
          // something of lower rank can be jumped, friend or foe alike.
          if (!(rankOf(cell.type) > mine)) break
        }
      }
      return moves
    },

    attacks(topology, from, target, board) {
      const mover = board[from]
      const mine = rankOf(mover && mover.type)
      for (const ray of topology.rays(from, dirs)) {
        for (const pos of ray) {
          if (pos === target) return true
          const cell = board[pos]
          if (!cell) continue
          if (!(rankOf(cell.type) > mine)) break
        }
      }
      return false
    },
  }
}

/**
 * Betza's `U`, the universal leaper: "a piece which can jump to any square on
 * the board except the one that it is on."
 *
 * Maka-Dai-Dai's Emperor, which "can jump to any empty square on the board".
 * It asks the topology which squares exist rather than computing them, so it
 * works on any board including one with holes in it.
 */
export function universalLeaper(opts = {}) {
  const { quiet = false } = opts
  return {
    type: 'universal',
    quiet,
    genMoves(topology, from, board) {
      const cells = topology.getAllCells ? topology.getAllCells() : board.map((_, i) => i)
      const moves = []
      for (const pos of cells) {
        if (pos === from) continue
        const cell = board[pos]
        if (cell && cell.friendly) continue
        // The Emperor "can jump to any EMPTY square", so it does not capture.
        if (cell && quiet) continue
        moves.push(cell ? { from, to: pos, capture: true } : { from, to: pos })
      }
      return moves
    },
    attacks(topology, from, target, board) {
      return !quiet && target !== from
    },
  }
}

export function locust(dirs) {
  return {
    type: 'locust',
    dirs,
    genMoves(topology, from, board) {
      if (!topology.jumpPairs) return []
      const moves = []
      for (const { over, landing } of topology.jumpPairs(from, dirs)) {
        const occupant = board[over]
        if (!occupant || !occupant.enemy) continue
        if (board[landing]) continue
        moves.push({ from, to: landing, capture: true, captured: over })
      }
      return moves
    },
    attacks(topology, from, target, board) {
      if (!topology.jumpPairs) return false
      for (const { over, landing } of topology.jumpPairs(from, dirs)) {
        if (over !== target) continue
        if (board[landing]) continue
        return true
      }
      return false
    },
  }
}

export function hopper(dirs, opts = {}) {
  const { captureSlide = false, moveSlide = false } = opts
  return {
    type: 'hopper',
    dirs,
    captureSlide,
    moveSlide,
    genMoves(topology, from, board) {
      const rays = topology.rays(from, dirs)
      const moves = []
      for (const ray of rays) {
        let hurdleFound = false
        for (let i = 0; i < ray.length; i++) {
          const pos = ray[i]
          const occupant = board[pos]
          if (!hurdleFound) {
            if (occupant) { hurdleFound = true }
            continue
          }
          if (captureSlide || moveSlide) {
            if (occupant) {
              if (occupant.enemy) moves.push({ from, to: pos, capture: true })
              break
            }
            if (moveSlide) moves.push({ from, to: pos })
          } else {
            if (occupant) {
              if (occupant.enemy) moves.push({ from, to: pos, capture: true })
            } else {
              moves.push({ from, to: pos })
            }
            break
          }
        }
      }
      return moves
    },
    attacks(topology, from, target, board) {
      const rays = topology.rays(from, dirs)
      for (const ray of rays) {
        let hurdleFound = false
        for (let i = 0; i < ray.length; i++) {
          const pos = ray[i]
          if (!hurdleFound) {
            if (board[pos]) { hurdleFound = true }
            continue
          }
          if (pos === target) return true
          if (captureSlide || moveSlide) {
            if (board[pos]) break
          } else {
            break
          }
        }
      }
      return false
    },
  }
}

/**
 * A movement that only goes one way: towards a target.
 *
 * Atranj's Urdabegini moves "one square towards the opponent's King" (Murray,
 * A History of Chess, 1913, III (13)), so where it may step depends on where
 * another piece stands. This wraps any movement and keeps the moves that bring
 * the piece strictly closer to the nearest piece matching `target`. With no
 * such piece on the board the piece cannot move.
 *
 *     type: toward
 *     move: { type: rider, dirs: all, maxSteps: 1 }
 *     target: { type: king, side: enemy }   # side: enemy | friendly | any
 *     measure: chebyshev                    # a distance the topology provides
 *
 * The target is read from the cells, relative to the piece's own owner, so it
 * names no game and no particular piece, and `measure` is whichever of the
 * topology's distances the variant declares: this knows nothing of grids.
 */
export function toward(primitive, opts = {}) {
  const target = opts.target || {}
  const side = target.side || 'enemy'
  const measureName = opts.measure || 'distance'

  function matches(cell, mover) {
    if (!cell || !mover) return false
    if (target.type !== undefined && cell.type !== target.type) return false
    if (side === 'enemy') return cell.owner !== mover.owner
    if (side === 'friendly') return cell.owner === mover.owner
    return true
  }

  function measure(topology) {
    const fn = topology && topology[measureName]
    if (typeof fn !== 'function') throw new Error(`toward: the topology provides no distance "${measureName}"`)
    return fn
  }

  function targetsOf(board, from) {
    const mover = board[from]
    const out = []
    // An array board is numbered, an object board (hex) is keyed by name.
    for (const key of Object.keys(board)) {
      const pos = Array.isArray(board) ? Number(key) : key
      if (String(pos) !== String(from) && matches(board[key], mover)) out.push(pos)
    }
    return out
  }

  function nearest(dist, pos, targets) {
    let best = Infinity
    for (const t of targets) best = Math.min(best, dist(pos, t))
    return best
  }

  function closer(topology, from, to, board) {
    const targets = targetsOf(board, from)
    if (targets.length === 0) return false
    const dist = measure(topology)
    return nearest(dist, to, targets) < nearest(dist, from, targets)
  }

  return {
    type: 'toward',
    inner: primitive,
    genMoves(topology, from, board) {
      return primitive.genMoves(topology, from, board).filter(m => closer(topology, from, m.to, board))
    },
    attacks(topology, from, square, board) {
      if (!board) return false
      return primitive.attacks(topology, from, square, board) && closer(topology, from, square, board)
    },
  }
}

export function fromConfig(config, resolve) {
  // A movement may be given in the Betza notation its source prints. Only the
  // shogi plugin compiled it, so a chess piece - or a piece built on the create
  // page - declared as `{ betza: 'NAD' }` built nothing.
  if (config && typeof config === 'object' && !Array.isArray(config) && config.betza) {
    return fromConfig(betzaToSpec(config.betza), resolve)
  }
  if (config.divergent) {
    return divergent(
      config.divergent.move ? buildPrimitive(config.divergent.move, resolve) : null,
      config.divergent.capture ? buildPrimitive(config.divergent.capture, resolve) : null
    )
  }
  if (Array.isArray(config)) {
    return compose(...config.map(c => buildPrimitive(c, resolve)))
  }
  return buildPrimitive(config, resolve)
}

function buildPrimitive(spec, resolve) {
  if (typeof spec === 'string' && resolve) return resolve(spec)
  // A divergent part inside a list: a piece that steps one way and also
  // captures another is a compound of the two.
  if (spec && spec.divergent) {
    return divergent(
      spec.divergent.move ? buildPrimitive(spec.divergent.move, resolve) : null,
      spec.divergent.capture ? buildPrimitive(spec.divergent.capture, resolve) : null
    )
  }
  if (spec.type === 'toward') return toward(buildPrimitive(spec.move, resolve), { target: spec.target, measure: spec.measure })
  if (spec.type === 'leaper') return leaper(spec.offsets || spec.dirs, { lame: spec.lame, relay: spec.relay })
  if (spec.type === 'rider') return rider(spec.dirs, { maxSteps: spec.maxSteps, minSteps: spec.minSteps, runDown: spec.runDown })
  if (spec.type === 'hopper') return hopper(spec.dirs, { captureSlide: spec.captureSlide, moveSlide: spec.moveSlide })
  if (spec.type === 'universal') return universalLeaper({ quiet: spec.quiet })
  if (spec.type === 'rangeCapture') return rangeCapture(spec.dirs || spec.offsets, { ranks: spec.ranks })
  if (spec.type === 'shoot') return shoot(spec.dirs || spec.offsets)
  if (spec.type === 'rail') return rail(spec.dirs || 'orthogonal', { minArcs: spec.minArcs })
  if (spec.type === 'area') return areaMove(spec.dirs || spec.offsets, { steps: spec.steps, sameLine: spec.sameLine, quiet: spec.quiet })
  if (spec.type === 'locust') return locust(resolveLeapOffsets(spec.dirs || spec.offsets))
  if (spec.type === 'bent') return bent({ first: spec.first, firstSteps: spec.firstSteps, minSecondLeg: spec.minSecondLeg, second: spec.second, secondSteps: spec.secondSteps })
  if (spec.type === 'compose' && Array.isArray(spec.parts)) {
    const parts = spec.parts.map(p => typeof p === 'string' && resolve ? resolve(p) : buildPrimitive(p, resolve)).filter(Boolean)
    return compose(...parts)
  }
  const keys = spec && typeof spec === 'object' ? Object.keys(spec).join(', ') : String(spec)
  throw new Error(`Unrecognised piece spec: type="${spec?.type}" keys=[${keys}]. Check frontmatter parse output.`)
}
