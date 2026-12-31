import '../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../play/src/play.js'
import { createAI } from '../../play/src/sdk.js'
import { createSimulatorForFamily } from '../../play/src/simulator-helper.js'

// A side left without a move has not always drawn. Surakarta's rulebook says
// a stalemated side loses (`stalemateMeaning: loss`), and taking the last
// enemy stone leaves it so. The search had scored every position without a
// move as checkmate or a drawn stalemate, so taking the last stone looked
// like a draw, worse than keeping a stone up: the AI never finished a game,
// and lost 10 of 10 to a random mover.

function position(cells) {
  return [...cells].map(c => (c === 'w' ? { type: 'stone', owner: 0 } : c === 'b' ? { type: 'stone', owner: 1 } : null))
}

describe('what having no move means is the game\'s to say', () => {
  test('Surakarta: the AI takes the last enemy stone', () => {
    const game = createGameForFamily('surakarta', { variant: 'standard', rngSeed: 1 })
    const state = game.getState()
    game.loadState({ slice: { ...state.slice, board: position('..........b..................www..w.'), halfmoveClock: 0 } })
    const ai = createAI('surakarta', 'standard', { difficulty: 'easy', rngSeed: 1, searchOpts: { deterministic: true } })
    const move = ai.pickMove(game.getState().slice, 0)
    expect(move).toMatchObject({ from: 31, to: 10 })
    expect(game.applyMove(move).winner).toBe(0)
  })

  test('chess: the AI still plays the mate', () => {
    // Black to move would be mated; White to move mates with Qg7.
    const game = createGameForFamily('chess', { variant: 'standard', rngSeed: 1 })
    const state = game.getState()
    const board = new Array(64).fill(null)
    board[7] = { type: 'king', owner: 1 } // h8
    board[21] = { type: 'king', owner: 0 } // f6
    board[38] = { type: 'queen', owner: 0 } // g3 -> mates on g7
    board[46] = null
    const none = { 0: { king: false, queen: false }, 1: { king: false, queen: false } }
    game.loadState({ slice: { ...state.slice, board, castlingRights: none, enPassant: null } })
    const ai = createAI('chess', 'standard', { difficulty: 'easy', rngSeed: 1, searchOpts: { deterministic: true } })
    const move = ai.pickMove(game.getState().slice, 0)
    const result = game.applyMove(move)
    expect(result.winner).toBe(0)
  })
})

// Antichess, Giveaway, Suicide Chess and Omnicide are won by giving every
// piece away. Their rule told the AI so, but its reading was added to the
// chess material count, which points the other way: a Queen given away still
// scored as 700 lost, and the AI played those games at chance against a
// random mover. The rule's reading now replaces the material count.
describe('a rule that rewards shedding pieces replaces the material count', () => {
  test.each(['antichess', 'giveaway', 'suicide-chess', 'omnicide'])('%s: fewer pieces of your own is better', (variant) => {
    const simulator = createSimulatorForFamily('chess', null, { variant })
    const game = createGameForFamily('chess', { variant, rngSeed: 1 })
    const start = game.getState().slice
    const withoutQueen = { ...start, board: start.board.map(cell => (cell && cell.owner === 0 && cell.type === 'queen' ? null : cell)) }
    expect(simulator.evaluatePosition(withoutQueen, 0)).toBeGreaterThan(simulator.evaluatePosition(start, 0))
  })

  test('standard chess still counts material the usual way', () => {
    const simulator = createSimulatorForFamily('chess', null, { variant: 'standard' })
    const start = createGameForFamily('chess', { variant: 'standard', rngSeed: 1 }).getState().slice
    const withoutQueen = { ...start, board: start.board.map(cell => (cell && cell.owner === 0 && cell.type === 'queen' ? null : cell)) }
    expect(simulator.evaluatePosition(withoutQueen, 0)).toBeLessThan(simulator.evaluatePosition(start, 0))
  })
})

// Anti-Reversi is won with the fewest discs. The reversi evaluator, registered
// by family name, could not know that, and the AI played to keep discs.
describe('Anti-Reversi is read the way its winner is counted', () => {
  test('more discs of your own is worse in Anti-Reversi and better in Reversi', () => {
    const board = (mine, theirs) => {
      const cells = new Array(64).fill(null)
      for (let i = 0; i < mine; i++) cells[18 + i] = 0
      for (let i = 0; i < theirs; i++) cells[42 + i] = 1
      return cells
    }
    for (const [variant, sign] of [['anti-reversi', -1], ['standard', 1]]) {
      const simulator = createSimulatorForFamily('reversi', null, { variant })
      const start = createGameForFamily('reversi', { variant, rngSeed: 1 }).getState().slice
      const more = simulator.evaluatePosition({ ...start, board: board(4, 2) }, 0)
      const fewer = simulator.evaluatePosition({ ...start, board: board(2, 4) }, 0)
      expect(Math.sign(more - fewer)).toBe(sign)
    }
  })
})

// Mancala had no reading of its own: the search saw only won and lost
// positions, and Toguz Korgool's AI lost 9 games in 10 to a random mover.
describe('mancala is read by seeds banked and seeds on each side', () => {
  test.each(['kalah', 'toguz-korgool', 'oware'])('%s: seeds banked by the seat are better than seeds banked against it', (variant) => {
    const simulator = createSimulatorForFamily('mancala', null, { variant })
    const start = createGameForFamily('mancala', { variant, rngSeed: 1 }).getState().slice
    const bank = (seat, seeds) => {
      if (start._hasStores) {
        const board = start.board.slice()
        board[board.length - 2 + seat] += seeds
        return { ...start, board }
      }
      const held = [...(start.held || [0, 0])]
      held[seat] += seeds
      return { ...start, held }
    }
    expect(simulator.evaluatePosition(bank(0, 6), 0)).toBeGreaterThan(simulator.evaluatePosition(bank(1, 6), 0))
  })
})

// Morris had no reading of its own either: Shax's AI lost 8 games in 10 to a
// random mover.
describe('morris is read by men left and mills made', () => {
  test.each(['nine-mens-morris', 'shax'])('%s: a man taken from the opponent is better than one lost', (variant) => {
    const simulator = createSimulatorForFamily('morris', null, { variant })
    const start = createGameForFamily('morris', { variant, rngSeed: 1 }).getState().slice
    const taken = { ...start, removed: [0, 1] }
    const lost = { ...start, removed: [1, 0] }
    expect(simulator.evaluatePosition(taken, 0)).toBeGreaterThan(simulator.evaluatePosition(lost, 0))
  })
})

// The Landlord's Game of 1904 had no reading: the search saw only the final
// count, which sets a lot at its price, so buying looked like nothing gained.
// Lot 8 costs $40.
describe("the 1904 Landlord's Game is read by wealth, with rent still to come", () => {
  test('a lot bought is worth more than the cash paid for it while circuits remain', () => {
    const simulator = createSimulatorForFamily('landlords-game', null, { variant: '1904-original' })
    const start = createGameForFamily('landlords-game', { variant: '1904-original', rngSeed: 1 }).getState().slice
    const bought = { ...start, owners: { 8: 0 }, cash: [start.cash[0] - 40, start.cash[1]] }
    expect(simulator.evaluatePosition(bought, 0)).toBeGreaterThan(simulator.evaluatePosition(start, 0))
  })
})
