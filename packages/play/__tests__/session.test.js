// The session API: a server holds the snapshot, a seat sends a move, the
// engine says yes or no. engine#177; the server half is moddable-tools#37.
import '../src/bootstrap-plugins.js'
import '../test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../src/play.js'
import { startGame, applyMove, seatView, hashView, SNAPSHOT_SCHEMA, SessionError } from '../src/session.js'

const stored = snapshot => JSON.parse(JSON.stringify(snapshot))

function chess() {
  return startGame('chess', 'standard', { rngSeed: 7 })
}

describe('a move is checked against the seat, not only the position', () => {
  it('a legal move sent by the seat that is not to move is refused', () => {
    const snapshot = chess()
    const move = seatView(snapshot, 0).legalMoves[0]
    const result = applyMove('chess', 'standard', snapshot, move, { seat: 1 })
    expect(result).toMatchObject({ ok: false, code: 'NOT_YOUR_TURN' })
    expect(result.snapshot).toBeUndefined()
  })

  it('the seat to move plays it, and the turn passes', () => {
    const snapshot = chess()
    const move = seatView(snapshot, 0).legalMoves[0]
    const result = applyMove('chess', 'standard', snapshot, move, { seat: 0 })
    expect(result.ok).toBe(true)
    expect(result.status.toMove).toBe(1)
    expect(result.snapshot.log).toEqual([{ ply: 1, seat: 0, move }])
    expect(snapshot.log).toEqual([])
  })

  it('a seat is offered nothing while another seat is to move', () => {
    expect(seatView(chess(), 1).legalMoves).toEqual([])
  })

  it('a move the seat was not offered is refused', () => {
    const result = applyMove('chess', 'standard', chess(), { from: 0, to: 63 }, { seat: 0 })
    expect(result).toMatchObject({ ok: false, code: 'NOT_OFFERED' })
  })

  it('a move with fields the engine did not offer is refused, so nothing rides into a plugin', () => {
    const move = seatView(chess(), 0).legalMoves[0]
    const result = applyMove('chess', 'standard', chess(), { ...move, promotion: 'queen' }, { seat: 0 })
    expect(result).toMatchObject({ ok: false, code: 'NOT_OFFERED' })
  })

  it('the order a client writes a move\'s fields in does not matter', () => {
    const move = seatView(chess(), 0).legalMoves[0]
    const reordered = Object.fromEntries(Object.entries(move).reverse())
    expect(applyMove('chess', 'standard', chess(), reordered, { seat: 0 }).ok).toBe(true)
  })

  it('a seat that commands another moves for it, and the commanded seat does not', () => {
    const snapshot = chess()
    snapshot.store.__players = { ...snapshot.store.__players, currentIndex: 1, controlledBy: { 1: 0 } }
    const view = seatView(snapshot, 0)
    expect(view.legalMoves.length).toBeGreaterThan(0)
    expect(applyMove('chess', 'standard', snapshot, view.legalMoves[0], { seat: 1 }).code).toBe('NOT_YOUR_TURN')
    expect(applyMove('chess', 'standard', snapshot, view.legalMoves[0], { seat: 0 }).ok).toBe(true)
  })

  it('a move needs a seat', () => {
    expect(() => applyMove('chess', 'standard', chess(), {}, {})).toThrow(SessionError)
  })
})

describe('what is stored and what is sent cannot be confused', () => {
  it('a seat view carries no seed, no generator state and no full store', () => {
    const view = seatView(startGame('backgammon', 'standard', { rngSeed: 99 }), 0)
    expect(view.scope).toBe('seat')
    for (const key of ['seed', 'rng', 'store']) expect(view).not.toHaveProperty(key)
  })

  it('a seat view handed back as the state of the game is refused', () => {
    const snapshot = chess()
    const view = seatView(snapshot, 0)
    let error = null
    try { applyMove('chess', 'standard', view, view.legalMoves[0], { seat: 0 }) } catch (e) { error = e }
    expect(error && error.code).toBe('SNAPSHOT_IS_A_VIEW')
  })

  it('a view needs a viewer', () => {
    expect(() => seatView(chess(), undefined)).toThrow(SessionError)
    expect(() => seatView(chess(), 2)).toThrow(SessionError)
  })

  it('a snapshot of another game is refused', () => {
    expect(() => applyMove('chess', 'chess960', chess(), {}, { seat: 0 })).toThrow(/not chess\/chess960/)
  })
})

