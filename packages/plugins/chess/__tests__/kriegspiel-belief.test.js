import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'
import { createRng } from '../../../core/index.js'

// Kriegspiel: "When a piece is captured, the referee announces the square
// where the capture occurred", and "All referee announcements are heard by
// both players". A seat's belief, which the AI searches, had held the whole
// opening army on its opening squares all game: pieces long taken stayed, and
// the AI played into the enemy camp after them.
function played(plies, seed, variant = 'kriegspiel') {
  const game = createGameForFamily('chess', { variant, rngSeed: seed })
  const rng = createRng(seed)
  for (let i = 0; i < plies; i++) {
    const legal = game.getLegalMoves()
    game.applyMove(legal[Math.floor(rng.next() * legal.length)])
  }
  return game
}
const chessPlugin = (game) => game.raw.registry.getPlugins().find(p => p.sliceName === 'chess')
const owned = (board, owner) => board.filter(piece => piece && piece.owner === owner).length

test('a seat believes in as many opposing pieces as still stand, since every capture is announced', () => {
  for (const seed of [5, 9]) {
    const game = played(80, seed)
    const slice = game.getState().slice
    const belief = chessPlugin(game).beliefForSeat(slice, 0)
    expect(owned(slice.board, 1)).toBeLessThan(16)
    expect(owned(belief.board, 1)).toBe(owned(slice.board, 1))
  }
})

test('the square a capture was announced on holds a piece of the side that made it', () => {
  // Play until Black captures, then ask White's belief.
  const game = createGameForFamily('chess', { variant: 'kriegspiel', rngSeed: 3 })
  const rng = createRng(3)
  for (let i = 0; i < 400; i++) {
    const legal = game.getLegalMoves()
    const before = owned(game.getState().slice.board, 0)
    const mover = game.getState().players.currentIndex
    game.applyMove(legal[Math.floor(rng.next() * legal.length)])
    const slice = game.getState().slice
    if (mover === 1 && owned(slice.board, 0) < before) {
      const at = slice._capturedAt
      expect(at).not.toBeNull()
      expect(chessPlugin(game).beliefForSeat(slice, 0).board[at]?.owner).toBe(1)
      return
    }
  }
  throw new Error('no capture by Black in 400 plies')
})

test('a game that announces nothing records nothing: Dark Chess believes as before', () => {
  const game = played(80, 5, 'dark-chess')
  expect(game.getState().slice._announcedLosses).toBeUndefined()
})

test('a game without hidden pieces records no capture square', () => {
  const game = createGameForFamily('chess', { variant: 'standard', rngSeed: 1 })
  for (const notation of [[52, 36], [11, 27], [36, 27]]) {
    game.applyMove(game.getLegalMoves().find(m => m.from === notation[0] && m.to === notation[1]))
  }
  expect(game.getState().slice._capturedAt).toBeUndefined()
})
