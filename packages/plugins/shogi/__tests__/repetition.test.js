import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily, resolveFromDisk } from '../../../play/src/play.js'
import { definitionFromResolved } from '../../../play/src/variant-definition.js'

// engine#218: repetition as each variant's rules state it.

// A quiet move of `seat` whose reverse is legal once the other side has moved.
function quietPair(game) {
  const quiet = (moves) => moves.filter(m => m.action !== 'drop' && !m.promote && !game.getState().slice.board[m.to])
  for (const a of quiet(game.getLegalMoves())) {
    const trial = createGameForFamily('shogi', { variant: game.variant, rngSeed: 1 })
    trial.applyMove(a)
    for (const b of quiet(trial.getLegalMoves())) {
      const t2 = createGameForFamily('shogi', { variant: game.variant, rngSeed: 1 })
      t2.applyMove(a); t2.applyMove(b)
      const back = t2.getLegalMoves().find(m => m.from === a.to && m.to === a.from && !m.promote)
      if (!back) continue
      t2.applyMove(back)
      const back2 = t2.getLegalMoves().find(m => m.from === b.to && m.to === b.from && !m.promote)
      if (back2) return [a, b, back, back2]
    }
  }
  throw new Error('no quiet shuffle')
}

// Shuffle from the opening until a result; returns [result, plies played].
function shuffleUntilResult(variant, maxCycles = 6) {
  const game = createGameForFamily('shogi', { variant, rngSeed: 1 })
  game.variant = variant
  const cycle = quietPair(game)
  for (let ply = 0; ply < cycle.length * maxCycles; ply++) {
    game.applyMove(cycle[ply % 4])
    const r = game.checkWin()
    if (r !== null && r !== undefined) return [r, ply + 1]
  }
  return [null, cycle.length * maxCycles]
}

describe('repetition from the opening', () => {
  // The opening is the first occurrence; each four-ply cycle adds one.
  it('Dobutsu: "Threefold repetition ... is a draw"', () => {
    expect(shuffleUntilResult('dobutsu')).toEqual(['draw', 8])
  })

  it('Tori: three times, and "the player who caused the repetition loses"', () => {
    // Gote's eighth-ply move makes the third occurrence.
    expect(shuffleUntilResult('tori-shogi')).toEqual([0, 8])
  })

  it.each(['standard', 'minishogi', 'wa-shogi'])('%s: sennichite, the fourth occurrence draws', (variant) => {
    expect(shuffleUntilResult(variant)).toEqual(['draw', 12])
  })
})

describe('sennichite by perpetual check', () => {
  it('"If the repetition is caused by perpetual check, the checking side loses"', () => {
    const game = createGameForFamily('shogi', { variant: 'standard', rngSeed: 1 })
    const base = game.getState().slice
    const board = new Array(81).fill(null)
    board[0] = { type: 'king', owner: 1 }
    board[19] = { type: 'rook', owner: 0 }
    board[80] = { type: 'king', owner: 0 }
    game.loadState({ slice: { ...base, board, hands: [[], []] }, players: { currentIndex: 0 } })
    const step = (from, to) => game.applyMove(game.getLegalMoves().find(m => m.from === from && m.to === to && !m.promote))
    let result = null
    for (let cycle = 0; cycle < 6 && result === null; cycle++) {
      for (const [from, to] of [[19, 18], [0, 1], [18, 19], [1, 0]]) {
        step(from, to)
        result = game.checkWin()
        if (result !== null) break
      }
    }
    expect(result).toBe(1)
  })
})

// Chu, Dai, Tenjiku and Maka-Dai-Dai: the Japanese Chu Shogi Association's
// rule. "in case one side attacked pieces (no matter how futile) with any of
// his moves since the previous occurrence, and the other doesn't, the attacker
// must change his move or lose" (Chess Variant Pages); "the attacking side
// must deviate ... If none of these are applicable, repetition is a draw"
// (Wikipedia). Both attacking: the side that repeats loses (Chu's prose and the
// Chess Variant Pages; Wikipedia disputes it). On a 12x12 board: Black's King
// on 11, White's on 143.
function chuCycle(pieces, cycle) {
  const game = createGameForFamily('shogi', { variant: 'chu-shogi', rngSeed: 1 })
  const base = game.getState().slice
  const board = new Array(144).fill(null)
  board[11] = { type: 'king', owner: 1 }
  board[143] = { type: 'king', owner: 0 }
  for (const [cell, type, owner] of pieces) board[cell] = { type, owner }
  game.loadState({ slice: { ...base, board, hands: [[], []] }, players: { currentIndex: 0 } })
  for (let ply = 0; ply < cycle.length * 6; ply++) {
    const [from, to] = cycle[ply % cycle.length]
    const move = game.getLegalMoves().find(m => m.from === from && m.to === to && !m.promote)
    if (!move) throw new Error(`no move ${from}-${to}`)
    game.applyMove(move)
    const r = game.checkWin()
    if (r !== null && r !== undefined) return r
  }
  return null
}

// White's Rook moves onto the Gold's row each time, attacking it; Black's Gold
// steps off it, to the row the Rook left.
const chase = [[60, 72], [77, 65], [72, 60], [65, 77]]

describe('Chu shogi: the attacker must deviate', () => {
  it('a Rook chasing a Gold: the chaser loses the repetition', () => {
    expect(chuCycle([[60, 'rook', 0], [77, 'gold', 1]], chase)).toBe(1)
  })

  it('neither side attacking: a draw', () => {
    expect(chuCycle([[96, 'rook', 0], [29, 'gold', 1]], [[96, 108], [29, 30], [108, 96], [30, 29]])).toBe('draw')
  })

  it('both attacking: the side that repeats loses', () => {
    // The Gold, back on 65, attacks a White Pawn on 53 behind it.
    expect(chuCycle([[60, 'rook', 0], [77, 'gold', 1], [53, 'pawn', 0]], chase)).toBe(1)
  })
})

// Wikipedia gives Dai and Tenjiku shogi the same rule ("presumably tenjiku
// shogi should be similar"), and Maka-Dai-Dai's prose names the same
// convention: each declares what Chu does.
describe('the Chu rule is declared across the large variants', () => {
  it.each(['dai-shogi', 'tenjiku-shogi', 'maka-dai-dai-shogi'])('%s', (variant) => {
    const def = definitionFromResolved('shogi', variant, resolveFromDisk('shogi', variant), {})
    const chu = definitionFromResolved('shogi', 'chu-shogi', resolveFromDisk('shogi', 'chu-shogi'), {})
    expect(def.engine.plugins.shogi.repetition).toEqual(chu.engine.plugins.shogi.repetition)
    expect(def.engine.plugins.shogi.repetition.attacker).toBe('loss')
  })
})
