import '../src/bootstrap-plugins.js'
import '../test-helpers/setup-rules-reader.js'
import { startGame, applyMove, seatView } from '../src/session.js'
import { createGameForFamily } from '../index.js'

// engine#244. A room offers a player exactly `seatView(...).legalMoves`, so
// every move offered must be one `applyMove` takes, or one a referee turns
// down as part of the game (`REFUSED`); and a seat to move must be offered a
// move, or the game must be over.

const playAll = (family, variant, moves, seed = 1) => {
  let snap = startGame(family, variant, { rngSeed: seed })
  for (const move of moves) {
    const seat = seatView(snap, 0).toMove
    const result = applyMove(family, variant, snap, move, { seat })
    if (!result.ok) throw new Error(`${JSON.stringify(move)} refused: ${result.code}`)
    snap = result.snapshot
  }
  return snap
}

// The issue's sequence: after it, Gote's Lion has no square it can go to
// without being taken, and nothing else of Gote's can move.
const DOBUTSU = [{ from: 11, to: 8 }, { from: 1, to: 3 }, { from: 8, to: 5 }, { from: 0, to: 1 }, { from: 5, to: 8 }, { from: 4, to: 7 }, { from: 8, to: 7 }, { from: 2, to: 4 }, { action: 'drop', type: 'chick', to: 11 }, { from: 4, to: 8 }, { from: 10, to: 8 }, { from: 1, to: 4 }, { action: 'drop', type: 'elephant', to: 5 }, { action: 'drop', type: 'chick', to: 0 }, { from: 7, to: 4 }, { from: 3, to: 6 }, { from: 9, to: 7 }, { from: 0, to: 3 }, { action: 'drop', type: 'giraffe', to: 10 }]

describe('a seat is offered what it can play', () => {
  test('Dobutsu: "If a player has no legal move, that player loses", check or no check', () => {
    const snap = playAll('shogi', 'dobutsu', DOBUTSU)
    const view = seatView(snap, 1)
    expect(view.status).toEqual({ over: true, result: 0 })
    // And the same game played without a session agrees.
    const game = createGameForFamily('shogi', { variant: 'dobutsu', rngSeed: 1 })
    let winner = null
    for (const move of DOBUTSU) winner = game.applyMove(move).winner ?? winner
    expect(winner).toBe(0)
  })

  test('the game is not called over a move early: asked after a move that ends nothing, checkWin answers from the mover\'s side', () => {
    // After Gote's 18th move it is Sente to move, and Sente has moves. Gote,
    // who just moved, has none it could make next: asked from the side to
    // move, "has the opponent a move?" read that as Sente having won.
    const snap = playAll('shogi', 'dobutsu', DOBUTSU.slice(0, 18))
    expect(seatView(snap, 0).status.over).toBe(false)
    expect(seatView(snap, 0).legalMoves.length).toBeGreaterThan(0)
    const game = createGameForFamily('shogi', { variant: 'dobutsu', rngSeed: 1 })
    for (const move of DOBUTSU.slice(0, 18)) game.applyMove(move)
    expect(game.checkWin()).toBeNull()
  })

  test('Fog of War: every move offered is one the game takes, since a seat sees every square it can move to', () => {
    let snap = startGame('chess', 'fog-of-war', { rngSeed: 5 })
    let refused = 0
    for (let ply = 0; ply < 40; ply++) {
      const seat = seatView(snap, 0).toMove
      const view = seatView(snap, seat)
      if (view.status.over) break
      for (const move of view.legalMoves) if (!applyMove('chess', 'fog-of-war', snap, move, { seat }).ok) refused++
      snap = applyMove('chess', 'fog-of-war', snap, view.legalMoves[(ply * 7) % view.legalMoves.length], { seat }).snapshot
    }
    expect(refused).toBe(0)
  })

  test('Dark Chess and Kriegspiel: a try the master board refuses is REFUSED, told only to the seat that tried', () => {
    for (const variant of ['dark-chess', 'kriegspiel']) {
      // c2 to b3 is a Pawn capture tried on a square the seat cannot see.
      const snap = playAll('chess', variant, [{ from: 49, to: 33 }, { from: 11, to: 19 }, { from: 58, to: 49 }, { from: 15, to: 23 }])
      expect(seatView(snap, 0).legalMoves).toContainEqual({ from: 50, to: 41 })
      expect(applyMove('chess', variant, snap, { from: 50, to: 41 }, { seat: 0 })).toMatchObject({ ok: false, code: 'REFUSED', announced: false })
    }
  })
})
