import { topScorers, winnerOrDraw } from '../src/scores.js'

// Who leads at the end of a table game on totals. Ten shapes once worked it
// out for themselves; every table game replays as before with these.

describe('scores', () => {
  it('finds every seat holding the top score', () => {
    expect(topScorers([3, 7, 7, 1])).toEqual([1, 2])
    expect(topScorers([-2, -5])).toEqual([0])
  })

  it('counts only the seats still in the game', () => {
    // Seat 1 is out: its 9 chips do not count.
    expect(topScorers([4, 9, 6], [0, 2])).toEqual([2])
    expect(winnerOrDraw([4, 9, 6], [0, 2])).toBe(2)
  })

  it('names the one leader, or a draw when the lead is shared', () => {
    expect(winnerOrDraw([10, 30, 20])).toBe(1)
    expect(winnerOrDraw([30, 30, 20])).toBe('draw')
  })
})
