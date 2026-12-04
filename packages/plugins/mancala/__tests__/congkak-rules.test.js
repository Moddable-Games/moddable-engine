import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#219: Congkak's rounds. Wikipedia (Southeast Asian mancala): "The first
// round ends when a player has no more seeds in their holes. The remaining
// seeds are awarded to their opponent. Play resumes in the second round with
// players redistributing seeds from their own store to their own holes ...
// seven seeds are placed in each hole. If a player does not have sufficient
// seeds to fill their own holes, the remaining holes are left empty and are
// considered 'burnt'. ... The loser gets to start the second round. ... players
// will bypass 'burnt' holes". Mancala World (Sungka): "This continues until a
// player is unable to fill even one hole."
//
// South owns pits 0-6 and store 14, North pits 7-13 and store 15. Each sows
// along its own row towards its store, so the hole beside a store is the
// side's last: 6 for South, 13 for North.
const SOUTH = 0
const NORTH = 1
function gameFrom(seeds, currentIndex, extra = {}) {
  const game = createGameForFamily('mancala', { variant: 'congkak', rngSeed: 1 })
  const base = game.getState().slice
  const board = new Array(16).fill(0)
  for (const [pit, n] of Object.entries(seeds)) board[pit] = n
  game.loadState({ slice: { ...base, board, ...extra }, players: { currentIndex } })
  return game
}
const play = (game, pit) => expect(game.applyMove(game.getLegalMoves().find(m => m.pit === pit)).ok).toBe(true)

describe('Congkak: rounds and burnt holes', () => {
  it('an emptied side ends the round: both refill seven to a hole, and the holes South cannot fill are burnt', () => {
    // North's last seed goes from pit 13 into its store and leaves its side
    // bare. South banks the 5 still on its side: 35, five holes' worth.
    const game = gameFrom({ 0: 5, 13: 1, 14: 30, 15: 62 }, NORTH)
    play(game, 13)
    const s = game.getState().slice
    expect(s.board.slice(0, 7)).toEqual([0, 0, 7, 7, 7, 7, 7])
    expect(s.board.slice(7, 14)).toEqual([7, 7, 7, 7, 7, 7, 7])
    expect(s.board[14]).toBe(0)
    expect(s.board[15]).toBe(14)
    expect([...s.burnt].sort((a, b) => a - b)).toEqual([0, 1])
    expect(game.checkWin()).toBe(null)
  })

  it('the loser of the round starts the next, even after a sow into the store', () => {
    // A last seed in your own store would earn North another sowing; the round
    // ending gives the next turn to South, who has fewer seeds.
    const game = gameFrom({ 0: 5, 13: 1, 14: 30, 15: 62 }, NORTH)
    play(game, 13)
    expect(game.getState().players.currentIndex).toBe(SOUTH)
  })

  it('the loser starts the next round when the loser just moved', () => {
    // North sows its last two seeds from 13: one into its store, one into
    // South's pit 0, and its side is bare. North has fewer seeds, so North
    // plays again although the turn would otherwise pass.
    const game = gameFrom({ 3: 5, 13: 2, 14: 62, 15: 29 }, NORTH)
    play(game, 13)
    expect(game.getState().slice.round).toBe(2)
    expect(game.getState().players.currentIndex).toBe(NORTH)
  })

  it('sowing passes a burnt hole by', () => {
    const game = gameFrom({ 0: 3, 10: 4, 14: 40, 15: 51 }, SOUTH, { burnt: [1, 2] })
    play(game, 0)
    expect(game.getState().slice.board.slice(0, 6)).toEqual([0, 0, 0, 1, 1, 1])
  })

  it('a player who cannot fill even one hole has lost', () => {
    const game = gameFrom({ 0: 3, 13: 1, 14: 3, 15: 91 }, NORTH)
    play(game, 13)
    expect(game.checkWin()).toBe(NORTH)
    // Ended by the refill, not by a count of the stores: South's six banked
    // seeds stay in its store with every hole burnt, and North's are back out.
    const s = game.getState().slice
    expect(s.board[14]).toBe(6)
    expect(s.board.slice(7, 14)).toEqual([7, 7, 7, 7, 7, 7, 7])
  })
})
