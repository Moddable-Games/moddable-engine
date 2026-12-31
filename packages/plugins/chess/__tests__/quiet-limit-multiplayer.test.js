import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#269. A game that stops making progress ends however many sit at the
// table. Undeclared, the limit is chess's fifty moves each: 100 plies for two
// players, 200 for four. Four-seat games had skipped it altogether, so a
// self-play game of Gygax Chess for Four shuttled for 3,500 plies.

function quietGame(variant, clock, definition) {
  const game = createGameForFamily('chess', { variant, rngSeed: 1, ...(definition && { definition }) })
  game.applyMove(game.getLegalMoves().find(m => !m.capture))
  const state = game.getState()
  game.loadState({ slice: { ...state.slice, halfmoveClock: clock } })
  return game
}

describe('the no-progress draw with more than two players (engine#269)', () => {
  test.each(['vierschach', 'los-alamos-vierschach', 'gygax-four-player'])('%s draws after fifty moves each, 200 plies', (variant) => {
    expect(quietGame(variant, 199).checkWin()).toBeNull()
    expect(quietGame(variant, 200).checkWin()).toBe('draw')
  })

  test('two players still draw at 100 plies', () => {
    expect(quietGame('standard', 99).checkWin()).toBeNull()
    expect(quietGame('standard', 100).checkWin()).toBe('draw')
  })

  test('decided on material, every seat is counted and the most pieces wins', () => {
    const definition = createGameForFamily('chess', { variant: 'gygax-four-player' }).raw.definition
    const chess = definition.plugins.chess
    const decided = { ...definition, plugins: { ...definition.plugins, chess: { ...chess, quietLimit: { decide: 'material' } } } }
    const game = quietGame('gygax-four-player', 0, decided)
    const state = game.getState()
    // Every army loses its pieces but the King, except West (seat 3), which
    // keeps one more.
    const kept = new Set()
    const board = state.slice.board.map((piece) => {
      if (!piece) return piece
      if (piece.type === 'king') return piece
      if (piece.owner === 3 && !kept.has(3)) { kept.add(3); return piece }
      return null
    })
    game.loadState({ slice: { ...state.slice, board, halfmoveClock: 200 } })
    expect(game.checkWin()).toBe(3)

    // Level at the top: a draw.
    const level = board.map((piece) => (piece && piece.type !== 'king' ? null : piece))
    game.loadState({ slice: { ...state.slice, board: level, halfmoveClock: 200 } })
    expect(game.checkWin()).toBe('draw')
  })
})
