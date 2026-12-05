import { warnUnknownConfigKeys, createRng } from '../../../core/index.js'
import { createSupport } from './support.js'
import { createTerrain, createTable } from './terrain.js'
import { createFlags } from './flags.js'

export const CONFIG_KEYS = new Set([
  'army', 'ranks', 'movement', 'directions', 'combat', 'equal', 'rangedAttack',
  'goal', 'impassable', 'deploy', 'vocabulary', 'covered', 'values', 'setup',
  'attack', 'groups', 'noAttack', 'slideToAttack', 'hopOver', 'repel', 'regions',
  'entry', 'confine', 'proximity', 'support', 'terrain', 'table', 'walls', 'flags',
])

// Hidden-rank combat on a shared board (engine#222): L'Attaque and the games
// that grew from it - Dover Patrol, Aviation, Tri-Tactics. Each side's pieces
// are known to their owner and covered to the other; when two meet, the game's
// rules decide which is taken, and both are shown. A game is the keys below in
// its frontmatter; nothing here knows a piece by name.
//
// Pieces and fights
//   army          the pieces each side has: { type: count }
//   ranks         each type's rank, higher beating lower: { type: number }
//   groups        names for sets of types: { name: [types or groups] }.
//                 Anywhere a type is named, a group may be
//   combat        exceptions to rank, first match wins: { attacker, defender,
//                 defenderIn (a region of the defender's), result, repel }.
//                 result is attacker | defender | both | neither, or support
//                 (the attacker's side's ranged support decides: support.js)
//   table         a value table read instead of rank (terrain.js)
//   equal         what equal ranks do (both, by default)
//   repel         { types, to } - a piece of these types that loses a fight is
//                 driven back to an empty square of its own region `to`
//                 rather than taken, unless the rule that beat it says
//                 `repel: false`
//   goal          capture: [types] - taking one wins;
//                 occupy: [{ region, types, via }] - one of `types` reaching a
//                 square of the enemy's `region` wins (`via: river`: having
//                 come up a river from the sea);
//                 drawWithout: [types] - a draw once neither side has any
//   values        what the AI thinks a type is worth, where rank is not it
//
// Moving
//   movement      how a type moves, where it is not one step: none, ride (any
//                 distance along a clear line), king (one step, diagonals
//                 too) or hop (one step, or two in a line over an empty square
//                 or a `hopOver` piece, and over walls)
//   directions    the board's name for the lines pieces move along
//   impassable    squares no piece enters or crosses, as [row, col]
//   walls         lines along square edges no piece steps or attacks across:
//                 each a list of grid corners [row, col], row 0 col 0 being
//                 the board's top-left corner
//   regions       named squares, one list per seat: { name: [[...], [...]] };
//                 a seat's list may be { rows: [...] } for whole rows
//   entry         { region: { own, enemy } } - who may stand there: free
//                 (default), never, transit (anyone, but a piece still there
//                 at the end of its owner's next move is forfeit), or a list
//                 of types
//   confine       { type: region } - a type that never leaves its own region
//
// Attacking
//   attack        turn (default): an attack is a turn of its own, by a piece
//                 facing an enemy, and neither moves. arrival: a piece moves,
//                 and then its player may attack one enemy back to back with
//                 it, or say "no attack"; the attacker stays where it moved to
//   rangedAttack  (turn) types that attack the first piece down a clear line
//   slideToAttack (arrival) types that may run any distance along a clear line,
//                 but only to attack on arriving
//   noAttack      types that never attack
//   proximity     [{ type, spares, needsSupport }] - a piece that brings down
//                 an enemy moving back to back with it, whether it attacks or
//                 not; `needsSupport` only if its side's support reaches
//   support       pieces that strike at range (support.js)
//   terrain       land, sea and river (terrain.js)
//   flags         Flags carried from base to base (flags.js)
//
// Setting up
//   deploy        { rows: [[...], [...]], spare: { rows, count }, exclude:
//                 [regions], fixed: { type: region } } - the rows each seat
//                 arranges its army in, unseen by the other. The army is dealt
//                 into them at random from the game's seed; `count` pieces go
//                 to the spare rows, a `fixed` type starts on its region and
//                 stays; each seat swaps pieces and moves them to empty
//                 squares until it declares itself ready
//   setup         a written position, played as written, already deployed
//   vocabulary    the symbol each type is written with, per seat
//   covered       the type a covered piece shows as (hidden by default)
//
// Moves: `{ from, to }` moves a piece; `{ from, to, attack: true }` attacks;
// `{ action: 'no attack' }` declines; `{ from, to, transfer: true }` hands a
// Flag on; in deployment `{ from, to, swap: true }` and `{ action: 'ready' }`.
export function createCombatPlugin(variantConfig = {}, context = {}) {
  const config = {
    army: {}, ranks: {}, movement: {}, directions: 'orthogonal', combat: [], equal: 'both',
    rangedAttack: [], goal: {}, impassable: [], deploy: null, covered: 'hidden', values: {},
    attack: 'turn', groups: {}, noAttack: [], slideToAttack: [], hopOver: [], repel: null,
    regions: {}, entry: {}, confine: {}, proximity: [], support: null, terrain: null,
    table: null, walls: [], flags: null,
    ...variantConfig,
  }
  warnUnknownConfigKeys('combat', variantConfig, CONFIG_KEYS)

  const names = context.definition?.players?.names || context.definition?.players || ['blue', 'red']
  const seats = 2
  const HIDDEN = config.covered
  const vocabulary = config.vocabulary || {}
  const arrival = config.attack === 'arrival'
  const goal = config.goal || {}

  // --- types and groups ---------------------------------------------------------

  const groupCache = new Map()
  function members(name) {
    if (groupCache.has(name)) return groupCache.get(name)
    const set = new Set()
    groupCache.set(name, set)
    const list = config.groups[name]
    if (Array.isArray(list)) for (const ref of list) for (const t of members(ref)) set.add(t)
    else set.add(name)
    return set
  }
  // Whether `type` is `ref`: a type, a group, or a list of either.
  const isA = (type, ref) => {
    if (ref === undefined || ref === null) return false
    if (Array.isArray(ref)) return ref.some(r => isA(type, r))
    return members(ref).has(type)
  }
  const goalTypes = (type) => isA(type, goal.capture || [])

  let topology = null
  let openingSeat = 0
  let blocked = new Set()
  let walls = new Set()
  let regions = {}
  let support = null
  let terrain = null
  let table = null
  let flags = null

  const cellOf = (ref) => (Array.isArray(ref) ? topology.toIndex(ref[0], ref[1]) : ref)
  const moverType = (type) => config.movement[type] || 'step'
  const rankOf = (type) => Number(config.ranks[type] ?? 0)

  // --- the board ----------------------------------------------------------------

  const edge = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`)
  const walled = (a, b) => walls.has(edge(a, b))

  // A wall runs along square edges between grid corners. Every edge it covers
  // separates the two squares either side of it.
  function buildWalls() {
    const out = new Set()
    const at = (r, c) => (r >= 0 && c >= 0 && r < topology.rows && c < topology.cols ? topology.toIndex(r, c) : null)
    for (const line of config.walls || []) {
      for (let i = 1; i < line.length; i++) {
        const [r1, c1] = line[i - 1], [r2, c2] = line[i]
        if (r1 === r2) {
          for (let c = Math.min(c1, c2); c < Math.max(c1, c2); c++) {
            const a = at(r1 - 1, c), b = at(r1, c)
            if (a !== null && b !== null) out.add(edge(a, b))
          }
        } else if (c1 === c2) {
          for (let r = Math.min(r1, r2); r < Math.max(r1, r2); r++) {
            const a = at(r, c1 - 1), b = at(r, c1)
            if (a !== null && b !== null) out.add(edge(a, b))
          }
        } else {
          throw new Error(`combat: a wall runs along square edges, not from [${r1},${c1}] to [${r2},${c2}]`)
        }
      }
    }
    return out
  }

  // The squares back to back with `cell`: beside it, not across a wall.
  function neighbours(cell) {
    const out = []
    for (const ray of topology.rays(cell, 'orthogonal')) {
      const n = ray[0]
      if (n === undefined || blocked.has(n) || walled(cell, n)) continue
      out.push(n)
    }
    return out
  }

  const inRegion = (name, seat, cell) => !!regions[name]?.[seat]?.has(cell)
  const regionOwner = (name, cell) => (regions[name] ? regions[name].findIndex(set => set.has(cell)) : -1)

  // --- setting up -----------------------------------------------------------------

  const rowsCells = (rows) => {
    const cells = []
    for (const r of rows || []) for (let c = 0; c < topology.cols; c++) {
      const cell = topology.toIndex(r, c)
      if (!blocked.has(cell)) cells.push(cell)
    }
    return cells
  }

  // Squares a seat's army is dealt into: its rows, less impassable squares,
  // excluded regions, Bases and the squares a fixed type starts on.
  function deployCells(seat) {
    const excluded = new Set()
    for (const name of config.deploy?.exclude || []) for (const cell of regions[name]?.[seat] || []) excluded.add(cell)
    for (const name of Object.values(config.deploy?.fixed || {})) for (const cell of regions[name]?.[seat] || []) excluded.add(cell)
    if (flags) for (const cell of flags.bases) excluded.add(cell)
    return rowsCells(config.deploy?.rows?.[seat]).filter(cell => !excluded.has(cell))
  }
  const spareCells = (seat) => rowsCells(config.deploy?.spare?.rows?.[seat])

  // The army, one entry per piece, in the order `army` lists it.
  function armyList() {
    const out = []
    for (const [type, count] of Object.entries(config.army)) for (let i = 0; i < Number(count); i++) out.push(type)
    return out
  }

  function freshSlice(board, phase) {
    const slice = {
      board,
      phase,
      ready: [phase === 'play', phase === 'play'],
      toMove: openingSeat,
      winner: null,
      captured: [[], []],
      lastCombat: null,
      pending: null,
    }
    if (flags) slice.flags = flags.initial()
    return slice
  }

  // The opening: each seat's army dealt at random into its squares. A written
  // position (`setup`) is played as written instead, already deployed.
  function opening(rng) {
    const board = {}
    const written = typeof config.setup === 'string' && config.setup.trim() && topology.parsePosition
      ? topology.parsePosition(config.setup, vocabulary) : null
    if (written) {
      const entries = Array.isArray(written) ? written.map((p, i) => [i, p]) : Object.entries(written)
      for (const [cell, piece] of entries) if (piece) board[Number(cell)] = { type: piece.type, owner: piece.owner }
      return freshSlice(board, 'play')
    }
    for (let seat = 0; seat < seats; seat++) {
      const pieces = armyList()
      // A fixed type starts on its region, one piece to a square.
      for (const [type, name] of Object.entries(config.deploy?.fixed || {})) {
        for (const cell of regions[name]?.[seat] || []) {
          const i = pieces.indexOf(type)
          if (i < 0) break
          pieces.splice(i, 1)
          board[cell] = { type, owner: seat, fixed: true }
        }
      }
      const spareCount = Number(config.deploy?.spare?.count || 0)
      const main = rng.shuffle(deployCells(seat))
      const spare = rng.shuffle(spareCells(seat).filter(cell => !board[cell]))
      const mainCount = pieces.length - spareCount
      if (mainCount > main.length || spareCount > spare.length) {
        throw new Error(`combat: seat ${seat} has ${pieces.length} pieces to place and ${main.length} + ${spare.length} squares`)
      }
      const dealt = rng.shuffle(pieces)
      // Where the board has land and sea, a piece that must keep to one is
      // dealt onto it while squares of it last (a deal that left a land piece
      // at sea would hand it to the first ship). The rest fill what is left.
      const keeps = (type) => (terrain ? terrain.boundTo(type) : null)
      const free = dealt.filter(type => !keeps(type))
      const bound = dealt.filter(type => keeps(type))
      // The spare row takes pieces at home anywhere first.
      const toSpare = [...free, ...bound].slice(0, spareCount)
      toSpare.forEach((type, i) => { board[spare[i]] = { type, owner: seat } })
      const rest = [...dealt]
      for (const type of toSpare) rest.splice(rest.indexOf(type), 1)
      const open = [...main]
      const place = (type, fits) => {
        const i = open.findIndex(fits)
        const cell = open.splice(i < 0 ? 0 : i, 1)[0]
        board[cell] = { type, owner: seat }
      }
      for (const type of rest.filter(keeps)) place(type, cell => terrain.elementAt(cell, { type }) === keeps(type))
      for (const type of rest.filter(type => !keeps(type))) place(type, () => true)
    }
    return freshSlice(board, config.deploy ? 'deploy' : 'play')
  }

  function deployMoves(slice, seat) {
    const own = Object.keys(slice.board).map(Number).filter(cell => slice.board[cell]?.owner === seat && !slice.board[cell].fixed)
    const moves = [{ action: 'ready' }]
    for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) {
      if (slice.board[own[i]].type !== slice.board[own[j]].type) moves.push({ from: own[i], to: own[j], swap: true })
    }
    // A piece may also move to an empty square of the same rows it stands in.
    const zones = [new Set(deployCells(seat)), new Set(spareCells(seat))]
    for (const from of own) {
      const zone = zones.find(z => z.has(from))
      if (!zone) continue
      for (const to of zone) if (!slice.board[to]) moves.push({ from, to, swap: true })
    }
    return moves
  }

  // --- fights -------------------------------------------------------------------

  // What happens when the piece on `from` attacks the one on `to`: terrain
  // first, then the game's exceptions, then its table or rank.
  function decide(board, attacker, defender, from, to) {
    const decided = terrain?.decide(attacker, defender, from, to)
    if (decided) return { result: decided, repel: true }
    for (const rule of config.combat) {
      if (rule.attacker !== undefined && !isA(attacker.type, rule.attacker)) continue
      if (rule.defender !== undefined && !isA(defender.type, rule.defender)) continue
      if (rule.defenderIn !== undefined && !inRegion(rule.defenderIn, defender.owner, to)) continue
      const result = rule.result === 'support'
        ? (support ? support.search(board, attacker, defender, to) : 'neither')
        : rule.result
      return { result, repel: rule.repel !== false }
    }
    const fromTable = table?.(attacker, defender, from, to)
    if (fromTable) return { result: fromTable, repel: true }
    const a = rankOf(attacker.type), d = rankOf(defender.type)
    return { result: a > d ? 'attacker' : a < d ? 'defender' : config.equal, repel: true }
  }

  const takes = (result) => result === 'attacker' || result === 'both'
  const loses = (result) => result === 'defender' || result === 'both'

  // --- moves --------------------------------------------------------------------

  const lines = (cell) => topology.rays(cell, config.directions)

  // Whether a piece may stand on `to`, having come from `from`.
  function canStand(slice, piece, from, to) {
    for (const [name, rule] of Object.entries(config.entry)) {
      const owner = regionOwner(name, to)
      if (owner < 0) continue
      const who = owner === piece.owner ? rule.own : rule.enemy
      if (who === 'never') return false
      if (Array.isArray(who) && !isA(piece.type, who)) return false
    }
    for (const [ref, name] of Object.entries(config.confine)) {
      if (isA(piece.type, ref) && !inRegion(name, piece.owner, to)) return false
    }
    if (flags && !flags.canEnter(slice.flags, slice.board, piece, from, to)) return false
    return true
  }

  // Where a piece could move to, before asking whether it may stand there.
  function destinations(board, piece, from) {
    const how = moverType(piece.type)
    if (how === 'none') return []
    const runs = how === 'ride' || isA(piece.type, config.slideToAttack)
    const out = []
    const sets = how === 'king' ? ['orthogonal', 'diagonal'] : ['orthogonal']
    for (const set of sets) for (const ray of topology.rays(from, set)) {
      let prev = from
      for (let i = 0; i < ray.length; i++) {
        const to = ray[i]
        if (blocked.has(to) || walled(prev, to) || board[to]) break
        out.push({ to, steps: i + 1 })
        prev = to
        if (!runs) break
      }
      if (how === 'hop' && ray.length >= 2) {
        const [mid, to] = ray
        const over = board[mid]
        if (!blocked.has(mid) && !blocked.has(to) && !board[to] && (!over || isA(over.type, config.hopOver))) {
          out.push({ to, steps: 2, hop: true })
        }
      }
    }
    return out
  }

  // The enemies back to back with `cell` that the piece there may attack.
  function targets(slice, cell, piece, leaving) {
    if (isA(piece.type, config.noAttack)) return []
    return neighbours(cell).filter(n => n !== leaving && slice.board[n] && slice.board[n].owner !== piece.owner &&
      (!flags || flags.canAttack(slice.flags, leaving ?? cell, n)))
  }

  // An attack as a turn of its own (`attack: turn`).
  function turnMoves(slice, seat) {
    const ranged = config.rangedAttack || []
    const moves = []
    for (const [key, piece] of Object.entries(slice.board)) {
      if (!piece || piece.owner !== seat) continue
      const from = Number(key)
      const how = moverType(piece.type)
      if (how === 'none') continue
      for (const ray of lines(from)) {
        for (let i = 0; i < ray.length; i++) {
          const to = ray[i]
          if (blocked.has(to)) break
          const there = slice.board[to]
          if (there) {
            if (there.owner !== seat && (i === 0 || isA(piece.type, ranged)) && !isA(piece.type, config.noAttack)) moves.push({ from, to, attack: true })
            break
          }
          if (canStand(slice, piece, from, to)) moves.push({ from, to })
          if (how !== 'ride') break
        }
      }
    }
    return moves
  }

  // The piece a seat must move off a Base before anything else.
  const stuckOnBase = (slice, seat) => (flags
    ? Object.keys(slice.board).map(Number).find(cell => slice.board[cell].owner === seat && flags.isBase(cell))
    : undefined)

  // A move, then an attack or not (`attack: arrival`).
  function arrivalMoves(slice, seat) {
    if (slice.pending) {
      const { cell, must } = slice.pending
      const attacks = targets(slice, cell, slice.board[cell]).map(to => ({ from: cell, to, attack: true }))
      return must ? attacks : [{ action: 'no attack' }, ...attacks]
    }
    const stuck = stuckOnBase(slice, seat)
    const moves = []
    for (const [key, piece] of Object.entries(slice.board)) {
      if (piece.owner !== seat || piece.fixed && moverType(piece.type) === 'none') continue
      const from = Number(key)
      if (stuck !== undefined && from !== stuck) continue
      for (const { to, steps, hop } of destinations(slice.board, piece, from)) {
        if (!canStand(slice, piece, from, to)) continue
        // A run beyond one square is only ever to attack.
        if (steps > 1 && !hop && moverType(piece.type) !== 'ride') {
          if (targets(slice, to, piece, from).length) moves.push({ from, to, run: true })
          continue
        }
        moves.push({ from, to })
      }
    }
    if (flags && stuck === undefined) moves.push(...flags.transfers(slice.flags, slice.board, seat, slice.lastBySeat?.[seat], neighbours, mobile))
    return moves
  }

  const playMoves = (slice, seat) => (arrival ? arrivalMoves(slice, seat) : turnMoves(slice, seat))

  function legalMoves(slice) {
    if (!slice || slice.winner !== null) return []
    if (slice.phase === 'deploy') return deployMoves(slice, slice.toMove)
    return playMoves(slice, slice.toMove)
  }

  const sameMove = (a, b) => (a.action || null) === (b.action || null) && a.from === b.from && a.to === b.to &&
    !!a.attack === !!b.attack && !!a.transfer === !!b.transfer

  // --- playing a move -------------------------------------------------------------

  // A working copy of a slice, which `play` changes and returns. The slice it
  // was made from is never written to.
  function draft(slice) {
    return { ...slice, board: { ...slice.board }, captured: slice.captured.map(list => list.slice()), events: [] }
  }

  // Takes the piece on `cell` off the board. A carried Flag passes to
  // `winnerCell`, or stays on the square (after a mine, `mined`).
  function take(s, cell, winnerCell = null, mined = false) {
    const piece = s.board[cell]
    if (!piece) return
    delete s.board[cell]
    s.captured[piece.owner].push(piece.type)
    if (flags) s.flags = flags.afterLoss(s.flags, cell, winnerCell, mined)
  }

  // A piece that would be taken but is driven back to its own region instead.
  function driveBack(s, cell) {
    const piece = s.board[cell]
    const home = [...(regions[config.repel.to]?.[piece.owner] || [])].find(c => !s.board[c])
    if (home === undefined) return take(s, cell)
    delete s.board[cell]
    s.board[home] = { ...piece, revealed: true }
    s.events.push({ kind: 'repelled', from: cell, to: home, type: piece.type })
  }

  const reveal = (s, cell) => { if (s.board[cell]) s.board[cell] = { ...s.board[cell], revealed: true } }
  const mobile = (piece) => piece && moverType(piece.type) !== 'none'

  // The piece on `from` attacks the one on `to`.
  function fight(s, from, to, seat) {
    const attacker = s.board[from], defender = s.board[to]
    const { result, repel } = decide(s.board, attacker, defender, from, to)
    s.lastCombat = { from, to, attacker: attacker.type, defender: defender.type, result, seat }
    const lose = (cell, piece, winnerCell) => {
      if (repel && config.repel && isA(piece.type, config.repel.types)) return driveBack(s, cell)
      const winner = winnerCell === null ? null : s.board[winnerCell]
      take(s, cell, mobile(winner) ? winnerCell : null, winner && !mobile(winner))
    }
    if (result === 'both') { lose(to, defender, null); lose(from, attacker, null) }
    else if (result === 'attacker') lose(to, defender, from)
    else if (result === 'defender') lose(from, attacker, to)
    reveal(s, from)
    reveal(s, to)
    if (takes(result) && goalTypes(defender.type)) s.winner = seat
  }

  // The enemies back to back with `cell` that bring down whatever moves there.
  function threats(s, cell, mover) {
    const out = []
    for (const n of neighbours(cell)) {
      const piece = s.board[n]
      if (!piece || piece.owner === mover.owner) continue
      const spec = config.proximity.find(p => isA(piece.type, p.type))
      if (!spec || isA(mover.type, spec.spares)) continue
      out.push({ cell: n, spec })
    }
    return out
  }

  const fires = (s, cell, threat) => !threat.spec.needsSupport ||
    (!!support && !support.spared(s.board[cell].type) && support.reaches(s.board, s.board[threat.cell].owner, cell))

  function blowUp(s, cell, threatCell, seat) {
    const mover = s.board[cell], threat = s.board[threatCell]
    s.lastCombat = { from: cell, to: threatCell, attacker: mover.type, defender: threat.type, result: 'defender', seat, blown: true }
    reveal(s, threatCell)
    take(s, cell, null, true)
  }

  // A piece has arrived on `cell`. Whatever lies in wait beside it acts now,
  // except a piece the mover could take by attacking it: that one acts only if
  // it is still there once the mover has attacked or not. The deferred
  // squares are returned.
  function arrive(s, cell, seat, leaving) {
    const deferred = []
    for (const threat of threats(s, cell, s.board[cell])) {
      const mover = s.board[cell]
      const canTake = targets(s, cell, mover, leaving).includes(threat.cell) &&
        takes(decide(s.board, mover, s.board[threat.cell], cell, threat.cell).result)
      if (canTake) { deferred.push(threat.cell); continue }
      if (fires(s, cell, threat)) { blowUp(s, cell, threat.cell, seat); return [] }
    }
    return deferred
  }

  function afterAttack(s, cell, deferred, seat) {
    if (!s.board[cell]) return
    for (const threatCell of deferred) {
      if (!s.board[threatCell]) continue
      const threat = threats(s, cell, s.board[cell]).find(t => t.cell === threatCell)
      if (threat && fires(s, cell, threat)) return blowUp(s, cell, threatCell, seat)
    }
  }

  // Whether a piece arriving on `to` from `from` wins by standing there.
  function occupies(piece, before, from, to, seat) {
    for (const aim of goal.occupy || []) {
      if (!inRegion(aim.region, 1 - seat, to) || !isA(piece.type, aim.types)) continue
      if (aim.via === 'river' && !(terrain?.isRiver(from) && before.viaRiver)) continue
      return true
    }
    return false
  }

  function moveOn(s, move, seat) {
    const before = s.board[move.from]
    const piece = { ...before, moved: true }
    if (terrain) {
      // A piece that came up a river from the sea; anything else that stands
      // on land forgets it.
      if (terrain.isRiver(move.to)) piece.viaRiver = terrain.isSea(move.from) || (terrain.isRiver(move.from) && !!before.viaRiver)
      else delete piece.viaRiver
    }
    delete s.board[move.from]
    s.board[move.to] = piece
    if (flags) s.flags = flags.afterMove(s.flags, piece, move.from, move.to)
    if (occupies(piece, before, move.from, move.to, seat)) s.winner = seat
    if (flags && flags.won(s.flags, seat)) s.winner = seat
  }

  function play(move, slice, quick = false) {
    const seat = slice.toMove
    if (slice.phase === 'deploy') {
      if (move.action === 'ready') {
        const ready = slice.ready.map((r, s) => r || s === seat)
        const waiting = ready.findIndex(r => !r)
        if (waiting >= 0) return { ...slice, ready, toMove: waiting }
        return { ...slice, ready, phase: 'play', toMove: openingSeat }
      }
      const board = { ...slice.board }
      ;[board[move.from], board[move.to]] = [board[move.to], board[move.from]]
      for (const cell of [move.from, move.to]) if (!board[cell]) delete board[cell]
      return { ...slice, board }
    }

    const s = draft(slice)
    s.lastCombat = null
    s.pending = null
    let arrivedOn = null

    if (!arrival) {
      if (move.attack) fight(s, move.from, move.to, seat)
      else moveOn(s, move, seat)
      return endTurn(s, seat, move, move.to, quick)
    }

    if (move.action === 'no attack' || move.attack) {
      const { cell, deferred } = slice.pending
      if (move.attack) fight(s, move.from, move.to, seat)
      afterAttack(s, cell, deferred || [], seat)
      return endTurn(s, seat, move, cell, quick)
    }
    if (move.transfer) {
      s.flags = flags.handOn(s.flags, move.from, move.to)
      return endTurn(s, seat, move, null, quick)
    }

    moveOn(s, move, seat)
    arrivedOn = move.to
    if (s.winner === null) {
      const deferred = arrive(s, move.to, seat, move.from)
      const piece = s.board[move.to]
      if (piece && targets(s, move.to, piece).length) {
        s.pending = { cell: move.to, must: !!move.run, deferred }
        s.lastBySeat = { ...(slice.lastBySeat || {}), [seat]: { from: move.from, to: move.to } }
        return s
      }
      afterAttack(s, move.to, deferred, seat)
    }
    return endTurn(s, seat, move, arrivedOn, quick)
  }

  // The end of a seat's turn: transit squares, then the other seat's turn,
  // and whether it has anything it can do.
  function endTurn(s, seat, move, arrivedOn, quick) {
    for (const [name, rule] of Object.entries(config.entry)) {
      for (const [key, piece] of Object.entries(s.board)) {
        const cell = Number(key)
        if (piece.owner !== seat || cell === arrivedOn) continue
        const owner = regionOwner(name, cell)
        if (owner < 0) continue
        if ((owner === seat ? rule.own : rule.enemy) === 'transit') {
          take(s, cell)
          s.events.push({ kind: 'forfeit', at: cell, type: piece.type })
        }
      }
    }
    // The last piece each seat moved, and where: an attack after a move, or a
    // declined one, keeps the move that led to it, and handing a Flag on
    // clears it so that it cannot be handed on again at once.
    if (move.transfer) s.lastBySeat = { ...(s.lastBySeat || {}), [seat]: { from: null, to: null } }
    else if (!move.action && !(arrival && move.attack)) s.lastBySeat = { ...(s.lastBySeat || {}), [seat]: { from: move.from, to: move.to } }
    s.quiet = s.lastCombat ? 0 : (s.quiet || 0) + 1
    s.toMove = 1 - seat
    if (s.winner === null && goal.drawWithout) {
      const holds = (owner) => Object.values(s.board).some(p => p.owner === owner && isA(p.type, goal.drawWithout))
      if (!holds(0) && !holds(1)) s.winner = 'draw'
    }
    if (quick || s.winner !== null) return s
    // A piece on a Base that cannot leave it runs aground.
    const stuck = stuckOnBase(s, s.toMove)
    if (stuck !== undefined && !arrivalMoves(s, s.toMove).length) {
      s.events.push({ kind: 'aground', at: stuck, type: s.board[stuck].type })
      take(s, stuck)
    }
    // A side with nothing it can do has lost; where Flags are played, only to
    // a side whose own Flag is home, and otherwise it is a draw.
    if (!playMoves(s, s.toMove).length) s.winner = !flags || flags.home(s.flags, seat) ? seat : 'draw'
    else if (dead(s)) {
      s.winner = 'draw'
      s.events.push({ kind: 'dead' })
    }
    return s
  }

  // --- dead positions -------------------------------------------------------------
  //
  // A side wins only while its own Flag is home, so a side that can never get
  // its own Flag back can never win. When that is true of both sides, nothing
  // either side does can end the game, and it is drawn at once. The check
  // over-estimates what a side can do (it ignores where pieces stand and
  // whether they can reach one another), so a position it calls dead is dead;
  // one it lets go on may still be dead, and is left to the players. Pieces
  // never return to the board, so what a side has can only shrink.

  // Every result a fight between these two types could have, anywhere on the
  // board. A result that rests on ranged support could be any.
  const resultsMemo = new Map()
  function results(attackerType, attackerOwner, defenderType) {
    const key = `${attackerType}|${attackerOwner}|${defenderType}`
    if (resultsMemo.has(key)) return resultsMemo.get(key)
    const out = new Set()
    const attacker = { type: attackerType, owner: attackerOwner }
    const defender = { type: defenderType, owner: 1 - attackerOwner }
    const supported = config.combat.some(rule => rule.result === 'support' &&
      (rule.attacker === undefined || isA(attackerType, rule.attacker)) &&
      (rule.defender === undefined || isA(defenderType, rule.defender)))
    if (supported) for (const r of ['attacker', 'defender', 'both', 'neither']) out.add(r)
    for (let to = 0; !supported && to < topology.rows * topology.cols; to++) {
      if (blocked.has(to)) continue
      for (const from of neighbours(to)) {
        const { result } = decide({}, attacker, defender, from, to)
        if (result !== 'support') out.add(result)
      }
    }
    resultsMemo.set(key, out)
    return out
  }

  // Whether an attacker of this type could ever fight a defender of that one.
  // Where a piece attacks after arriving, one that is brought down on arrival
  // beside the defender never gets to attack it, unless it could take it.
  function canFight(attackerType, attackerOwner, defenderType) {
    if (moverType(attackerType) === 'none' || isA(attackerType, config.noAttack)) return false
    if (config.attack !== 'arrival') return true
    const spec = config.proximity.find(p => isA(defenderType, p.type))
    if (!spec || spec.needsSupport || isA(attackerType, spec.spares)) return true
    return [...results(attackerType, attackerOwner, defenderType)].some(takes)
  }

  // Whether `seat` could ever again hold its own Flag.
  function canRegainFlag(s, seat) {
    const flag = s.flags[seat]
    if (flags.home(s.flags, seat)) return true
    const holder = flag.state === 'carried' ? s.board[flag.cell] : null
    if (holder?.owner === seat) return true
    // Still on the Base it was taken from: a carrier lost there leaves it home.
    if (flag.cell === flags.bases[seat]) return true
    const types = (owner) => new Set(Object.values(s.board).filter(p => p.owner === owner).map(p => p.type))
    const own = types(seat), enemy = types(1 - seat)
    const ownMobile = [...own].filter(t => moverType(t) !== 'none')
    // A Flag passes only to a piece that moves.
    if (!ownMobile.length) return false
    // A Flag left on a square with nothing to say who may lift it, or one this
    // side can lift.
    if (flag.state === 'loose' && (!flag.mined || ownMobile.some(flags.canRecover))) return true
    if (ownMobile.some(flags.canRecover)) return true
    const enemyMobile = [...enemy].filter(t => moverType(t) !== 'none')
    if (flag.state === 'loose' && !enemyMobile.some(flags.canRecover)) return false
    // Rules that leave a Flag on a square for anyone: a piece forfeit, or one
    // driven back with nowhere to go.
    if (Object.values(config.entry).some(rule => rule.own === 'transit' || rule.enemy === 'transit') || config.repel) return true
    // Otherwise an enemy piece holds it, or one may pick it up and hand it on to
    // any other that moves. This side gets it back by beating the holder with
    // a piece that moves, or by both going down, leaving it for anyone.
    const holders = new Set(enemyMobile)
    if (holder) holders.add(holder.type)
    for (const carrier of holders) {
      for (const piece of own) {
        const moves = moverType(piece) !== 'none'
        if (canFight(piece, seat, carrier)) {
          const r = results(piece, seat, carrier)
          if ((moves && r.has('attacker')) || r.has('both')) return true
        }
        if (canFight(carrier, 1 - seat, piece)) {
          const r = results(carrier, 1 - seat, piece)
          if ((moves && r.has('defender')) || r.has('both')) return true
        }
      }
    }
    return false
  }

  // Neither side can ever win.
  const dead = (s) => !!flags && !canRegainFlag(s, 0) && !canRegainFlag(s, 1)

  // What a seat may know: its own pieces, and of the other side's only those
  // shown in combat. A covered piece keeps its owner and whether it has moved,
  // which the other side watched happen. Flags are public.
  function projectForSeat(slice, seat) {
    if (!slice || !slice.board) return slice
    const board = {}
    for (const [cell, piece] of Object.entries(slice.board)) {
      board[cell] = piece.owner === seat || piece.revealed ? piece : { type: HIDDEN, owner: piece.owner, ...(piece.moved ? { moved: true } : {}) }
    }
    return { ...slice, board }
  }

  // --- the AI ---------------------------------------------------------------------
  //
  // It plays from its own seat's view, so it knows no more than a player
  // would. A move is judged by playing it on that view; an attack on a covered
  // piece is played once for every type the piece could still be, weighted by
  // how many of each are unaccounted for.

  const WIN = 1e6
  const GUESSED_WIN = 60
  const valueOf = (type) => Number(config.values[type] ?? (config.ranks[type] !== undefined ? rankOf(type) + 1 : 2))

  // The types a covered enemy piece could be, with how many of each are
  // unaccounted for: the army, less what has been taken and what is shown.
  function unknownPool(view, enemy) {
    const pool = { ...config.army }
    for (const type of view.captured[enemy]) pool[type] = (pool[type] || 0) - 1
    for (const piece of Object.values(view.board)) {
      if (piece.owner === enemy && piece.type !== HIDDEN) pool[piece.type] = (pool[piece.type] || 0) - 1
    }
    return pool
  }

  function meanValue(pool) {
    let total = 0, count = 0
    for (const [type, n] of Object.entries(pool)) if (n > 0) { total += n * valueOf(type); count += n }
    return count ? total / count : 1
  }

  function material(board, seat, hiddenValue) {
    let m = 0
    for (const piece of Object.values(board)) {
      const v = piece.type === HIDDEN ? hiddenValue : valueOf(piece.type)
      m += piece.owner === seat ? v : -v
    }
    return m
  }

  function outcome(view, move, seat, hiddenValue) {
    const after = play(move, view, true)
    if (after.winner === seat) return { score: WIN, after }
    if (after.winner === 1 - seat) return { score: -WIN, after }
    if (after.winner === 'draw') return { score: -50, after }
    return { score: material(after.board, seat, hiddenValue) - material(view.board, seat, hiddenValue), after }
  }

  function attackValue(view, move, seat, pool, hiddenValue) {
    const defender = view.board[move.to]
    if (defender.type !== HIDDEN) return outcome(view, move, seat, hiddenValue).score
    let total = 0, weight = 0
    for (const [type, count] of Object.entries(pool)) {
      if (count <= 0) continue
      // A piece that has moved is not one that never moves.
      if (defender.moved && moverType(type) === 'none') continue
      const guess = { ...view, board: { ...view.board, [move.to]: { ...defender, type } } }
      // A win that is only a guess counts for a large haul, not for certain:
      // otherwise any covered piece might be the Flag, and every attack on
      // one looks worth any risk.
      const score = outcome(guess, move, seat, hiddenValue).score
      total += count * Math.max(-GUESSED_WIN, Math.min(GUESSED_WIN, score))
      weight += count
    }
    return weight ? total / weight : 0
  }

  // Steps from every square to the nearest of `cells`, around pieces and
  // walls. With `onto`, standing on a target counts; otherwise standing next
  // to one does.
  function stepsTo(view, cells, onto = false) {
    const dist = new Map()
    const queue = []
    for (const t of cells) {
      // The search starts only from empty squares: a piece standing beside a
      // target is not a way through to it.
      if (onto) { if (!dist.has(t) && !view.board[t]) { dist.set(t, 0); queue.push(t) } continue }
      for (const n of neighbours(t)) if (!dist.has(n) && !view.board[n]) { dist.set(n, 1); queue.push(n) }
    }
    while (queue.length) {
      const cell = queue.shift()
      for (const n of neighbours(cell)) {
        if (dist.has(n) || view.board[n]) continue
        dist.set(n, dist.get(cell) + 1)
        queue.push(n)
      }
    }
    return dist
  }

  // How far every square is from `target` for a piece that must get there
  // whatever stands in the way: a piece on the way costs the moves it takes to
  // clear it rather than closing the road (a carrier whose harbour mouth its
  // own side has crowded would otherwise see no way home at all).
  function costTo(view, target, seat) {
    const cost = new Map([[target, 0]])
    const open = [target]
    while (open.length) {
      open.sort((a, b) => cost.get(a) - cost.get(b))
      const cell = open.shift()
      for (const n of neighbours(cell)) {
        const piece = view.board[n]
        const step = !piece ? 1 : piece.owner === seat ? 4 : 6
        const c = cost.get(cell) + step
        if (cost.has(n) && cost.get(n) <= c) continue
        cost.set(n, c)
        open.push(n)
      }
    }
    return cost
  }

  // Where a piece of `type` wants to be: its goal squares, if it is a piece
  // that wins by getting somewhere, and the enemies worth fighting.
  function aims(view, piece, seat) {
    const enemy = 1 - seat
    const goals = []
    for (const aim of goal.occupy || []) if (isA(piece.type, aim.types)) goals.push(...(regions[aim.region]?.[enemy] || []))
    if (flags) {
      const f = view.flags
      if (f[enemy].state === 'base' && f[enemy].cell === flags.bases[enemy]) goals.push(flags.bases[enemy])
      // A Flag left adrift, for a piece allowed to lift it.
      for (const flag of f) if (flag.state === 'loose' && (!flag.mined || flags.canRecover(piece.type))) goals.push(flag.cell)
    }
    const prey = []
    for (const [key, other] of Object.entries(view.board)) {
      if (other.owner !== enemy) continue
      const cell = Number(key)
      if (other.type === HIDDEN || takes(decide(view.board, piece, other, cell, cell).result)) prey.push(cell)
    }
    return { goals, prey }
  }

  function backRow(seat) {
    const rows = config.deploy?.rows?.[seat] || []
    let best = rows[0], far = -1
    for (const r of rows) {
      const d = Math.min(...(config.deploy.rows[1 - seat] || [r]).map(e => Math.abs(e - r)))
      if (d > far) { far = d; best = r }
    }
    return best
  }

  // Steps from `start` to every square, around walls and nothing else.
  function openSteps(start) {
    const dist = new Map([[start, 0]])
    const queue = [start]
    while (queue.length) {
      const cell = queue.shift()
      for (const n of neighbours(cell)) if (!dist.has(n)) { dist.set(n, dist.get(cell) + 1); queue.push(n) }
    }
    return dist
  }

  // The squares on a shortest way from a side's Base to the enemy's rows: in
  // a walled harbour, the corridor its Flag has to come home by.
  function corridor(seat) {
    if (!flags) return new Set()
    const fromBase = openSteps(flags.bases[seat])
    const far = [...rowsCells(config.deploy?.rows?.[1 - seat] || [])]
    const toFar = stepsFromAll(far)
    let shortest = Infinity
    for (const cell of far) shortest = Math.min(shortest, fromBase.get(cell) ?? Infinity)
    const on = new Set()
    for (const [cell, d] of fromBase) if (cell !== flags.bases[seat] && d + (toFar.get(cell) ?? Infinity) === shortest) on.add(cell)
    return on
  }

  function stepsFromAll(cells) {
    const dist = new Map(cells.map(c => [c, 0]))
    const queue = [...cells]
    while (queue.length) {
      const cell = queue.shift()
      for (const n of neighbours(cell)) if (!dist.has(n)) { dist.set(n, dist.get(cell) + 1); queue.push(n) }
    }
    return dist
  }

  function deployPolicy(view, seat, moves) {
    // A piece that never moves does not stand in the way home: a mine dealt
    // into the harbour mouth would shut the side's own Flag out for good.
    const way = corridor(seat)
    for (const cell of way) {
      const piece = view.board[cell]
      if (!piece || piece.owner !== seat || mobile(piece)) continue
      const swap = moves.find(m => m.swap && ((m.from === cell && !way.has(m.to)) || (m.to === cell && !way.has(m.from))) &&
        mobile(view.board[m.from === cell ? m.to : m.from]))
      if (swap) return swap
    }
    // A piece whose loss loses the game goes on the back row; then ready.
    for (const [key, piece] of Object.entries(view.board)) {
      if (piece.owner !== seat || !goalTypes(piece.type)) continue
      const cell = Number(key)
      if (topology.toRC(cell)[0] === backRow(seat)) continue
      const swap = moves.find(m => m.swap && view.board[m.to] && ((m.from === cell && topology.toRC(m.to)[0] === backRow(seat)) || (m.to === cell && topology.toRC(m.from)[0] === backRow(seat))))
      if (swap) return swap
    }
    return moves.find(m => m.action === 'ready') || moves[0]
  }

  function policy(slice, seat, moves, opts = {}) {
    if (!moves.length) return null
    const view = projectForSeat(slice, seat)
    if (slice.phase === 'deploy') return deployPolicy(view, seat, moves)
    // Randomness comes from the caller's seeded source; without one the
    // choice is deterministic.
    const random = opts.random || (() => 0)
    if ((opts.difficulty || 'medium') === 'beginner') return moves[Math.floor(random() * moves.length)]
    const enemy = 1 - seat
    const pool = unknownPool(view, enemy)
    const hiddenValue = meanValue(pool)
    // A fight also shows what the defender is; the longer nobody has fought,
    // the more that is worth.
    const curiosity = (move) => (view.board[move.to]?.type === HIDDEN ? 2 + Math.min(slice.quiet || 0, 80) * 0.6 : 0)
    const bestAttack = (after) => {
      let best = 0
      // Valued as the attack itself will be, curiosity included, so that a
      // long quiet spell draws pieces forward and not only into a fight they
      // are already beside.
      for (const m of arrivalMoves(after, seat)) if (m.attack) best = Math.max(best, attackValue(after, m, seat, pool, hiddenValue) + curiosity(m) / 10)
      return best
    }
    const routes = new Map()
    // The searches run over empty squares, so they never reach a square a
    // piece stands on - the one it is leaving included. Such a square is one
    // step further than the nearest square beside it, or 1 if it stands next
    // to a target already. Reading it as unreachable made every move off it
    // look like a long stride forward.
    const reach = (map, cell, targets) => {
      if (map.has(cell)) return map.get(cell)
      let best = 30
      for (const n of neighbours(cell)) {
        if (targets?.has(n)) return 1
        if (map.has(n)) best = Math.min(best, map.get(n) + 1)
      }
      return best
    }
    const homeward = new Map()
    const distance = (piece, cell, from) => {
      // A piece carrying a Flag has one aim: its own Base.
      if (flags && flags.carriedAt(view.flags, from).length) {
        if (!homeward.has(from)) homeward.set(from, costTo({ ...view, board: { ...view.board, [from]: undefined } }, flags.bases[seat], seat))
        return 3 * (homeward.get(from).get(cell) ?? 60)
      }
      if (!routes.has(piece.type)) {
        const { goals, prey } = aims(view, piece, seat)
        routes.set(piece.type, { goals: goals.length ? stepsTo(view, goals, true) : null, prey: stepsTo(view, prey), preyCells: new Set(prey) })
      }
      const r = routes.get(piece.type)
      const prey = reach(r.prey, cell, r.preyCells)
      return r.goals ? Math.min(prey, reach(r.goals, cell) * 0.5) : prey
    }
    // The squares on each own carrier's cheapest way home, and what each
    // costs it from there. A carrier walled in by its own side otherwise
    // waits for ever.
    const inTheWay = new Set()
    const routeCost = new Map()
    const carrying = (cell) => !!flags && flags.carriedAt(view.flags, cell).length > 0
    if (flags) {
      for (const flag of view.flags) {
        const from = flag.cell
        if (flag.state !== 'carried' || view.board[from]?.owner !== seat) continue
        const cost = costTo({ ...view, board: { ...view.board, [from]: undefined } }, flags.bases[seat], seat)
        let cell = from
        for (let guard = 0; guard < 64 && cell !== flags.bases[seat]; guard++) {
          const next = neighbours(cell).filter(n => cost.has(n)).sort((a, b) => cost.get(a) - cost.get(b))[0]
          if (next === undefined || cost.get(next) >= (cost.get(cell) ?? Infinity)) break
          if (next !== flags.bases[seat]) { inTheWay.add(next); routeCost.set(next, cost.get(next)) }
          cell = next
        }
      }
    }
    let best = moves[0], bestValue = -Infinity
    for (const move of moves) {
      let value
      if (move.action === 'no attack') value = 0
      else if (move.attack) value = attackValue(view, move, seat, pool, hiddenValue) * 10 + curiosity(move)
      else if (move.transfer) value = 0.5
      else {
        const piece = view.board[move.from]
        const { score, after } = outcome(view, move, seat, hiddenValue)
        value = score * 10
        if (score > -WIN && score < WIN) {
          if (after.pending) value += 8 * bestAttack(after)
          // The board is read with the moving piece lifted, so its own square
          // does not block the way it is leaving by.
          value += distance(piece, move.from, move.from) - distance(piece, move.to, move.from)
          // Undoing its own last move gains nothing, and two sides doing it
          // forever is a game that never ends.
          const last = slice.lastBySeat?.[seat]
          if (last && last.from === move.to && last.to === move.from) value -= 3
          if (!carrying(move.from)) {
            // Where the route is all there is (a crowded harbour with one way
            // out), the queue files out along it, away from home.
            if (inTheWay.has(move.from) && inTheWay.has(move.to) && routeCost.get(move.to) > routeCost.get(move.from)) value += 4
          }
        }
      }
      value += random() * 0.5
      if (value > bestValue) { bestValue = value; best = move }
    }
    return best
  }

  // --- the plugin -------------------------------------------------------------------

  const cellName = (cell) => {
    const [r, c] = topology.toRC(cell)
    return 'abcdefghijklmnopqrstuvwxyz'[c] + (topology.rows - r)
  }
  const pieceName = (type) => String(type).replace(/-/g, ' ')
  const seatName = (seat) => {
    const n = String(names[seat] ?? seat)
    return n.charAt(0).toUpperCase() + n.slice(1)
  }

  function flagState(slice, seat) {
    const f = slice.flags[seat]
    if (f.state === 'base') return f.cell === flags.bases[seat] ? 'Flag home' : `Flag on the enemy base`
    if (f.state === 'carried') return `Flag carried at ${cellName(f.cell)}`
    return `Flag adrift at ${cellName(f.cell)}`
  }

  const outcomeText = (fight) => ({
    attacker: `${pieceName(fight.attacker)} takes ${pieceName(fight.defender)}`,
    defender: `${pieceName(fight.defender)} takes ${pieceName(fight.attacker)}`,
    both: `${pieceName(fight.attacker)} and ${pieceName(fight.defender)} both fall`,
    neither: `${pieceName(fight.attacker)} and ${pieceName(fight.defender)}: neither is taken`,
  }[fight.result])

  return {
    sliceName: 'combat',
    // `play` builds every slice it returns and never writes to the one it is
    // handed; `applymove-is-pure.test.js` holds it to that.
    pureApplyMove: true,
    pieceTypes: [...Object.keys(config.army), HIDDEN],
    vocabulary,
    config,
    projectForSeat,

    init(pluginConfig, { request } = {}) {
      topology = request ? request('core.topology') : null
      openingSeat = (request && request('core.players')?.startIndex) || 0
      blocked = new Set((config.impassable || []).map(cellOf))
      walls = buildWalls()
      // A region is a list of squares per seat, or `{ rows }` for whole rows.
      regions = Object.fromEntries(Object.entries(config.regions).map(([name, lists]) =>
        [name, lists.map(list => new Set(Array.isArray(list) ? list.map(cellOf) : rowsCells(list.rows)))]))
      support = createSupport(config.support, { isA, neighbours })
      terrain = createTerrain(config.terrain, { cellOf, isA })
      table = createTable(config.table, { isA, terrain })
      flags = createFlags(config.flags, { cellOf, topology })
      const core = request ? request('core.rng') : null
      const seed = core ? Math.floor(core.next() * 0x7fffffff) : 1
      return opening(createRng(seed))
    },

    getLegalMoves(slice) {
      return legalMoves(slice)
    },

    validateMove(move, slice) {
      if (move.action === 'resign') return true
      return legalMoves(slice).some(m => sameMove(m, move))
    },

    applyMove(move, slice) {
      const legal = legalMoves(slice).find(m => sameMove(m, move))
      if (!legal) return slice
      return { state: play(legal, slice) }
    },

    turnEffects(slice) {
      if (!slice || slice.winner !== null) return null
      return { next: slice.toMove }
    },

    checkWin(slice) {
      return slice && slice.winner !== null && slice.winner !== undefined ? slice.winner : null
    },

    policy,

    describeSeat(slice, seat) {
      if (!slice || !slice.board) return null
      if (slice.phase === 'deploy') return slice.ready[seat] ? 'deployed' : 'deploying'
      const left = Object.values(slice.board).filter(p => p.owner === seat).length
      const text = `${left} pieces · ${slice.captured[1 - seat].length} taken`
      return flags && slice.flags ? `${text} · ${flagState(slice, seat)}` : text
    },

    // Everything said here is public: a fight shows both pieces to both sides,
    // and a swap in deployment says nothing of what was swapped.
    describeMove(move, prev, next) {
      if (!next || !prev) return null
      if (move.action === 'ready') return 'ready'
      if (move.action === 'no attack') return 'no attack'
      if (move.swap) return 'rearranges'
      let text = move.transfer ? `${cellName(move.from)}-${cellName(move.to)}: Flag handed on` : `${cellName(move.from)}-${cellName(move.to)}`
      const fight = next.lastCombat
      if (move.attack && fight) text = `${cellName(move.from)}x${cellName(move.to)}: ${outcomeText(fight)}`
      else if (fight?.blown) text += `: ${pieceName(fight.attacker)} brought down by ${pieceName(fight.defender)}`
      for (const e of next.events || []) {
        if (e.kind === 'repelled') text += `; ${pieceName(e.type)} driven back to ${cellName(e.to)}`
        if (e.kind === 'forfeit') text += `; ${pieceName(e.type)} on ${cellName(e.at)} forfeit`
        if (e.kind === 'aground') text += `; ${pieceName(e.type)} runs aground`
        if (e.kind === 'dead') text += '; neither side can get its own Flag back'
      }
      if (next.winner === 'draw') return `${text} - drawn`
      return next.winner !== null && next.winner !== undefined ? `${text} - ${seatName(next.winner)} wins` : text
    },
  }
}

createCombatPlugin.interaction = 'move'
createCombatPlugin.configKeys = CONFIG_KEYS
