import { createNoCheckRule } from '../src/rules/no-check.js'

// The rule decides nothing about the board: the game says which moves check
// and which mate, and the rule keeps or drops them.
const moves = [{ id: 'quiet' }, { id: 'check' }, { id: 'mate' }]
const settings = {
  givesCheck: (move) => move.id !== 'quiet',
  mates: (move) => move.id === 'mate',
}
const kept = (extra) => createNoCheckRule({ ...settings, ...extra }).hooks.moveFilter(moves, {}, {}).map(m => m.id)

describe('no-check', () => {
  it('drops every move that gives check', () => {
    expect(kept({})).toEqual(['quiet'])
  })
  it('keeps a mating check when unlessMates is set', () => {
    expect(kept({ unlessMates: true })).toEqual(['quiet', 'mate'])
  })
  it('names what the game must supply', () => {
    expect(createNoCheckRule({}).gameSupplies).toEqual(['givesCheck', 'mates'])
  })
})
