import '../index.js'
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGame } from '../../../play/src/sdk.js'

// Five variants end when a player has no pieces left: in the antichess family
// that player has won, and in Horde White, who has no King, has lost. Each
// used to carry its own copy of the check; they now switch on the shared
// `win.no-pieces` rule in their pages (engine#88). A bare player also has no
// moves, and without the rule the family's no-moves ending decides instead:
// a draw in three of them and the wrong winner in Giveaway.

function winnerWith(variant, fen, justMoved) {
  const game = createGame('chess', variant)
  const plugin = game.raw.registry.getPlugins().find(p => p.sliceName === 'chess')
  const board = game.topology.parsePosition(fen, plugin.vocabulary || {})
  game.loadState({ slice: { ...game.getState().slice, board }, players: { currentIndex: justMoved } })
  return game.checkWin()
}

const BLACK_BARE = '8/8/8/8/8/8/8/R7'
const WHITE_BARE = 'r7/8/8/8/8/8/8/8'

describe('a player left with no pieces', () => {
  for (const variant of ['antichess', 'giveaway', 'suicideChess', 'omnicide']) {
    it(`${variant}: has won`, () => {
      expect(winnerWith(variant, BLACK_BARE, 0)).toBe(1)
      expect(winnerWith(variant, WHITE_BARE, 1)).toBe(0)
    })
  }

  it('horde: White has lost', () => {
    expect(winnerWith('horde', 'k7/8/8/8/8/8/8/8', 1)).toBe(1)
  })
})

describe('the King taken', () => {
  // Games with no check, where taking the King wins: win.no-pieces with
  // `piece: king`, switched on in each page.
  for (const variant of ['duckChess', 'fogOfWar', 'darkChess']) {
    it(`${variant}: the side without its King has lost`, () => {
      expect(winnerWith(variant, '8/8/8/8/8/8/8/4K3', 0)).toBe(0)
      expect(winnerWith(variant, '4k3/8/8/8/8/8/8/8', 1)).toBe(1)
      expect(winnerWith(variant, '4k3/8/8/8/8/8/8/4K3', 0)).toBeNull()
    })
  }
})
