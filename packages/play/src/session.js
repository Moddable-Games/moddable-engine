// A game played across a network boundary, with a server holding authority
// (engine#177; the server half is moddable-tools#37).
//
// Everything here is stateless in the same way `getLegalMoves` is: the server
// keeps a snapshot, hands it in with a seat's move, and stores what comes back.
// Two shapes leave this module and they cannot be confused:
//
//   snapshot   `scope: 'full'`. The truth: every slice, the seed and the
//              generator's position. For storage on the server only. A
//              client holding it can read every hand and compute every
//              shuffle still to come.
//   seat view  `scope: 'seat'`. What one seat may see, from the plugin's own
//              projection. The only shape meant to be sent to a client.
//
// A seat view handed back as if it were a snapshot is refused, so a client
// cannot pass off the state it was shown as the state of the game.
import { createGameForFamily } from './play.js'
import { findFamilyPlugin } from './find-plugin.js'

// Bumped whenever a snapshot written by one engine would be read differently
// by another. A session outlives a deploy, so the next move after one may meet
// a snapshot from the previous engine. It is refused rather than reinterpreted
// (engine#177 item 4): refusing is the decision, and it is a loud one.
export const SNAPSHOT_SCHEMA = 1

export class SessionError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'SessionError'
    this.code = code
  }
}

function freshSeed() {
  const crypto = globalThis.crypto
  if (crypto && typeof crypto.getRandomValues === 'function') {
    return crypto.getRandomValues(new Uint32Array(1))[0]
  }
  return (Math.random() * 4294967296) >>> 0
}

const clone = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))

