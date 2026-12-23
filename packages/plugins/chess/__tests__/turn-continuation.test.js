import '../index.js'
import '../../../play/test-helpers/setup-rules-reader.js'
import { createGame } from '../../../play/src/sdk.js'
import { findLegalMove } from '../../../play/src/fen.js'

// Four variants where a turn is more than one move. Each carried its own
// turnLogic; each now switches on the shared `turn.continuation` rule in its
// page, and chess supplies only what ends a turn early: a move giving check
// (engine#88). Progressive Italian also had its check rule wrong: it read a
// counter the plugin never wrote, so a check was refused even as the last
// move of a turn, where its page allows it.

// Plays the moves and returns, after each, whose turn it is.
function seats(variant, moves) {
  const game = createGame('chess', variant)
  return moves.map(notation => {
    const move = findLegalMove(game, notation)
    if (!move) return `${notation}: illegal`
    game.applyMove(move)
    return game.getState().players.currentIndex
  })
}

const legal = (variant, moves, last) => {
  const game = createGame('chess', variant)
  for (const notation of moves) game.applyMove(findLegalMove(game, notation))
  return Boolean(findLegalMove(game, last))
}

describe('Progressive', () => {
  it('turns grow by one move: White 1, Black 2, White 3', () => {
    expect(seats('progressive', ['e2e4', 'e7e5', 'd7d5', 'd2d4', 'g1f3', 'b1c3'])).toEqual([1, 1, 0, 0, 0, 1])
  })
  it('a check ends a turn early', () => {
    // Black's two-move turn: ...e5 then White's 3: Qh5, Qxf7+ ends it after two.
    expect(seats('progressive', ['e2e4', 'e7e5', 'a7a6', 'd1h5', 'h5f7'])).toEqual([1, 1, 0, 0, 1])
  })
})

describe('Progressive Italian', () => {
  // After 1. e4 2. ...d6 h6, White's 3-move turn: Bb5+ gives check.
  const OPENING = ['e2e4', 'd7d6', 'h7h6']
  it('a check may not come before a turn\'s last move', () => {
    expect(legal('progressive-italian', OPENING, 'f1b5')).toBe(false)
  })
  it('a check may be a turn\'s last move', () => {
    expect(legal('progressive-italian', [...OPENING, 'a2a3', 'h2h3'], 'f1b5')).toBe(true)
  })
})

describe('Marseillais', () => {
  it('White\'s first turn is one move, then two each', () => {
    expect(seats('marseillais', ['e2e4', 'e7e5', 'd7d5', 'd2d4', 'g1f3'])).toEqual([1, 1, 0, 0, 1])
  })
  it('a check ends a turn after its first move', () => {
    expect(seats('marseillais', ['e2e4', 'e7e5', 'f7f6', 'd1h5'])).toEqual([1, 1, 0, 1])
  })
})

describe('Monster chess', () => {
  it('White moves twice a turn, Black once', () => {
    expect(seats('monsterChess', ['e2e4', 'd2d4', 'e7e5', 'a2a3', 'h2h3', 'd7d6'])).toEqual([0, 1, 0, 0, 1, 0])
  })
})

describe('Berserk', () => {
  // A check earns one more move: the same rule with `earns: 1`. The bonus may
  // be made by neither the piece that moved nor any piece giving check, may
  // give no new check, and is forfeited when no such move exists. Before the
  // rule, the bonus could be anything: after Qh5+ the Queen could take the King.

  // A board, White to move, from the board part of a FEN.
  function from(board) {
    const game = createGame('chess', 'berserk')
    const vocab = game.raw.registry.getPlugins().find(p => p.sliceName === 'chess').vocabulary
    const slice = { ...game.getState().slice, board: game.topology.parsePosition(board, vocab), castlingRights: {} }
    game.loadState({ slice, players: { currentIndex: 0 } })
    return game
  }
  const play = (game, notation) => {
    const move = findLegalMove(game, notation)
    if (!move) throw new Error(`${notation} is not legal`)
    game.applyMove(move)
    return game.getState().players.currentIndex
  }
  const offers = (game, notation) => Boolean(findLegalMove(game, notation))

  it('a check earns one more move, and the bonus ends the turn', () => {
    expect(seats('berserk', ['e2e4', 'f7f6', 'd1h5', 'g1f3'])).toEqual([1, 0, 0, 1])
  })

  it('a quiet move earns nothing', () => {
    expect(seats('berserk', ['e2e4', 'e7e5', 'g1f3'])).toEqual([1, 0, 1])
  })

  it('the piece that gave check may not make the bonus, so it cannot take the King', () => {
    const game = createGame('chess', 'berserk')
    for (const notation of ['e2e4', 'f7f6', 'd1h5']) play(game, notation)
    expect(offers(game, 'h5e8')).toBe(false)
    expect(offers(game, 'h5g4')).toBe(false)
    expect(offers(game, 'g1f3')).toBe(true)
  })

  it('after a discovered check, neither the piece that moved nor the piece uncovered may move', () => {
    const game = from('4k3/p7/8/8/4B3/8/8/K3R3')
    expect(play(game, 'e4d5')).toBe(0)
    expect(offers(game, 'e1e8')).toBe(false)
    expect(offers(game, 'e1f1')).toBe(false)
    expect(offers(game, 'd5c6')).toBe(false)
    expect(offers(game, 'a1b2')).toBe(true)
  })

  it('the bonus may not give a new check', () => {
    const game = from('4k3/p6p/8/8/8/8/1R6/KN1Q4')
    expect(play(game, 'd1h5')).toBe(0)
    expect(offers(game, 'b2b8')).toBe(false)
    expect(offers(game, 'b2b3')).toBe(true)
  })

  it('with no bonus possible it is forfeited and the turn passes', () => {
    // White's King is boxed by the Rook on g8 and the pawn on h3; the h2 pawn
    // is blocked; the Queen gave the check.
    const game = from('4k1r1/8/8/8/8/7p/7P/3Q3K')
    expect(play(game, 'd1a4')).toBe(1)
  })
})
