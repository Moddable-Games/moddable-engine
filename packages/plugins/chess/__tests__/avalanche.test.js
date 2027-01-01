import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily, resolveFromDisk, definitionFromResolved, getVariantConfig } from '../../../play/index.js'

// engine#213. Avalanche played as standard chess: nothing declared its push.
// Source: chessvariants.com/mvopponent.dir/avalanche.html

const resolved = resolveFromDisk('chess', 'avalanche')
const hooks = getVariantConfig('chess', 'avalanche')
const game = (position) => createGameForFamily('chess', {
  variant: 'avalanche', rngSeed: 1,
  definition: definitionFromResolved('chess', 'avalanche', resolved, hooks, position ? { position } : {}),
})
const sq = (name) => (8 - Number(name[1])) * 8 + (name.charCodeAt(0) - 97)
const play = (g, from, to) => {
  const move = g.getLegalMoves().find(m => m.from === sq(from) && m.to === sq(to))
  expect(move).toBeDefined()
  g.applyMove(move)
}

describe('Avalanche Chess (engine#213)', () => {
  it('a turn is a move and then a push of an opponent pawn toward the mover', () => {
    const g = game()
    play(g, 'e2', 'e4')
    expect(g.currentPlayer()).toBe('white')
    const pushes = g.getLegalMoves()
    expect(pushes.length).toBe(8)
    expect(pushes.every(m => m.action === 'push')).toBe(true)
    play(g, 'd7', 'd6')
    expect(g.currentPlayer()).toBe('black')
    expect(g.getState().slice.board[sq('d6')]).toMatchObject({ type: 'pawn', owner: 1 })
  })

  it('a push still to make decides nothing, though the other side has none of its own', () => {
    // White has no pawns, so Black could push nothing. Asked, mid-turn,
    // whether Black could move, the filter offered Black only pushes, found
    // none, and the game was called a stalemate and drawn with moves to play.
    const g = game('k7/7p/8/8/8/8/8/R3K3')
    play(g, 'a1', 'a2')
    expect(g.getLegalMoves().every(m => m.action === 'push')).toBe(true)
    expect(g.checkWin()).toBeNull()
    play(g, 'h7', 'h6')
    expect(g.checkWin()).toBeNull()
    expect(g.getLegalMoves().length).toBeGreaterThan(0)
  })

  it('a push that checks the pusher loses at once', () => {
    // The only Black pawn is on d3. Pushed to d2 it attacks c1 and e1.
    const safe = game('k7/8/8/8/8/3p4/8/2K5')
    play(safe, 'c1', 'b1')
    expect(safe.getLegalMoves().map(m => m.to)).toEqual([sq('d2')])
    play(safe, 'd3', 'd2')
    expect(safe.checkWin()).toBeNull()
    const lost = game('k7/8/8/8/8/3p4/8/1K6')
    play(lost, 'b1', 'c1')
    play(lost, 'd3', 'd2')
    expect(lost.checkWin()).toBe(1)
  })

  it("the pawn's owner promotes it to whatever checks the pusher", () => {
    // Black pawn on b2 pushed to b1: a Knight there checks the White king on d2.
    const h = game('k7/8/8/8/8/8/1p6/3K4')
    play(h, 'd1', 'd2')
    play(h, 'b2', 'b1')
    expect(h.getState().slice.board[sq('b1')]).toMatchObject({ type: 'knight', owner: 1 })
    expect(h.checkWin()).toBe(1)
  })

  it('with no pawn to push, the turn is the move alone', () => {
    const g = game('k7/8/8/8/8/8/8/4K3')
    play(g, 'e1', 'e2')
    expect(g.currentPlayer()).toBe('black')
  })

  it('has no en passant', () => {
    // White plays a2-a4 past the Black pawn on b4 and pushes h7, not b4.
    const g = game('k7/7p/8/8/1p6/8/P7/7K')
    play(g, 'a2', 'a4')
    play(g, 'h7', 'h6')
    expect(g.getLegalMoves().some(m => m.from === sq('b4') && m.to === sq('a3'))).toBe(false)
  })
})
