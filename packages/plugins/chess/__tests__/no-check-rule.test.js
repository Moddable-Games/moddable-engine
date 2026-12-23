import '../index.js'
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGame } from '../../../play/src/sdk.js'
import { findLegalMove } from '../../../play/src/fen.js'

// Racing Kings and Checkless Chess forbid giving check: Racing Kings always,
// Checkless unless the check mates. Each carried its own 8x8 attack code to
// say so; both now switch on the shared `no-check` rule in their pages, and
// chess says what a check and a mate are (engine#88).

function from(variant, fen) {
  const game = createGame('chess', variant)
  const plugin = game.raw.registry.getPlugins().find(p => p.sliceName === 'chess')
  const board = game.topology.parsePosition(fen, plugin.vocabulary || {})
  game.loadState({ slice: { ...game.getState().slice, board }, players: { currentIndex: 0 } })
  return game
}

// Black's King boxed in by its own Pawns: Ra8 mates; Ng6 and Nf7 check without
// mating (a Pawn takes on g6, the King steps to g8); Ke2 checks nothing.
const BACK_RANK = '7k/6pp/8/4N3/8/8/8/R3K3'
const legal = (game, notation) => Boolean(findLegalMove(game, notation))

describe('Checkless Chess', () => {
  it('a check that mates may be played', () => {
    expect(legal(from('checklessChess', BACK_RANK), 'a1a8')).toBe(true)
  })
  it('a check that does not mate may not', () => {
    const game = from('checklessChess', BACK_RANK)
    expect(legal(game, 'e5g6')).toBe(false)
    expect(legal(game, 'e5f7')).toBe(false)
    expect(legal(game, 'e1e2')).toBe(true)
  })
})

describe('Racing Kings', () => {
  it('no check may be played, a mate included', () => {
    const game = from('racingKings', BACK_RANK)
    expect(legal(game, 'a1a8')).toBe(false)
    expect(legal(game, 'e5g6')).toBe(false)
    expect(legal(game, 'e1e2')).toBe(true)
  })
  it('a King may not move into check', () => {
    // The Black Rook on d8 covers the d-file.
    const game = from('racingKings', '3r3k/8/8/8/8/8/8/4K3')
    expect(legal(game, 'e1d1')).toBe(false)
    expect(legal(game, 'e1f1')).toBe(true)
  })
  it('standard chess still allows every check', () => {
    const game = from('standard', BACK_RANK)
    expect(legal(game, 'e5g6')).toBe(true)
    expect(legal(game, 'a1a8')).toBe(true)
  })
})
