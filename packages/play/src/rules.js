// The shared rule registry the games compose (engine#88).
//
// A rule is written once in packages/rule and composed into any game:
//
//   - a plugin declares the rules it composes (`rules: [...]`) and how its
//     moves read to each (`ruleDefaults`), and stops doing what they do
//   - a variant switches rules on, off or reconfigures them in frontmatter
//     (`engine.rules`), which reaches the game as `definition.rules`
//
// Every rule here is played by at least one game, and a test fails the day
// one is not (rule-declared-ids.test.js). The registry once held fifteen
// modules that nothing played: written first, wired never, and one that was
// wired (`capture.replacement`, chess's capture) left captured draughts men on
// the board while every draughts test passed. So a rule is added here with
// the family that plays it, that family's variants replay as before, and a
// test fails when the rule is taken away.
import {
  createForcedCaptureRule,
  createNoCheckRule,
  createThresholdWinRule,
  createNoPiecesWinRule,
  createZoneWinRule,
  createTurnContinuationRule,
  createVisibilityRule,
  createLineWinRule,
  createAlignedWinRule,
} from '../../rule/index.js'
import { createRuleRegistry, wrapPluginWithRules } from '../../game/index.js'

export const RULES = {
  'forced-capture': createForcedCaptureRule,
  'no-check': createNoCheckRule,
  'turn.continuation': createTurnContinuationRule,
  'win.threshold': createThresholdWinRule,
  'win.no-pieces': createNoPiecesWinRule,
  'win.zone': createZoneWinRule,
  'win.line': createLineWinRule,
  'win.aligned': createAlignedWinRule,
  visibility: createVisibilityRule,
}

// The shared rules a family can play, described for an editor: each rule the
// family explains in its `ruleDefaults` (how its board reads for that rule),
// when it supplies everything the rule needs from the game and offers any
// method the rule calls on it. Each comes with its description and the
// settings a variant may give it; what the game supplies is left out.
// A rule's keys split between what a variant sets in frontmatter and what
// the game supplies: functions, and whatever the rule names in gameSupplies
// (Go's counter is a word, but which one is Go's to say).
export function ruleKeys(rule) {
  const schema = rule.configSchema || {}
  const supplies = new Set(rule.gameSupplies || [])
  const isSupplied = (key) => supplies.has(key) || String(schema[key].type).startsWith('function')
  return {
    settings: Object.keys(schema).filter(key => !isSupplied(key)),
    supplied: Object.keys(schema).filter(isSupplied),
  }
}

export function availableRules(plugin) {
  const defaults = (plugin && plugin.ruleDefaults) || {}
  const offered = []
  for (const [id, factory] of Object.entries(RULES)) {
    if (!defaults[id]) continue
    const rule = factory({})
    const supplies = rule.gameSupplies || []
    if (supplies.some(key => defaults[id][key] === undefined || defaults[id][key] === null)) continue
    if ((rule.pluginOffers || []).some(method => typeof plugin[method] !== 'function')) continue
    const settings = ruleKeys(rule).settings.map(key => ({ key, ...rule.configSchema[key] }))
    offered.push({ id, description: rule.description, settings })
  }
  return offered
}

// A plugin built on its own, outside a game, composed with the shared rules it
// declares and any a variant switches on - the same composition a game gives
// it. A plugin used bare plays without its shared rules: draughts would let a
// man step past a capture it is obliged to make.
//
//   const plugin = composeSharedRules(createDraughtsPlugin(config))
//   composeSharedRules(createChessPlugin(config), { rules: ['forced-capture'] })
export function composeSharedRules(plugin, { rules = [], playerCount = 2 } = {}) {
  const registry = createRuleRegistry()
  for (const [id, factory] of Object.entries(RULES)) registry.register(id, factory)
  wrapPluginWithRules(plugin, registry, rules, { playerCount })
  return plugin
}
