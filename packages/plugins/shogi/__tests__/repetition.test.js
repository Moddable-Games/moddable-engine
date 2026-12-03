import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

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
