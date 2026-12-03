import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily, resolveFromDisk, definitionFromResolved, getVariantConfig } from '../../../play/index.js'

// Spartan Chess as PyChess (pychess.org/variants/spartan) and Fairy-Stockfish's
// spartan_variant() both give it. Black's pieces; rows count from the top.

function game(position) {
  const v = 'spartan'
  return createGameForFamily('chess', {
    variant: v, rngSeed: 1,
    definition: definitionFromResolved('chess', v, resolveFromDisk('chess', v), getVariantConfig('chess', v) || {}, position ? { position } : {}),
  })
}
const sq = (name) => (8 - Number(name[1])) * 8 + (name.charCodeAt(0) - 97)
const name = (i) => String.fromCharCode(97 + (i % 8)) + (8 - Math.floor(i / 8))

// Black to move: a quiet White King move first.
function whiteWaits(g) {
  const board = g.getState().slice.board
  g.applyMove(g.getLegalMoves().find(m => board[m.from]?.type === 'king' && !board[m.to]))
}
function blackTargets(position, from) {
  const g = game(position)
  whiteWaits(g)
  return g.getLegalMoves().filter(m => m.from === sq(from)).map(m => name(m.to) + (m.promotion ? '=' + m.promotion : '')).sort()
}

describe('Spartan Chess', () => {
  it('the setup: "lgkcckwl/hhhhhhhh"', () => {
    const board = game().getState().slice.board
    expect(board.slice(0, 8).map(p => p.type)).toEqual(['lieutenant', 'general', 'king', 'captain', 'captain', 'king', 'warlord', 'lieutenant'])
    expect(board.slice(8, 16).every(p => p.type === 'hoplite')).toBe(true)
  })

  it('a Hoplite moves diagonally forward, one or (first move, jumping) two', () => {
    expect(blackTargets('k3k3/3h4/4P3/8/8/8/8/4K3', 'd7')).toEqual(['b5', 'c6', 'f5'])
  })

  it('a Hoplite captures straight forward, and only one step once moved', () => {
    expect(blackTargets('k3k3/8/8/3h4/3P4/8/8/4K3', 'd5')).toEqual(['c4', 'd4', 'e4'])
  })

  it('Lieutenant: one or two diagonally, jumping; one sideways without capturing', () => {
    expect(blackTargets('k3k3/8/8/3l4/2PP4/8/8/4K3', 'd5')).toEqual(['b3', 'b7', 'c4', 'c5', 'c6', 'e4', 'e5', 'e6', 'f3', 'f7'])
    expect(blackTargets('k3k3/8/8/2Pl4/8/8/8/4K3', 'd5')).not.toContain('c5')
  })

  it('Captain: one or two orthogonally, jumping', () => {
    expect(blackTargets('k3k3/8/8/3c4/3P4/8/8/4K3', 'd5')).toEqual(['b5', 'c5', 'd3', 'd4', 'd6', 'd7', 'e5', 'f5'])
  })

  it('one King attacked is not check; both attacked is', () => {
    // A White Rook on the a-file attacks the King on a8 only.
    const g = game('k3k3/8/8/8/8/8/8/R3K3')
    whiteWaits(g)
    const plugin = g.raw.registry.getPlugins().find(p => p.sliceName === 'chess')
    expect(plugin.isInCheck(g.getState().slice.board, 1)).toBe(false)
    // A second Rook up the e-file: both Kings attacked, duple check.
    const g2 = game('k3k3/8/8/8/8/8/8/R3R2K')
    whiteWaits(g2)
    expect(plugin.isInCheck(g2.getState().slice.board, 1)).toBe(true)
  })

  it('a Hoplite promotes to King only while Black has one King', () => {
    const two = blackTargets('k3k3/8/8/8/8/8/3h4/7K', 'd2').filter(t => t.startsWith('c1') || t.startsWith('e1'))
    expect(two.some(t => t.endsWith('=king'))).toBe(false)
    const one = blackTargets('k7/8/8/8/8/8/3h4/7K', 'd2')
    expect(one.filter(t => t.startsWith('c1')).map(t => t.split('=')[1]).sort())
      .toEqual(['captain', 'general', 'king', 'lieutenant', 'warlord'])
  })
})