describe('a snapshot says what wrote it, and another schema is refused', () => {
  it('carries the schema', () => {
    expect(chess().schema).toBe(SNAPSHOT_SCHEMA)
  })

  it('refuses a snapshot from another schema loudly rather than reading it', () => {
    const old = { ...chess(), schema: SNAPSHOT_SCHEMA - 1, engine: '1.0.0' }
    let error = null
    try { seatView(old, 0) } catch (e) { error = e }
    expect(error && error.code).toBe('SNAPSHOT_SCHEMA')
    expect(error.message).toMatch(/1\.0\.0/)
  })
})

describe('the deal is made on the server', () => {
  it('two games started without a seed are dealt differently', () => {
    expect(startGame('chess', 'standard').seed).not.toBe(startGame('chess', 'standard').seed)
  })

  it('a stored game rolls the same dice it would have rolled unbroken', () => {
    let snapshot = startGame('backgammon', 'standard', { rngSeed: 5 })
    const rolls = []
    for (let i = 0; i < 12; i++) {
      const view = seatView(snapshot, snapshot.store.__players.currentIndex)
      if (!view.legalMoves.length) break
      const result = applyMove('backgammon', 'standard', stored(snapshot), view.legalMoves[0], { seat: view.seat })
      snapshot = result.snapshot
      rolls.push(JSON.stringify(snapshot.store.backgammon.dice))
    }
    const unbroken = createGameForFamily('backgammon', { variant: 'standard', rngSeed: 5 })
    for (const entry of snapshot.log) unbroken.applyMove(entry.move)
    expect(snapshot.store).toEqual(stored(unbroken.raw.store.getAll()))
    expect(new Set(rolls).size).toBeGreaterThan(1)
  })
})

describe('a seat sees what it may see, of the state and of the moves', () => {
  const phantom = () => startGame('go', 'phantom-go', { rngSeed: 3 })
  const play = (snapshot, move, seat) => applyMove('go', 'phantom-go', snapshot, move, { seat })

  it('the opponent\'s stone is not in the view, and his move is told as "?"', () => {
    const black = play(phantom(), { coord: 40 }, 0).snapshot
    const view = seatView(black, 1)
    expect(view.state.go.board.filter(Boolean)).toEqual([])
    expect(view.log).toEqual([{ ply: 1, seat: 0, seen: false, text: '?' }])
    expect(seatView(black, 0).log).toEqual([{ ply: 1, seat: 0, move: { coord: 40 } }])
  })

  it('a seat is offered the point a hidden stone fills, and the referee turns the try down, told to that seat only', () => {
    const black = play(phantom(), { coord: 40 }, 0).snapshot
    expect(seatView(black, 1).legalMoves).toContainEqual({ coord: 40 })
    // A refused try is play, not an error (engine#244): its own code.
    expect(play(black, { coord: 40 }, 1)).toMatchObject({ ok: false, code: 'REFUSED', announced: false })
    expect(play(black, { coord: 41 }, 1).ok).toBe(true)
  })

  it('two positions a seat cannot tell apart hash the same for it, and differently for the seat that can', () => {
    const atA = play(phantom(), { coord: 40 }, 0).snapshot
    const atB = play(phantom(), { coord: 10 }, 0).snapshot
    expect(hashView(seatView(atA, 1))).toBe(hashView(seatView(atB, 1)))
    expect(hashView(seatView(atA, 0))).not.toBe(hashView(seatView(atB, 0)))
  })

  it('a game that hides state and does not say what a move tells is assumed to tell nothing', () => {
    let snapshot = startGame('chess', 'kriegspiel', { rngSeed: 2 })
    const view = seatView(snapshot, 0)
    snapshot = applyMove('chess', 'kriegspiel', snapshot, view.legalMoves.find(m => m.from === 52 && m.to === 36) || view.legalMoves[0], { seat: 0 }).snapshot
    expect(seatView(snapshot, 1).log).toEqual([{ ply: 1, seat: 0, seen: false }])
  })

  it('a game with nothing hidden tells every seat every move', () => {
    const snapshot = chess()
    const move = seatView(snapshot, 0).legalMoves[0]
    const after = applyMove('chess', 'standard', snapshot, move, { seat: 0 }).snapshot
    expect(seatView(after, 1).log).toEqual([{ ply: 1, seat: 0, move }])
  })
})

