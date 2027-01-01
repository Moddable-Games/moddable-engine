import { wrapPluginWithRules, createRuleRegistry } from '../src/rule-registry.js'
import { createVisibilityRule } from '../../rule/index.js'

// The visibility rule switches hidden information on: the wrapper hands its
// answer to the plugin's withVisibility, and the seat methods returned are
// what sessions, the referee and the AI read (engine#88).
function registry() {
  const r = createRuleRegistry()
  r.register('visibility', createVisibilityRule)
  return r
}
const base = () => ({
  sliceName: 'test',
  ruleDefaults: { visibility: { everyCell: () => [0, 1] } },
  init: () => ({ board: [{ owner: 0 }, { owner: 1 }] }),
  getLegalMoves: () => [],
  applyMove: (move, slice) => slice,
  checkWin: () => null,
})

describe('visibility hand-off', () => {
  it('gives the plugin the rule\'s answer and installs the seat methods it returns', () => {
    const plugin = base()
    let handed = null
    plugin.withVisibility = (knowledge, settings) => {
      handed = { knowledge, settings }
      return { projectForSeat: (slice, seat) => ({ seat }) }
    }
    wrapPluginWithRules(plugin, registry(), [{ visibility: { sees: 'own' } }])
    expect(handed.settings).toEqual({ sees: 'own', announce: null })
    expect([...handed.knowledge({ board: [{ owner: 0 }, { owner: 1 }] }, 0)]).toEqual([[0, 'known'], [1, 'unknown']])
    expect(plugin.projectForSeat({}, 1)).toEqual({ seat: 1 })
  })

  it('refuses a plugin that cannot hide information', () => {
    expect(() => wrapPluginWithRules(base(), registry(), ['visibility'])).toThrow(/cannot hide information/)
  })

  it('leaves a plugin alone when no rule hides anything', () => {
    const plugin = base()
    plugin.withVisibility = () => { throw new Error('called') }
    wrapPluginWithRules(plugin, registry(), [])
    expect(plugin.projectForSeat).toBeUndefined()
  })
})
