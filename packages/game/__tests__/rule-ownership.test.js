import { createRuleRegistry, wrapPluginWithRules } from '../index.js'

// The contract engine#88 settled: "Rules should be declaring as much as
// possible and if declared there it should not be in the plugin." A rule
// declares the state it owns (`owns: [...]`) and writes nothing else; a plugin
// composing it must not write that state. Either breach fails at the move
// that makes it, naming both parties, instead of one writer silently winning
// - which is how a declared rule once left captured draughts men on the board.

const counterRule = (config = {}) => ({
  id: 'count',
  owns: ['moves'],
  hooks: {
    init: () => ({ moves: 0 }),
    afterMove: (move, state, ctx) => (config.stray ? { moves: ctx.before.moves + 1, extra: 1 } : { moves: ctx.before.moves + 1 }),
    continueTurn: (move, state) => state.moves % 2 === 1,
  },
})

function plugin({ writes = false, wrapped = false, declares = ['count'] } = {}) {
  return {
    sliceName: 'test',
    rules: declares,
    init: () => ({ board: [] }),
    getLegalMoves: () => [],
    applyMove(move, slice) {
      const next = { ...slice, board: [...slice.board, move] }
      if (writes) next.moves = 99
      return wrapped ? { state: next, note: 'kept' } : next
    },
    checkWin: () => null,
  }
}

function compose(options = {}, ruleConfig = {}) {
  const registry = createRuleRegistry()
  registry.register('count', () => counterRule(ruleConfig))
  registry.register('other', () => ({ id: 'other', owns: ['moves'], hooks: {} }))
  const p = plugin(options)
  wrapPluginWithRules(p, registry)
  return p
}

const context = { request: () => null }
const full = { __players: { currentIndex: 0 } }

describe('rule state ownership', () => {
  it('the rule writes the state it owns, and holds the turn open through continueTurn', () => {
    const p = compose()
    const start = p.init({}, context)
    expect(start).toEqual({ board: [], moves: 0 })
    const first = p.applyMove('a', start, full)
    expect(first).toEqual({ state: { board: ['a'], moves: 1 }, continueTurn: true })
    expect(p.applyMove('b', first.state, full)).toEqual({ board: ['a', 'b'], moves: 2 })
  })

  it('keeps what else a plugin returns beside its state', () => {
    const p = compose({ wrapped: true })
    expect(p.applyMove('a', p.init({}, context), full)).toEqual({ state: { board: ['a'], moves: 1 }, note: 'kept', continueTurn: true })
  })

  it('a plugin writing state a rule owns fails, naming both', () => {
    const p = compose({ writes: true })
    expect(() => p.applyMove('a', p.init({}, context), full)).toThrow(/Plugin "test" wrote "moves", which rule "count" owns/)
  })

  it('a rule writing state it does not own fails', () => {
    const p = compose({}, { stray: true })
    expect(() => p.applyMove('a', p.init({}, context), full)).toThrow(/Rule "count" wrote "extra"/)
  })

  it('two rules owning one key fail when composed', () => {
    const registry = createRuleRegistry()
    registry.register('count', () => counterRule())
    registry.register('other', () => ({ id: 'other', owns: ['moves'], hooks: {} }))
    expect(() => wrapPluginWithRules(plugin({ declares: ['count', 'other'] }), registry)).toThrow(/both own "moves"/)
  })

  it('a plugin declaring a rule the registry does not hold fails', () => {
    expect(() => wrapPluginWithRules(plugin({ declares: ['missing'] }), createRuleRegistry())).toThrow(/declares rule "missing", which is not registered/)
  })
})
