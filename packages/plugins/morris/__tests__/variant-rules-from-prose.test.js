import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#213: what each morris variant says about a side down to three men.
function movesForThreeMen(variant) {
  const game = createGameForFamily('morris', { variant, rngSeed: 1 })
  const s = game.getState().slice
  const nodes = s._nodes
  const board = Object.fromEntries(nodes.map(n => [n, null]))
  // White: three men, not in a line. Black: four.
  for (const i of [0, 2, 5]) board[nodes[i]] = 0
  for (const i of [9, 11, 13, 14]) board[nodes[i]] = 1
  game.loadState({ slice: { ...s, board, placed: [99, 99], removed: [0, 0] }, players: { currentIndex: 0 } })
  // A move that forms a mill is listed once per man it may remove.
  const steps = new Set(game.getLegalMoves().filter(m => m.action === 'move').map(m => `${m.from}>${m.to}`))
  return { moves: [...steps], empty: nodes.filter(n => board[n] === null).length }
}

describe('three men left', () => {
  it('six men\'s morris: "Flying is not permitted"', () => {
    const { moves, empty } = movesForThreeMen('six-mens-morris')
    expect(moves.length).toBeGreaterThan(0)
    expect(moves.length).toBeLessThan(3 * empty)
  })

  it('nine men\'s morris: a side down to three flies', () => {
    const { moves, empty } = movesForThreeMen('nine-mens-morris')
    expect(moves.length).toBe(3 * empty)
  })
})

// Morabaraba's draws (engine#219; both hold, decided 2026-12-04). The prose:
// "The game is a draw when a position repeats five times." Wikipedia: "If
// either player has only three cows and neither player shoots a cow within ten
// moves, the game is drawn", ten moves by each player.
describe('Morabaraba draws', () => {
  function position(white, black) {
    const game = createGameForFamily('morris', { variant: 'morabaraba', rngSeed: 1 })
    const s = game.getState().slice
    const board = Object.fromEntries(s._nodes.map(n => [n, null]))
    for (const i of white) board[s._nodes[i]] = 0
    for (const i of black) board[s._nodes[i]] = 1
    game.loadState({ slice: { ...s, board, placed: [12, 12], removed: [0, 0] }, players: { currentIndex: 0 } })
    return game
  }
  const quietMoves = (game) => game.getLegalMoves().filter(m => m.action === 'move' && !m.remove)

  it('a position seen five times is a draw', () => {
    // Four men each, so the three-cow draw cannot be what ends it. Both sides
    // step out and back, so the start position recurs every four moves. The
    // pair is chosen so that all four steps are quiet: a step back that closes
    // a line would have to take a man.
    const back = (m) => ({ action: 'move', from: m.to, to: m.from })
    const quietLegal = (game, m) => quietMoves(game).some(q => q.from === m.from && q.to === m.to)
    let cycle = null
    for (const w of quietMoves(position([0, 2, 5, 7], [9, 11, 13, 15]))) {
      const g = position([0, 2, 5, 7], [9, 11, 13, 15]); g.applyMove(w)
      for (const b of quietMoves(g)) {
        const h = position([0, 2, 5, 7], [9, 11, 13, 15])
        const four = [w, b, back(w), back(b)]
        if (four.every(m => { const ok = quietLegal(h, m); if (ok) h.applyMove(m); return ok })) { cycle = four; break }
      }
      if (cycle) break
    }
    expect(cycle).not.toBe(null)
    // The position after White's first step comes round on moves 1, 5, 9, 13
    // and 17: the fifth time is the draw, and nothing ends the game before it.
    const game = position([0, 2, 5, 7], [9, 11, 13, 15])
    for (let ply = 0; ply < 17; ply++) {
      expect(game.checkWin()).toBe(null)
      expect(game.applyMove(cycle[ply % 4]).ok).toBe(true)
    }
    expect(game.getState().slice._repeats).toBe(5)
    expect(game.checkWin()).toBe('draw')
  })

  it('three cows and ten moves each with no cow shot is a draw', () => {
    const game = position([0, 2, 5], [9, 11, 13, 14])
    for (let ply = 0; ply < 20; ply++) {
      expect(game.checkWin()).toBe(null)
      const moves = quietMoves(game)
      game.applyMove(moves[(ply * 7) % moves.length])
    }
    expect(game.getState().slice._repeats).toBeLessThan(5)
    expect(game.getState().slice._quiet).toBe(20)
    expect(game.checkWin()).toBe('draw')
  })
})
