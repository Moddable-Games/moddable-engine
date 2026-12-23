import '../src/bootstrap-plugins.js'
import { getPlugin, availableRules } from '../index.js'
import { wrapPluginWithRules, createRuleRegistry } from '../../game/index.js'
import { RULES } from '../src/rules.js'

// Which shared rules a family can play, asked of its plugin: the rules it
// explains in ruleDefaults, when it supplies all a rule needs from the game
// (engine#88). The create page offers exactly these.
const offered = (family, config = {}) => availableRules(getPlugin(family).factory(config, { definition: {} }))
const ids = (family, config) => offered(family, config).map(rule => rule.id)

describe('the shared rules a family can play', () => {
  it('chess: zones, what a seat sees, losing pieces, turns, compulsory capture', () => {
    expect(ids('chess')).toEqual(expect.arrayContaining(['win.zone', 'visibility', 'win.no-pieces', 'turn.continuation', 'forced-capture']))
    expect(ids('chess')).not.toContain('win.line')
  })

  it('Go: lines, captures counted, what a seat sees; no zones', () => {
    expect(ids('go')).toEqual(expect.arrayContaining(['win.line', 'win.threshold', 'visibility', 'win.no-pieces']))
    expect(ids('go')).not.toContain('win.zone')
  })

  it('a family that explains no rule is offered none', () => {
    expect(ids('reversi')).toEqual([])
  })

  it('describes each rule, and leaves out what the game supplies', () => {
    const threshold = offered('go').find(rule => rule.id === 'win.threshold')
    expect(threshold.description).toMatch(/counter/i)
    expect(threshold.settings.map(s => s.key)).toEqual(['threshold', 'direction'])
  })

  it('a rule is not offered when the family names it without supplying what it needs', () => {
    expect(availableRules({ ruleDefaults: { 'win.zone': {} } })).toEqual([])
    expect(availableRules({ ruleDefaults: { 'win.zone': { zone: () => null } } }).map(rule => rule.id)).toEqual(['win.zone'])
  })

  it('a rule is not offered to a plugin that cannot do what it calls on', () => {
    const plugin = getPlugin('chess').factory({}, { definition: {} })
    delete plugin.withVisibility
    expect(availableRules(plugin).map(rule => rule.id)).not.toContain('visibility')
  })
})

describe('a rule the game cannot supply', () => {
  it('stops the game being made, naming what is missing', () => {
    const registry = createRuleRegistry()
    for (const [id, factory] of Object.entries(RULES)) registry.register(id, factory)
    const plugin = { sliceName: 'test', ruleDefaults: {}, init: () => ({}), getLegalMoves: () => [], applyMove: (m, s) => s, checkWin: () => null }
    expect(() => wrapPluginWithRules(plugin, registry, [{ 'win.line': { length: 5 } }])).toThrow(/needs the game to supply axes, step/)
  })
})
