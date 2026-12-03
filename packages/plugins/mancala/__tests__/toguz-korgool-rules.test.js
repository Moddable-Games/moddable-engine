import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#213: Toguz Korgool against its rules (variant prose, checked against
// en.wikipedia.org/wiki/Toguz_korgool). South owns pits 0-8, North 9-17,
// kazans 18 (South) and 19 (North).
function gameFrom(seeds, currentIndex = 0, tuzduks = [null, null]) {
  const game = createGameForFamily('mancala', { variant: 'toguz-korgool', rngSeed: 1 })
  const base = game.getState().slice
  const board = new Array(20).fill(0)
  for (const [pit, n] of Object.entries(seeds)) board[pit] = n
  game.loadState({ slice: { ...base, board, tuzduks }, players: { currentIndex } })
  return game
}
const play = (game, pit) => game.applyMove(game.getLegalMoves().find(m => m.pit === pit))

describe('Toguz Korgool', () => {
  it('"The first stone must be dropped into the hole which was just emptied"', () => {
    const game = gameFrom({ 3: 4, 12: 1 })
    play(game, 3)
    expect(game.getState().slice.board.slice(3, 7)).toEqual([1, 1, 1, 1])
  })

  it('a hole holding one stone sows it into the next', () => {
    const game = gameFrom({ 3: 1, 12: 1 })
    play(game, 3)
    expect(game.getState().slice.board.slice(3, 5)).toEqual([0, 1])
  })

  it('the last stone making three in an enemy hole makes it a tuzduk', () => {
    const game = gameFrom({ 7: 3, 9: 2, 12: 4 })
    play(game, 7)
    const s = game.getState().slice
    expect(s.tuzduks).toEqual([9, null])
    expect(s.board[9]).toBe(0)
    expect(s.board[18]).toBe(3)
  })

  it('stones that later fall into a tuzduk go to its owner', () => {
    // North sows 12..15 from pit 12 and never reaches 9; South's sow from 8
    // passes through 9.
    const game = gameFrom({ 8: 3, 12: 4 }, 0, [9, null])
    play(game, 8)
    const s = game.getState().slice
    expect(s.board[9]).toBe(0)
    expect(s.board[18]).toBe(1)
  })

  it('never in the opponent\'s ninth hole', () => {
    // North's 17 holds ten: one back into 17, then 0..8, the last making
    // three in South's ninth hole (8).
    const game = gameFrom({ 17: 10, 8: 2, 3: 1 }, 1)
    play(game, 17)
    expect(game.getState().slice.board[8]).toBe(3)
    expect(game.getState().slice.tuzduks).toEqual([null, null])
  })

  it('never the hole symmetrical to the opponent\'s tuzduk', () => {
    // South owns North's first hole (9); North may not take South's first (0).
    const game = gameFrom({ 16: 3, 0: 2, 4: 1 }, 1, [9, null])
    play(game, 16)
    expect(game.getState().slice.tuzduks).toEqual([9, null])
  })

  it('one tuzduk a game', () => {
    const game = gameFrom({ 7: 4, 10: 2, 3: 1, 12: 1 }, 0, [9, null])
    play(game, 7)
    expect(game.getState().slice.tuzduks).toEqual([9, null])
  })
})