// Keys sorted, so two moves that say the same thing compare equal however the
// client happened to order its fields.
function canonical(value) {
  // A function is written as its source: a variant's hooks are part of its
  // rules, and a deploy that changes one has changed the game.
  if (typeof value === 'function') return JSON.stringify(String(value))
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter(k => value[k] !== undefined)
      .map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

// FNV-1a over the canonical form: small, dependency free, the same in a
// browser, in Node and in a Worker.
function fnv1a(text) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

// The definition is the caller's to give on every call rather than stored:
// 56 variants' definitions carry hook functions, which no snapshot can hold. A
// server passes the one from its own bundle; without one, the engine resolves
// the variant itself.
function build(family, variant, { settings, seed }, definition) {
  const game = createGameForFamily(family, { variant, settings, definition: definition || undefined, rngSeed: seed })
  const plugin = findFamilyPlugin(game.raw.registry.getPlugins(), family)
  const rng = game.raw.registry.request('core.rng')
  return { game, plugin, rng }
}

// What the game's rules were when it started, so a deploy that changes them
// is noticed: a stored game played on under different rules is no longer the
// game the players began.
const rulesOf = game => fnv1a(canonical(game.raw.definition))

function capture(base, { game, rng }) {
  return {
    ...base,
    scope: 'full',
    store: clone(game.raw.store.getAll()),
    rng: rng ? rng.getState() : null,
  }
}

// The game a snapshot describes, live again: built from the same seed and
// settings, then put back where the snapshot says it had got to.
function restore(snapshot, definition) {
  if (!snapshot || typeof snapshot !== 'object') {
    throw new SessionError('SNAPSHOT_MISSING', 'No snapshot was given')
  }
  if (snapshot.scope === 'seat') {
    throw new SessionError('SNAPSHOT_IS_A_VIEW', 'A seat view is what one player was shown, not the state of the game, and cannot be played from')
  }
  if (snapshot.scope !== 'full') {
    throw new SessionError('SNAPSHOT_SHAPE', 'Not a session snapshot')
  }
  if (snapshot.schema !== SNAPSHOT_SCHEMA) {
    throw new SessionError('SNAPSHOT_SCHEMA',
      `This snapshot was written as schema ${snapshot.schema} by engine ${snapshot.engine || 'unknown'}; this engine reads schema ${SNAPSHOT_SCHEMA}. The session cannot continue on it.`)
  }
  const built = build(snapshot.family, snapshot.variant, snapshot, definition)
  if (rulesOf(built.game) !== snapshot.rules) {
    throw new SessionError('RULES_CHANGED',
      `The rules of ${snapshot.family}/${snapshot.variant} have changed since this game started (engine ${snapshot.engine || 'unknown'}). The session cannot continue on them.`)
  }
  built.game.raw.store.fromSnapshot(clone(snapshot.store))
  if (built.rng && snapshot.rng) built.rng.setState(snapshot.rng)
  return built
}

const seatToMove = game => game.getState().players?.currentIndex ?? 0

// Whether `seat` may move now: it is the seat to move, or it commands the seat
// to move (a Djambi army that has been killed fights on for its killer).
function moves(game, seat) {
  const players = game.getState().players || {}
  const current = players.currentIndex ?? 0
  const holder = players.controlledBy?.[current]
  if (holder !== undefined && holder !== null) return Number(holder) === seat
  return seat === current
}

// Whether this game offers tries a referee may turn down: it says what a seat
// may try in place of its legal moves (Phantom Go, Kriegspiel, Dark Chess).
const tries = ({ plugin }) => !!(plugin && typeof plugin.legalMovesForSeat === 'function')

// What `seat` is offered to play. A plugin whose legal moves would give away
// what the seat cannot see (Phantom Go: the points an opponent's hidden stone
// fills) says what the seat may try instead, and the referee answers each try.
function offered(built, seat) {
  const { game, plugin } = built
  if (!moves(game, seat)) return []
  if (plugin && typeof plugin.legalMovesForSeat === 'function') {
    const slice = game.getState().slice
    return plugin.legalMovesForSeat(slice, seat, game.raw.store.getAll()) || []
  }
  return game.getLegalMoves()
}

// `turn` is the seat whose move the position follows (`snapshot.turn`): the
// side `checkWin` is asked from, as the move pipeline asked it. A game rebuilt
// from a snapshot has no history to say.
function statusOf(game, winner = null, turn = undefined) {
  const outcome = game.checkWin(turn)
  if (winner !== null && winner !== undefined) return { over: true, result: winner }
  if (outcome !== null && outcome !== undefined && outcome !== 'active') {
    return { over: outcome !== 'scoring', result: outcome }
  }
  return { over: false, result: null }
}

// What each seat is told of a move. A game with nothing hidden tells everyone
// everything. A game that hides something tells the mover what it did, and the
// others only what the plugin's `describeMoveForSeat` says they hear; a plugin
// that hides state and does not say is assumed to hide the move too, because
// the default has to be the one that cannot leak (engine#177 item 6).
function toldOf(built, move, seat, prev, next) {
  const { game, plugin } = built
  if (!game.hasHiddenState()) return null
  const told = {}
  const seats = game.raw.definition.players.names.length
  for (let viewer = 0; viewer < seats; viewer++) {
    if (viewer === seat) continue
    if (plugin && typeof plugin.describeMoveForSeat === 'function') {
      const heard = plugin.describeMoveForSeat(move, prev, next, viewer)
      if (heard) told[viewer] = heard
    } else {
      told[viewer] = { seen: false }
    }
  }
  return told
}

// A move a seat was not shown can be shown to it later, when what it hid
// reaches that seat: cards passed face down arrive in the hand of the seat
// they were passed to once every seat has passed (engine#227). The plugin
// says which; the entry then tells that seat the move in full.
function shownSince(built, log, prev, next) {
  const { game, plugin } = built
  if (!plugin || typeof plugin.revealedLater !== 'function') return log
  const seats = game.raw.definition.players.names.length
  let changed = null
  for (let viewer = 0; viewer < seats; viewer++) {
    const unseen = []
    log.forEach((entry, i) => { if (entry.told?.[viewer]?.seen === false) unseen.push(i) })
    if (!unseen.length) continue
    for (const k of plugin.revealedLater(unseen.map(i => log[i].move), prev, next, viewer)) {
      const i = unseen[k]
      changed = changed || log.slice()
      const { [viewer]: _shown, ...rest } = changed[i].told
      changed[i] = { ...changed[i], told: rest }
    }
  }
  return changed || log
}

/**
 * Start a game. Returns the full snapshot, for the server to store.
 *
 * The seed is drawn here unless the caller gives one, so a deal is made on the
 * server and never by a client (engine#177 item 3).
 */
export function startGame(family, variant, opts = {}) {
  const seed = opts.rngSeed !== undefined ? opts.rngSeed >>> 0 : freshSeed()
  const base = {
    schema: SNAPSHOT_SCHEMA,
    engine: opts.engineVersion || null,
    family,
    variant: variant || null,
    settings: clone(opts.settings) || null,
    seed,
    log: [],
  }
  const built = build(family, variant, base, opts.definition)
  return capture({ ...base, rules: rulesOf(built.game) }, built)
}

/**
 * Play `move` for `seat`. Returns `{ ok: true, snapshot, status }`, or
 * `{ ok: false, code, reason }` with the snapshot untouched.
 *
 * The move is checked against the seat, not only the position: a legal move
 * sent by the seat that is not to move is the ordinary attack on a session and
 * is refused here (engine#177 item 1). The move played is the engine's own
 * copy of the legal move, never the object the client sent, so a client
 * cannot ride extra fields into a plugin.
 */
export function applyMove(family, variant, snapshot, move, { seat, definition } = {}) {
  if (!Number.isInteger(seat)) throw new SessionError('SEAT_REQUIRED', 'applyMove needs the seat that is moving')
  if (snapshot?.family !== family || (snapshot?.variant || null) !== (variant || null)) {
    throw new SessionError('SNAPSHOT_GAME', `This snapshot is a game of ${snapshot?.family}/${snapshot?.variant}, not ${family}/${variant}`)
  }
  const built = restore(snapshot, definition)
  const { game, plugin } = built
  if (statusOf(game, null, snapshot.turn).over) return { ok: false, code: 'GAME_OVER', reason: 'The game is over' }
  if (!moves(game, seat)) return { ok: false, code: 'NOT_YOUR_TURN', reason: `Seat ${seat} is not to move` }

  const key = canonical(move)
  const tried = offered(built, seat).find(m => canonical(m) === key)
  if (!tried) return { ok: false, code: 'NOT_OFFERED', reason: 'That move is not one this seat can make' }
  // Offered but not legal: a try that the referee turns down, as in Phantom
  // Go, where a player learns a point is taken by trying to play on it. The
  // game does not change, and the same seat tries again.
  //
  // `REFUSED` rather than `ILLEGAL`: in these games a refused try is play, not
  // a fault, and a room says "the referee says no: try another move". Only
  // the seat that tried is told (`announced: false`); no game here yet has
  // its referee announce a refusal to the table.
  const legalMoves = game.getLegalMoves()
  const legal = plugin && typeof plugin.matchMove === 'function'
    ? plugin.matchMove(tried, legalMoves)
    : legalMoves.find(m => canonical(m) === key)
  if (!legal) {
    return tries(built)
      ? { ok: false, code: 'REFUSED', reason: 'The referee says no: try another move', announced: false }
      : { ok: false, code: 'ILLEGAL', reason: 'Illegal move' }
  }

  const turn = seatToMove(game)
  const prev = game.getState().slice
  const result = game.applyMove(legal)
  if (result && result.ok === false) return { ok: false, code: 'ILLEGAL', reason: 'Illegal move' }
  const next = game.getState().slice
  const entry = { ply: snapshot.log.length + 1, seat, move: clone(legal) }
  const told = toldOf(built, legal, seat, prev, next)
  if (told) entry.told = told
  const log = shownSince(built, snapshot.log, prev, next)
  const after = capture({ ...snapshot, log: [...log, entry], turn }, built)
  return { ok: true, snapshot: after, status: { ...statusOf(game, result?.winner ?? null, turn), toMove: seatToMove(game) } }
}

// The moves a seat may know about, in order. Its own in full; another seat's as
// the referee told it, or nothing but that a move was made.
function logFor(snapshot, seat) {
  return snapshot.log.map(entry => {
    if (entry.seat === seat || !entry.told) return { ply: entry.ply, seat: entry.seat, move: entry.move }
    const heard = entry.told[seat]
    if (!heard) return { ply: entry.ply, seat: entry.seat, move: entry.move }
    const { seen, ...said } = heard
    return { ply: entry.ply, seat: entry.seat, seen: false, ...said }
  })
}

/**
 * What one seat may see. The only shape to send to a client: the plugin's own
 * projection of every slice, the moves the seat may know about, and, when it
 * is to move, what it is offered. No seed and no generator state.
 */
export function seatView(snapshot, seat, { definition } = {}) {
  if (!Number.isInteger(seat)) throw new SessionError('SEAT_REQUIRED', 'A view with no viewer is the full state, which is the leak')
  const built = restore(snapshot, definition)
  const { game } = built
  const seats = game.raw.definition.players.names.length
  if (seat < 0 || seat >= seats) throw new SessionError('NO_SUCH_SEAT', `This game has ${seats} seats`)
  const status = statusOf(game, null, snapshot.turn)
  return {
    schema: SNAPSHOT_SCHEMA,
    scope: 'seat',
    family: snapshot.family,
    variant: snapshot.variant,
    seat,
    seats: game.raw.definition.players.names.slice(),
    toMove: seatToMove(game),
    status,
    state: game.viewForSeat(seat),
    log: logFor(snapshot, seat),
    legalMoves: status.over ? [] : clone(offered(built, seat)),
  }
}

/**
 * A short hash of what `seat` can see, for a client to check it is in step
 * with the server. Hashing the seat's view rather than the truth means two
 * positions the seat cannot tell apart hash the same (engine#177 item 5).
 */
export function hashView(view) {
  if (!view || view.scope !== 'seat') throw new SessionError('NOT_A_VIEW', 'hashView hashes a seat view')
  return fnv1a(canonical({ state: view.state, toMove: view.toMove, plies: view.log.length }))
}
