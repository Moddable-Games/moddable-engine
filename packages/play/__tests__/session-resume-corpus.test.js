// A session stores its game between moves and builds it again for the next
// one, so every playable variant has to survive that: played a move at a time
// through a JSON snapshot, it must end exactly where the same game played in
// one process ends (engine#177).
//
// What this catches is a plugin that keeps something outside the store (a
// cache, a counter in a closure), or dice and shuffles that do not resume from
// where the generator had got to. Either one makes a stored game drift from the
// game that was played, silently, a move after a deploy or a reconnect.
import '../src/bootstrap-plugins.js'
import '../test-helpers/setup-rules-reader.js'
import { readFileSync } from 'fs'
import { join } from 'path'
import { createGameForFamily } from '../src/play.js'
import { startGame, applyMove, seatView } from '../src/session.js'

const MANIFEST = JSON.parse(readFileSync(join(process.cwd(), 'play', 'playability-manifest.json'), 'utf8'))
const PLAYABLE = MANIFEST.filter(e => e.playable).map(e => [e.family, e.variant])

// Floors. A sweep that finds nothing passes, and would be read as proof.
const VARIANT_FLOOR = 300
const PLIES = 8
const SEED = 1234

// A key no seat view may hold at any depth. The deal and every roll to come
// are made from the seed, so a seat that holds it holds every hand (engine#226).
const NEVER_SENT = new Set(['seed', 'rng', 'rngState'])

function secretsIn(value, path = '', found = []) {
  if (value && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) {
      if (NEVER_SENT.has(key)) found.push(path + '.' + key)
      secretsIn(inner, path + '.' + key, found)
    }
  }
  return found
}

function playBoth(family, variant, leaks) {
  const reference = createGameForFamily(family, { variant, rngSeed: SEED })
  let snapshot = startGame(family, variant, { rngSeed: SEED })
  let played = 0
  for (let ply = 0; ply < PLIES; ply++) {
    if (!reference.getLegalMoves().length) break
    const seat = reference.getState().players.currentIndex
    const view = seatView(snapshot, seat)
    for (let viewer = 0; viewer < view.seats.length; viewer++) {
      for (const at of secretsIn(seatView(snapshot, viewer))) leaks.add(`${family}/${variant} seat ${viewer}: ${at}`)
    }
    if (view.status.over) break
    // The seat plays from what it is offered, as a client would. A game that
    // offers tries (Phantom Go) offers some the referee turns down (REFUSED),
    // so the seat tries again; the reference then plays the move the session
    // logged. Any other refusal of an offered move is a fault, and reported.
    const offered = view.legalMoves
    if (!offered.length) return `${family}/${variant} ply ${ply}: seat ${seat} is to move and offered nothing`
    let result = null
    for (let k = 0; k < offered.length; k++) {
      const move = offered[(ply * 7 + 3 + k) % offered.length]
      result = applyMove(family, variant, JSON.parse(JSON.stringify(snapshot)), move, { seat })
      if (result.ok || result.code !== 'REFUSED') break
    }
    if (!result.ok) return `${family}/${variant} ply ${ply}: ${result.code} ${result.reason}`
    reference.applyMove(result.snapshot.log[result.snapshot.log.length - 1].move)
    snapshot = result.snapshot
    played++
  }
  const stored = JSON.stringify(snapshot.store)
  const truth = JSON.stringify(reference.raw.store.getAll())
  if (stored !== truth) return `${family}/${variant} drifted after ${played} plies`
  return null
}

describe('a session can be stored and resumed between every move', () => {
  it('sweeps enough variants to mean something', () => {
    expect(PLAYABLE.length).toBeGreaterThanOrEqual(VARIANT_FLOOR)
  })

  const leaks = new Set()

  it('every playable variant ends where the unbroken game ends', () => {
    const failures = []
    for (const [family, variant] of PLAYABLE) {
      try {
        const failure = playBoth(family, variant, leaks)
        if (failure) failures.push(failure)
      } catch (err) {
        failures.push(`${family}/${variant} threw: ${err.message}`)
      }
    }
    expect(failures).toEqual([])
  }, 600000)

  it('no seat is ever sent the seed or the generator, at any ply of any variant', () => {
    expect([...leaks]).toEqual([])
  })
})
