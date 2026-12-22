import { createTurnContinuationRule } from '../src/rules/turn-continuation.js'

// A move made from `before` by `seat`: what the rule records, and whether the
// turn stays open.
function after(rule, before, { seat = 0, move = 'm' } = {}) {
  const fragment = rule.hooks.afterMove(move, before, { before, playerIndex: seat })
  const state = { ...before, ...fragment }
  return { turn: state._turn, continues: rule.hooks.continueTurn(move, state) }
}

const at = (number, moves = 0) => ({ _turn: { number, moves } })

describe('turn.continuation', () => {
  it('starts the count in its own state', () => {
    expect(createTurnContinuationRule().hooks.init()).toEqual({ _turn: { number: 0, moves: 0 } })
  })

  it('a fixed number of moves a turn', () => {
    const rule = createTurnContinuationRule({ moves: 2 })
    expect(after(rule, at(0))).toEqual({ turn: { number: 0, moves: 1 }, continues: true })
    expect(after(rule, at(0, 1))).toEqual({ turn: { number: 1, moves: 0 }, continues: false })
  })

  it('grows: turn n of the game is n + 1 moves', () => {
    const rule = createTurnContinuationRule({ moves: 'grows' })
    expect(after(rule, at(0)).continues).toBe(false)
    expect(after(rule, at(2, 1)).continues).toBe(true)
    expect(after(rule, at(2, 2)).continues).toBe(false)
  })

  it('a different count for the opening turn', () => {
    const rule = createTurnContinuationRule({ moves: 2, firstTurn: 1 })
    expect(after(rule, at(0)).continues).toBe(false)
    expect(after(rule, at(1)).continues).toBe(true)
  })

  it('one count per seat', () => {
    const rule = createTurnContinuationRule({ moves: [2, 1] })
    expect(after(rule, at(0), { seat: 0 }).continues).toBe(true)
    expect(after(rule, at(1), { seat: 1 }).continues).toBe(false)
  })

  it('early: ends - a move the game says ends a turn ends it there', () => {
    const rule = createTurnContinuationRule({ moves: 3, early: 'ends', endsTurn: (move) => move === 'check' })
    expect(after(rule, at(0), { move: 'quiet' }).continues).toBe(true)
    expect(after(rule, at(0), { move: 'check' })).toEqual({ turn: { number: 1, moves: 0 }, continues: false })
  })

  it('early: forbidden - such a move may only be the turn\'s last', () => {
    const rule = createTurnContinuationRule({ moves: 2, early: 'forbidden', endsTurn: (move) => move === 'check' })
    const legal = ['quiet', 'check']
    expect(rule.hooks.moveFilter(legal, at(0, 0), { playerIndex: 0 })).toEqual(['quiet'])
    expect(rule.hooks.moveFilter(legal, at(0, 1), { playerIndex: 0 })).toEqual(legal)
  })

  it('refuses settings it cannot play', () => {
    expect(() => createTurnContinuationRule({ moves: 0 })).toThrow(/moves must be/)
    expect(() => createTurnContinuationRule({ moves: [2, 'x'] })).toThrow(/moves must be/)
    expect(() => createTurnContinuationRule({ early: 'sometimes' })).toThrow(/early must be/)
  })

  it('owns the state it keeps', () => {
    expect(createTurnContinuationRule().owns).toEqual(['_turn'])
  })
})
