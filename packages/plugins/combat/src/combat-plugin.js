import { warnUnknownConfigKeys, createRng } from '../../../core/index.js'

export const CONFIG_KEYS = new Set([
  'army', 'ranks', 'movement', 'directions', 'combat', 'equal', 'rangedAttack',
  'goal', 'impassable', 'deploy', 'vocabulary', 'covered', 'values', 'setup',
])

// Hidden-rank combat on a shared board (engine#222): L'Attaque and the games
// that grew from it. Each side's pieces are known to their owner and covered
// to the other; when two meet, the ranks decide which is taken, and both are
// shown. A game is the keys below in its frontmatter; nothing here knows a
// piece by name.
//
//   army          the pieces each side has: { type: count }
//   ranks         each type's rank, higher beating lower: { type: number }
//   movement      how a type moves, where it is not one step: none (it never
//                 moves) or ride (any distance along a clear line)
//   directions    the board's name for the lines pieces move along
//                 (orthogonal by default)
//   combat        the exceptions to rank, first match wins. Each names an
//                 `attacker` and/or a `defender` type and the `result`:
//                   attacker   the defender is taken
//                   defender   the attacker is taken
//                   both       both are taken
//                   neither    nothing is taken; both are shown
//   equal         what equal ranks do (both, by default)
//   rangedAttack  types that may attack the first piece along a clear line,
//                 not only a piece beside them; they stay where they stood
//   goal          { capture: [types] } - taking one wins the game
//   impassable    cells no piece enters or passes, as [row, col]
//   deploy        { rows: [[...], [...]] } - the rows each seat arranges its
//                 army in before play, unseen by the other. The army is dealt
//                 into them at random from the game's seed, and each seat
//                 swaps pieces until it declares itself ready
//   vocabulary    the symbol each type is written with, per seat
//   covered       the type a covered piece shows as (hidden by default)
//   values        what the AI thinks a type is worth, where rank is not it
//
// An attack is a turn of its own. A piece facing an enemy - beside it, or
// down a clear line for a ranged type - attacks it; neither moves. The loser
// is taken, and the survivor stays where it stood, now shown to both sides.
//
// A move is `{ from, to }`, an attack the same with `attack: true`, a swap in
// deployment `{ from, to, swap: true }`, and `{ action: 'ready' }` ends a
// seat's deployment.
export function createCombatPlugin(variantConfig = {}, context = {}) {
  const config = {
    army: {}, ranks: {}, movement: {}, directions: 'orthogonal', combat: [], equal: 'both',
    rangedAttack: [], goal: { capture: [] }, impassable: [], deploy: null, covered: 'hidden',
    values: {}, ...variantConfig,
  }
  warnUnknownConfigKeys('combat', variantConfig, CONFIG_KEYS)

  const names = context.definition?.players?.names || context.definition?.players || ['blue', 'red']
  const seats = 2
  const HIDDEN = config.covered
  const vocabulary = config.vocabulary || {}
  const ranged = new Set(config.rangedAttack || [])
  const goalTypes = new Set(config.goal?.capture || [])

  let topology = null
  let openingSeat = 0
  let blocked = new Set()

  const cellOf = (ref) => (Array.isArray(ref) ? topology.toIndex(ref[0], ref[1]) : ref)
  const moverType = (type) => config.movement[type] || 'step'
  const rankOf = (type) => Number(config.ranks[type] ?? 0)

  // Every cell a seat deploys into, in board order.
  function deployCells(seat) {
    const rows = config.deploy?.rows?.[seat] || []
    const cells = []
    for (const r of rows) for (let c = 0; c < topology.cols; c++) {
      const cell = topology.toIndex(r, c)
      if (!blocked.has(cell)) cells.push(cell)
    }
    return cells
  }

  // The army, one entry per piece, in the order `army` lists it.
  function armyList() {
    const out = []
    for (const [type, count] of Object.entries(config.army)) for (let i = 0; i < Number(count); i++) out.push(type)
    return out
  }

  // The opening: each seat's army dealt at random into its deployment rows.
  // A written position (`setup`) is played as written instead, already
  // deployed (engine#202).
  function opening(rng) {
    const board = {}
    const written = typeof config.setup === 'string' && config.setup.trim() && topology.parsePosition
      ? topology.parsePosition(config.setup, vocabulary) : null
    if (written) {
      const entries = Array.isArray(written) ? written.map((p, i) => [i, p]) : Object.entries(written)
      for (const [cell, piece] of entries) if (piece) board[Number(cell)] = { type: piece.type, owner: piece.owner }
      return { board, phase: 'play', ready: [true, true], toMove: openingSeat, winner: null, captured: [[], []], lastCombat: null }
    }
    for (let seat = 0; seat < seats; seat++) {
      const cells = deployCells(seat)
      const pieces = armyList()
      if (pieces.length > cells.length) {
        throw new Error(`combat: the army has ${pieces.length} pieces and seat ${seat} deploys into ${cells.length} cells`)
      }
      const dealt = rng.shuffle(pieces)
      dealt.forEach((type, i) => { board[cells[i]] = { type, owner: seat } })
    }
    const deploying = config.deploy ? openingSeat : null
    return {
      board,
      phase: config.deploy ? 'deploy' : 'play',
      ready: [!config.deploy, !config.deploy],
      toMove: deploying ?? openingSeat,
      winner: null,
      captured: [[], []],
      lastCombat: null,
    }
  }

  // --- combat -------------------------------------------------------------------

  // What happens when `attacker` attacks `defender`: the first exception that
  // names them, else rank.
  function resolve(attacker, defender) {
    for (const rule of config.combat) {
      if (rule.attacker !== undefined && rule.attacker !== attacker) continue
      if (rule.defender !== undefined && rule.defender !== defender) continue
      return rule.result
    }
    const a = rankOf(attacker), d = rankOf(defender)
    if (a > d) return 'attacker'
    if (a < d) return 'defender'
    return config.equal
  }

  // --- moves --------------------------------------------------------------------

  const lines = (cell) => topology.rays(cell, config.directions)

  function playMoves(slice, seat) {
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
            if (there.owner !== seat && (i === 0 || ranged.has(piece.type))) moves.push({ from, to, attack: true })
            break
          }
          moves.push({ from, to })
          if (how !== 'ride') break
        }
      }
    }
    return moves
  }

  function deployMoves(slice, seat) {
    const own = Object.keys(slice.board).map(Number).filter(cell => slice.board[cell]?.owner === seat)
    const moves = [{ action: 'ready' }]
    for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) {
      if (slice.board[own[i]].type !== slice.board[own[j]].type) moves.push({ from: own[i], to: own[j], swap: true })
    }
    return moves
  }

  function legalMoves(slice) {
    if (!slice || slice.winner !== null) return []
    if (slice.phase === 'deploy') return deployMoves(slice, slice.toMove)
    return playMoves(slice, slice.toMove)
  }

  const sameMove = (a, b) => (a.action || null) === (b.action || null) && a.from === b.from && a.to === b.to

  function play(move, slice) {
    const seat = slice.toMove
    const board = { ...slice.board }

    if (slice.phase === 'deploy') {
      if (move.action === 'ready') {
        const ready = slice.ready.map((r, s) => r || s === seat)
        const waiting = ready.findIndex(r => !r)
        if (waiting >= 0) return { ...slice, ready, toMove: waiting }
        return { ...slice, ready, phase: 'play', toMove: openingSeat }
      }
      ;[board[move.from], board[move.to]] = [board[move.to], board[move.from]]
      return { ...slice, board }
    }

    const captured = slice.captured.map(list => list.slice())
    let lastCombat = null
    let winner = null
    if (move.attack) {
      const attacker = board[move.from], defender = board[move.to]
      const result = resolve(attacker.type, defender.type)
      lastCombat = { from: move.from, to: move.to, attacker: attacker.type, defender: defender.type, result, seat }
      if (result === 'attacker' || result === 'both') { delete board[move.to]; captured[defender.owner].push(defender.type) }
      if (result === 'defender' || result === 'both') { delete board[move.from]; captured[attacker.owner].push(attacker.type) }
      if (board[move.from]) board[move.from] = { ...board[move.from], revealed: true }
      if (board[move.to]) board[move.to] = { ...board[move.to], revealed: true }
      if ((result === 'attacker' || result === 'both') && goalTypes.has(defender.type)) winner = seat
    } else {
      board[move.to] = { ...board[move.from], moved: true }
      delete board[move.from]
    }
    const lastBySeat = { ...(slice.lastBySeat || {}), [seat]: { from: move.from, to: move.to } }
    // Plies since the last fight, for the AI: a side that will not risk an
    // attack has to, sooner or later, or the game never ends.
    const quiet = move.attack ? 0 : (slice.quiet || 0) + 1
    const next = { ...slice, board, captured, lastCombat, lastBySeat, quiet, toMove: 1 - seat, winner }
    // A side with nothing it can move or attack with has lost.
    if (winner === null && !playMoves(next, next.toMove).length) next.winner = seat
    return next
  }

  // What a seat may know: its own pieces, and of the other side's only those
  // shown in combat. A covered piece keeps its owner and whether it has moved,
  // which the other side watched happen.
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
  // would: a covered piece is weighed by what it could still be.

  const WIN = 1e6
  const valueOf = (type) => Number(config.values[type] ?? rankOf(type) + 1)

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

  function gain(attacker, defender) {
    const result = resolve(attacker, defender)
    const takes = result === 'attacker' || result === 'both'
    if (takes && goalTypes.has(defender)) return WIN
    let g = 0
    if (takes) g += valueOf(defender)
    if (result === 'defender' || result === 'both') g -= valueOf(attacker)
    return g
  }

  // What an attack is worth on average, over what the defender could be. A
  // piece that has moved is not one that never moves.
  function expectedGain(view, attacker, defenderPiece, pool) {
    if (defenderPiece.type !== HIDDEN) return gain(attacker, defenderPiece.type)
    let total = 0, weight = 0
    for (const [type, count] of Object.entries(pool)) {
      if (count <= 0) continue
      if (defenderPiece.moved && moverType(type) === 'none') continue
      total += count * gain(attacker, type)
      weight += count
    }
    return weight ? total / weight : 0
  }

  // Steps from every cell to the nearest of `targets`, around the
  // impassable cells and the pieces in the way (a target is reached by
  // standing next to it).
  function stepsTo(view, targets) {
    const dist = new Map()
    const queue = []
    for (const t of targets) for (const ray of lines(t)) {
      const n = ray[0]
      if (n === undefined || blocked.has(n) || dist.has(n)) continue
      dist.set(n, 1)
      queue.push(n)
    }
    while (queue.length) {
      const cell = queue.shift()
      for (const ray of lines(cell)) {
        const n = ray[0]
        if (n === undefined || blocked.has(n) || dist.has(n) || view.board[n]) continue
        dist.set(n, dist.get(cell) + 1)
        queue.push(n)
      }
    }
    return dist
  }

  // The enemy pieces worth closing on for a piece of this type: covered ones,
  // and shown ones it would beat.
  function prey(view, type, enemy) {
    const out = []
    for (const [key, piece] of Object.entries(view.board)) {
      if (piece.owner !== enemy) continue
      if (piece.type === HIDDEN || gain(type, piece.type) > 0) out.push(Number(key))
    }
    return out
  }

  // The rows furthest from the enemy, for the pieces that win the game if
  // taken.
  function backRow(seat) {
    const rows = config.deploy?.rows?.[seat] || []
    let best = rows[0], far = -1
    for (const r of rows) {
      const d = Math.min(...(config.deploy.rows[1 - seat] || [r]).map(e => Math.abs(e - r)))
      if (d > far) { far = d; best = r }
    }
    return best
  }

  function deployPolicy(view, seat, moves) {
    // A piece whose loss loses the game goes on the back row; then ready.
    for (const [key, piece] of Object.entries(view.board)) {
      if (piece.owner !== seat || !goalTypes.has(piece.type)) continue
      const cell = Number(key)
      if (topology.toRC(cell)[0] === backRow(seat)) continue
      const swap = moves.find(m => m.swap && ((m.from === cell && topology.toRC(m.to)[0] === backRow(seat)) || (m.to === cell && topology.toRC(m.from)[0] === backRow(seat))))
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
    // How far each of this side's types is from something worth fighting,
    // worked out once per type.
    const reach = new Map()
    const distanceFor = (type, cell) => {
      if (!reach.has(type)) reach.set(type, stepsTo(view, prey(view, type, enemy)))
      return reach.get(type).get(cell) ?? 30
    }
    let best = moves[0], bestValue = -Infinity
    for (const move of moves) {
      const piece = view.board[move.from]
      let value
      if (move.attack) {
        // A fight also shows what the defender is; the longer nobody has
        // fought, the more that is worth.
        const covered = view.board[move.to].type === HIDDEN
        value = expectedGain(view, piece.type, view.board[move.to], pool) * 10
          + (covered ? 2 + Math.min(slice.quiet || 0, 80) * 0.6 : 0)
      } else {
        // The board is read with the moving piece lifted, so its own square
        // does not block the way it is leaving by.
        value = distanceFor(piece.type, move.from) - distanceFor(piece.type, move.to)
        // Undoing its own last move gains nothing, and two sides doing it
        // forever is a game that never ends.
        const last = slice.lastBySeat?.[seat]
        if (last && last.from === move.to && last.to === move.from) value -= 3
        // Stepping beside a shown enemy that would win the fight is a loss in
        // waiting.
        for (const ray of lines(move.to)) {
          const near = view.board[ray[0]]
          if (near && near.owner === enemy && near.type !== HIDDEN && ray[0] !== move.from) {
            const theirs = gain(near.type, piece.type)
            if (theirs > 0) value -= theirs * 10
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
      return `${left} pieces · ${slice.captured[1 - seat].length} taken`
    },

    // Everything said here is public: a fight shows both pieces to both sides,
    // and a swap in deployment says nothing of what was swapped.
    describeMove(move, prev, next) {
      if (!next || !prev) return null
      if (move.action === 'ready') return 'ready'
      if (move.swap) return 'rearranges'
      const route = `${cellName(move.from)}-${cellName(move.to)}`
      let text = route
      const fight = next.lastCombat
      if (move.attack && fight) {
        const outcome = {
          attacker: `${pieceName(fight.attacker)} takes ${pieceName(fight.defender)}`,
          defender: `${pieceName(fight.defender)} takes ${pieceName(fight.attacker)}`,
          both: `${pieceName(fight.attacker)} and ${pieceName(fight.defender)} both fall`,
          neither: `${pieceName(fight.attacker)} and ${pieceName(fight.defender)}: neither is taken`,
        }[fight.result]
        text = `${cellName(move.from)}x${cellName(move.to)}: ${outcome}`
      }
      return next.winner !== null && next.winner !== undefined ? `${text} - ${seatName(next.winner)} wins` : text
    },
  }
}

createCombatPlugin.interaction = 'move'
createCombatPlugin.configKeys = CONFIG_KEYS
