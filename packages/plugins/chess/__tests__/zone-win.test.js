import '../index.js'
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGame } from '../../../play/src/sdk.js'
import { findLegalMove } from '../../../play/src/fen.js'

// King of the Hill and Racing Kings are won by a King arriving somewhere. Both
// carried a JavaScript win condition with the target squares written as 8x8
// cell numbers; both now declare a region and a goal in their pages, decided
// by the shared `win.zone` rule (engine#88). Racing Kings also gained the
// equalising rule its page states and the engine never played: White's
// arrival gives Black one reply, and a Black arrival on it draws.

function from(variant, fen, toMove) {
  const game = createGame('chess', variant)
  const plugin = game.raw.registry.getPlugins().find(p => p.sliceName === 'chess')
  const board = game.topology.parsePosition(fen, plugin.vocabulary || {})
  game.loadState({ slice: { ...game.getState().slice, board }, players: { currentIndex: toMove } })
  return game
}

function play(game, ...moves) {
  for (const notation of moves) {
    const move = findLegalMove(game, notation)
    if (!move) throw new Error(`${notation} is not legal`)
    game.applyMove(move)
  }
  return game.checkWin()
}

describe('King of the Hill', () => {
  it('a King reaching a centre square wins', () => {
    expect(play(from('kingOfTheHill', '7k/8/8/8/8/2K5/8/8', 0), 'c3d4')).toBe(0)
  })
  it('a King next to the centre does not', () => {
    expect(play(from('kingOfTheHill', '7k/8/8/8/8/2K5/8/8', 0), 'c3c4')).toBeNull()
  })
})

describe('Racing Kings', () => {
  const RACE = '8/1k4K1/8/8/8/8/8/8'
  it('White\'s arrival does not win yet', () => {
    expect(play(from('racingKings', RACE, 0), 'g7g8')).toBeNull()
  })
  it('Black arriving in reply draws', () => {
    expect(play(from('racingKings', RACE, 0), 'g7g8', 'b7b8')).toBe('draw')
  })
  it('Black not arriving in reply loses', () => {
    expect(play(from('racingKings', RACE, 0), 'g7g8', 'b7a6')).toBe(0)
  })
  it('Black arriving first wins at once', () => {
    expect(play(from('racingKings', RACE, 1), 'b7b8')).toBe(1)
  })
  it('Black unable to reply loses rather than being stalemated', () => {
    // Black's King on a1 has no move: the bishop covers a2, the rook b1 and b2.
    expect(play(from('racingKings', '8/6K1/8/8/8/1R6/8/kB6', 0), 'g7g8')).toBe(0)
  })
})
