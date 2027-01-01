import { createVisibilityRule } from '../src/rules/visibility.js'

// A row of five cells; a piece on 1 reaches 0 and 2.
const board = [null, { owner: 0 }, null, { owner: 1 }, null]
const everyCell = () => [0, 1, 2, 3, 4]
const reach = (state, cell) => [cell - 1, cell + 1]
const seen = (rule, seat) => [...rule.hooks.knowledge({ board }, seat)].filter(([, k]) => k === 'known').map(([cell]) => cell)

describe('visibility', () => {
  it('own: a seat sees the cells its pieces stand on', () => {
    const rule = createVisibilityRule({ sees: 'own', everyCell })
    expect(seen(rule, 0)).toEqual([1])
    expect(seen(rule, 1)).toEqual([3])
  })

  it('own-and-moves: and every cell they can move to', () => {
    const rule = createVisibilityRule({ sees: 'own-and-moves', everyCell, reach })
    expect(seen(rule, 0)).toEqual([0, 1, 2])
  })

  it('answers for every cell', () => {
    const rule = createVisibilityRule({ everyCell })
    expect([...rule.hooks.knowledge({ board }, 0).keys()]).toEqual([0, 1, 2, 3, 4])
  })

  it('tells the plugin what a seat sees', () => {
    expect(createVisibilityRule({ sees: 'own-and-moves' }).settings).toEqual({ sees: 'own-and-moves', announce: null })
    expect(createVisibilityRule({ announce: 'captures' }).settings).toEqual({ sees: 'own', announce: 'captures' })
  })

  it('refuses an announcement it does not know', () => {
    expect(() => createVisibilityRule({ announce: 'checks' })).toThrow(/announce must be/)
  })

  it('refuses a sees it does not know', () => {
    expect(() => createVisibilityRule({ sees: 'all' })).toThrow(/sees must be/)
  })
})