describe('a card game tells each seat what the move shows it (engine#227)', () => {
  // Hearts: each seat gives three cards to its left, held until all four have
  // given, then the hands are dealt round; then the tricks are played face up.
  function heartsTo(plies) {
    let snapshot = startGame('standard-52', 'hearts', { rngSeed: 7 })
    const moves = []
    for (let i = 0; i < plies; i++) {
      const seat = seatView(snapshot, 0).toMove
      const move = seatView(snapshot, seat).legalMoves[0]
      moves.push({ seat, move })
      snapshot = applyMove('standard-52', 'hearts', snapshot, move, { seat }).snapshot
    }
    return { snapshot, moves }
  }
  const heard = (snapshot, viewer) => seatView(snapshot, viewer).log
    .filter(e => e.seat !== viewer).map(e => [e.seat, e.seen === false ? 'unseen' : 'told'])

  it('no seat sees a pass while the cards are held', () => {
    const { snapshot, moves } = heartsTo(3)
    expect(moves.every(m => m.move.action === 'give')).toBe(true)
    for (let viewer = 0; viewer < 4; viewer++) expect(heard(snapshot, viewer).every(([, h]) => h === 'unseen')).toBe(true)
  })

  it('once the cards are dealt round, each seat is told the pass that reached it, and only that one', () => {
    const { snapshot } = heartsTo(4)
    // Passing left: seat s receives from seat s - 1.
    for (let viewer = 0; viewer < 4; viewer++) {
      const from = (viewer + 3) % 4
      expect(heard(snapshot, viewer)).toEqual([0, 1, 2, 3].filter(s => s !== viewer).map(s => [s, s === from ? 'told' : 'unseen']))
    }
    const given = seatView(snapshot, 1).log.find(e => e.seat === 0)
    expect(given.move.cards).toHaveLength(3)
  })

  it('a card played to a trick is told to every seat, with the card', () => {
    const { snapshot, moves } = heartsTo(8)
    for (const { seat, move } of moves.slice(4)) {
      expect(move.action).toBe('play')
      for (let viewer = 0; viewer < 4; viewer++) {
        if (viewer === seat) continue
        const entry = seatView(snapshot, viewer).log.find(e => e.seat === seat && e.move?.action === 'play')
        expect(entry).toBeDefined()
      }
    }
    const last = moves[7]
    const told = seatView(snapshot, (last.seat + 1) % 4).log.at(-1)
    expect(told).toEqual({ ply: 8, seat: last.seat, move: last.move })
  })

  it('a draw from the stock names no card and is told; a discard is face up and told', () => {
    let snapshot = startGame('standard-52', 'rummy', { rngSeed: 7 })
    for (let i = 0; i < 2; i++) {
      const seat = seatView(snapshot, 0).toMove
      const offered = seatView(snapshot, seat).legalMoves
      const move = offered.find(m => m.action === 'take' && !m.cards) || offered.find(m => m.action === 'discard') || offered[0]
      snapshot = applyMove('standard-52', 'rummy', snapshot, move, { seat }).snapshot
    }
    const log = seatView(snapshot, 1).log
    expect(log.map(e => e.seen === false ? 'unseen' : e.move.action)).toEqual(['take', 'discard'])
  })
})

describe('a game is not played on under rules that changed after it started', () => {
  it('a snapshot records the rules it started with', () => {
    expect(chess().rules).toMatch(/^[0-9a-f]{8}$/)
  })

  it('refuses to continue when the rules it is handed differ', () => {
    const snapshot = startGame('chess', 'standard', { rngSeed: 1 })
    let error = null
    try { seatView(snapshot, 0, { definition: startGameDefinition('chess', 'chess960') }) } catch (e) { error = e }
    expect(error && error.code).toBe('RULES_CHANGED')
  })

  it('a definition handed in each call that matches is accepted', () => {
    const definition = startGameDefinition('chess', 'standard')
    const snapshot = startGame('chess', 'standard', { rngSeed: 1, definition })
    expect(seatView(snapshot, 0, { definition }).legalMoves.length).toBe(20)
  })
})

function startGameDefinition(family, variant) {
  return createGameForFamily(family, { variant, rngSeed: 1 }).raw.definition
}
