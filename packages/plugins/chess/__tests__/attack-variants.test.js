import '../index.js'
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGame } from '../../../play/src/sdk.js'
import { findLegalMove } from '../../../play/src/fen.js'

// Variants that turn on what attacks what, or on the cells around a capture.
// Each once worked it out with 8x8 arithmetic of its own, beside the
// plugin's; each now asks the plugin (`ctx.attacks`, `ctx.around`), which
// knows every piece and every board.

function from(variant, fen, toMove = 0) {
  const game = createGame('chess', variant)
  const plugin = game.raw.registry.getPlugins().find(p => p.sliceName === 'chess')
  const board = game.topology.parsePosition(fen, plugin.vocabulary || {})
  game.loadState({ slice: { ...game.getState().slice, board }, players: { currentIndex: toMove } })
  return game
}
const legal = (game, notation) => Boolean(findLegalMove(game, notation))
const play = (game, notation) => { game.applyMove(findLegalMove(game, notation)); return game }
const at = (game, square) => game.getState().slice.board[(8 - Number(square[1])) * 8 + (square.charCodeAt(0) - 97)]

describe('Madrasi: a piece attacked by an enemy of its own kind cannot move', () => {
  it('the rooks on one file paralyse each other', () => {
    const game = from('madrasiChess', '4k3/8/8/r7/8/8/8/R3K3')
    expect(legal(game, 'a1b1')).toBe(false)
    expect(legal(game, 'e1d1')).toBe(true)
  })
  it('a rook attacked by a bishop moves freely', () => {
    // The bishop on b2 attacks a1 and nothing else of White's.
    expect(legal(from('madrasiChess', '4k3/8/8/8/8/8/1b6/R3K3'), 'a1b1')).toBe(true)
  })
})

describe('Patrol: a piece captures only while guarded', () => {
  it('an unguarded rook may not capture; a guarded one may', () => {
    expect(legal(from('patrolChess', '4k3/8/8/8/8/8/p7/R6K'), 'a1a2')).toBe(false)
    expect(legal(from('patrolChess', '4k3/8/8/8/8/8/p7/R1B4K'), 'a1a2')).toBe(false)
    // The knight on c2 guards a1.
    expect(legal(from('patrolChess', '4k3/8/8/8/8/8/p1N5/R6K'), 'a1a2')).toBe(true)
  })
})

describe('Grid Chess: a move must cross a grid line, and so must a check', () => {
  it('a rook in the king\'s own two-by-two square does not check it', () => {
    // On b1 the rook shares a1's square: no check, so White may play
    // anything that crosses a line. On c1 it checks across one.
    expect(legal(from('gridChess', '4k3/8/8/8/8/7R/8/Kr6'), 'h3h5')).toBe(true)
    expect(legal(from('gridChess', '4k3/8/8/8/8/7R/8/K1r5'), 'h3h5')).toBe(false)
  })
  it('a move inside one square is no move', () => {
    expect(legal(from('gridChess', '4k3/8/8/8/8/7R/8/K7'), 'h3h4')).toBe(false)
  })
})

describe('Andernach: a capturing piece changes sides', () => {
  it('a capture whose changed piece would check its old king is illegal', () => {
    // Rxe5 turns the rook black, on the file of its own king.
    expect(legal(from('andernachChess', '7k/8/8/4p3/8/8/8/4K2R'), 'h1h8')).toBe(true)
    expect(legal(from('andernachChess', '7k/8/8/4p3/8/8/4R3/4K3'), 'e2e5')).toBe(false)
    expect(legal(from('andernachChess', '7k/8/8/3p4/8/8/3R4/4K3'), 'd2d5')).toBe(true)
  })
})

describe('Benedict: the piece that moved turns every enemy piece it attacks', () => {
  it('a rook arriving turns the pieces at the end of its lines', () => {
    const game = play(from('benedictChess', '4k3/8/8/p6p/8/8/8/4K2R'), 'h1h4')
    expect(at(game, 'h5').owner).toBe(0)
    expect(at(game, 'a5').owner).toBe(1)
  })
})

describe('Atomic: a capture explodes on the cells around it', () => {
  it('takes every piece but a pawn next to the capture, and the capturer', () => {
    const game = play(from('atomic', '4k3/8/8/2nbp3/3p4/8/8/3RK3'), 'd1d4')
    expect(at(game, 'd4')).toBeNull()
    expect(at(game, 'c5')).toBeNull()
    expect(at(game, 'd5')).toBeNull()
    expect(at(game, 'e5').type).toBe('pawn')
    expect(at(game, 'd1')).toBeNull()
  })
})

describe('Immunization: a capture makes the enemy pieces around it immune', () => {
  it('marks the cells around the capture, and not beyond', () => {
    const game = play(from('immunizationChess', '4k3/8/8/2n5/3p4/8/8/3RK3'), 'd1d4')
    const immune = game.getState().slice.effects.filter(e => e.type === 'immune').map(e => e.sq)
    const square = (sq) => String.fromCharCode(97 + (sq % 8)) + (8 - Math.floor(sq / 8))
    expect(immune.map(square)).toEqual(['c5'])
  })
})

describe('Medusa: a queen that moves petrifies the enemy pieces it attacks', () => {
  it('petrifies what the queen sees, kings excepted, and nothing it does not', () => {
    const game = play(from('medusaChess', '4k3/8/1n6/8/3Q2r1/8/8/4K3'), 'd4d6')
    const petrified = game.getState().slice.effects.filter(e => e.type === 'petrify').map(e => e.sq)
    const square = (sq) => String.fromCharCode(97 + (sq % 8)) + (8 - Math.floor(sq / 8))
    // From d6 the queen sees b6 along the rank; g4 is off every line.
    expect(petrified.map(square)).toEqual(['b6'])
  })
})

describe('Displacement: two pieces of one side side by side may swap', () => {
  it('offers the swap with a touching piece of its own, not with an enemy', () => {
    const game = from('displacementChess', '4k3/8/8/8/8/8/8/3RKr2')
    const swaps = game.getLegalMoves().filter(m => m.swap)
    const square = (sq) => String.fromCharCode(97 + (sq % 8)) + (8 - Math.floor(sq / 8))
    expect(swaps.map(m => square(m.from) + square(m.to))).toEqual(['d1e1'])
  })

  // "The King may not swap into a square where it would be in check." Swaps
  // were added after the plugin's legality test and went untested: a King
  // swapped beside a Queen was taken, and the game played on without it.
  it('offers no swap that puts the King where it is attacked', () => {
    const game = from('displacementChess', '4k3/8/8/3q4/4PKR1/8/8/8')
    const swaps = game.getLegalMoves().filter(m => m.swap)
    const square = (sq) => String.fromCharCode(97 + (sq % 8)) + (8 - Math.floor(sq / 8))
    expect(swaps.map(m => square(m.from) + square(m.to))).toEqual(['f4g4'])
  })
})

describe('No Retreat: no piece moves back toward its own side', () => {
  it('White may not retreat; Black, moving down the board, may advance', () => {
    const white = from('noRetreat', '4k3/8/8/8/3R4/8/8/4K3')
    expect(legal(white, 'd4d3')).toBe(false)
    expect(legal(white, 'd4d5')).toBe(true)
    expect(legal(white, 'd4a4')).toBe(true)
    const black = from('noRetreat', '4k3/8/8/3r4/8/8/8/4K3', 1)
    expect(legal(black, 'd5d4')).toBe(true)
    expect(legal(black, 'd5d6')).toBe(false)
  })
})
